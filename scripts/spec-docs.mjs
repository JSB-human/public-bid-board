// 공고 전 사업의 규격서(사전규격 첨부)를 읽어 참가 자격·기간·평가 방식을 뽑는다.
//
//   node scripts/spec-docs.mjs   → site/data/spec-docs.json
//
// 발주 예측에 붙은 규격과 '노릴 사업'에 오르는 새 규격만 읽는다. 문서를 읽는 방법은 docs.mjs 와 같다.
// 원문 글자는 저장하지 않고 뽑은 값만 남긴다. 규칙(VERSION)을 고치면 다시 받아 읽는다.
import { readFile, writeFile, mkdtemp, rm, mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { unzip, unwrap } from '../site/hwp.js';
import { parse, textFromBuffer, isRfp, extOf, DOC_EXT } from './docs.mjs';
import { contractMethod, licenseCodes, scoreSplit } from './rfp-rules.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DATA = path.join(ROOT, 'site', 'data');
const OUT = path.join(DATA, 'spec-docs.json');
const VERSION = 1;
const MAX_BYTES = 30 * 1024 * 1024;
const MAX_FILES = 5;
const WORKERS = 4;
const BUDGET_MS = 8 * 60e3; // 한 번에 다 못 읽으면 다음 수집에서 이어 읽는다

// 의견서 양식·원가 자료처럼 사업 내용이 없는 첨부
const SKIP = /의견\s*(?:서|제출)|산출\s*(?:내역|기초)|내역서|견적|원가|서약|동의서/;

// 기간 끝에 딸려 온 다음 칸 글자를 떼고, 못 찾았으면 '과업기간은 착수일로부터 12개월', '계약체결일로부터 약 2.5개월' 꼴도 본다.
function specPeriod(v, flat) {
  if (v) return v.replace(/^(.*?\d\s*(?:일|개월|년)(?:\s*(?:이내|간(?![가-힣])|까지))?(?:\s*\([^)]*\))?)\s+(?!이내|간(?![가-힣])|까지|부터|로부터|[~∼～〜(-])\D.*$/, (all, head) => (head.split('(').length === head.split(')').length ? head : all)).replace(/(이내)\s+[^(].*$/, '$1');
  const L = String.raw`(?:용역|사업|과업|계약|수행)\s*기\s*간\s*(?:은|\)|\]|:|：)?\s*[:：]?\s*`;
  const Y = String.raw`(?:20\d\d|[‘’'′]\s*\d\d)\s*[.년]\s*\d{1,2}\s*[.월]\s*(?:\d{1,2}\s*[.일]?)?`;
  const r = new RegExp(`${L}(${Y}\\s*(?:\\([^)]{0,14}\\))?\\s*(?:부터)?\\s*[~∼～〜-]?\\s*(?:${Y}|\\d{1,2}\\s*[.월]\\s*\\d{1,2}\\s*[.일]?)(?:\\s*까지)?)`).exec(flat);
  if (r) return r[1].trim();
  const m = /(?:용역|사업|과업|계약|수행)\s*기\s*간\s*(?:은|\)|\]|:|：|[○□ㅇ◦])?\s*[:：]?\s*((?:계약\s*(?:체결)?\s*일|착수일|계약\s*후)\s*(?:로?부터|이후)?\s*(?:약|전체|[~∼])?\s*(?:20\d\d\s*[.년]\s*\d{1,2}\s*[.월]\s*\d{1,2}\s*[.일]?(?:\s*까지)?|\d{1,4}(?:\.\d)?\s*(?:일|개월|년)(?:\s*(?:이내|간))?))/.exec(flat);
  return m ? m[1].trim() : '';
}
// 사업 내용이 아니라 계약 조항·안내·제목만 있는 줄
const NOT_SCOPE = /참조|^제\s*\d+\s*조|신의와\s*성실|계약\s*(?:조건|상대자|일반)|계약기간|과업\s*(?:수행)?\s*기간|입찰|^[^가-힣A-Za-z]*(?:일반\s*사항|적용\s*범위|유지\s*(?:관리|보수)\s*(?:범위|대상)|사업\s*수행\s*방안\s*및\s*범위)$/;

// 규격서 글자 → 화면에 쓸 값. 찾지 못한 것은 넣지 않는다.
// '가급적·권장'이나 배점표에 적힌 경력은 필수 조건이 아니다.
const pmSoft = (flat) => /(?:사업\s*(?:책임자|관리자)|프로젝트\s*관리자|PM)[^.。]{0,110}?(?:가급적|권장|권고|우대|미만\s*\d|\d\s*점)/.test(flat) || /권장\s*사항[^.。]{0,12}\d?\.?\s*(?:사업\s*관리자|\(?PM)/.test(flat);
export function specSummary(text) {
  const d = parse(text);
  const flat = text.replace(/\s+/g, ' ');
  const out = {
    period: specPeriod(d.period, flat) || undefined,
    method: contractMethod(flat) || undefined,
    size: d.checks?.smeOnly,
    noLarge: d.checks?.noLarge,
    noMid: d.checks?.noMid,
    licenses: licenseCodes(flat),
    regions: d.regionReq,
    direct: d.direct.map((x) => x.name),
    joint: d.checks?.jointLimit,
    sub: d.checks?.subcontract,
    split: scoreSplit(flat) || undefined,
    quant: d.eval?.quant,
    qual: d.eval?.qual,
    briefing: d.eval?.briefingMandatory,
    onsite: (/투입\s*당[^.。]{0,20}가산/.test(flat) ? undefined : d.prep?.onsiteN) ?? (d.checks?.onsite || undefined),
    pmGrade: pmSoft(flat) ? undefined : d.prep?.pmGrade,
    pmYears: pmSoft(flat) ? undefined : d.prep?.pmYears,
    scope: d.scope.filter((l) => l.length >= 8 && !NOT_SCOPE.test(l)).slice(0, 4).map((l) => (l.length > 120 ? `${l.slice(0, 118)}…` : l)),
  };
  return Object.fromEntries(Object.entries(out).filter(([, v]) => v !== undefined && !(Array.isArray(v) && !v.length)));
}

const nameOf = (res) => {
  const raw = /filename="?([^";]+)/.exec(res.headers.get('content-disposition') || '')?.[1] || '';
  try { return decodeURIComponent(raw).trim(); } catch { return raw.trim(); }
};
async function get(url) {
  for (let attempt = 1; ; attempt++) {
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(40000) });
      if (res.status === 422 || res.status === 404) return null; // 그 번호의 첨부가 없다
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      if (Number(res.headers.get('content-length')) > MAX_BYTES) throw new Error('파일이 너무 큼');
      const data = Buffer.from(await res.arrayBuffer());
      if (data.length > MAX_BYTES) throw new Error('파일이 너무 큼');
      return { name: nameOf(res), data };
    } catch (e) {
      if (attempt >= 3 || /너무 큼/.test(e.message)) throw e;
      await new Promise((r) => setTimeout(r, attempt * 2000));
    }
  }
}

async function readFileText(f, work, key) {
  const u = await unwrap(new Uint8Array(f.data), extOf(f.name));
  let docs = [{ name: f.name, ext: u.ext, data: u.data }];
  if (u.ext === 'zip') {
    const inner = unzip(new Uint8Array(u.data)).filter((e) => DOC_EXT.includes(extOf(e.name)) && !SKIP.test(e.name));
    const e = inner.find((x) => isRfp(x.name)) || inner[0];
    docs = e ? [{ name: e.name.split('/').pop(), ext: extOf(e.name), data: await e.read() }] : [];
  }
  const out = [];
  for (const d of docs) {
    if (!DOC_EXT.includes(d.ext) || !d.data) continue;
    const local = path.join(work, `${key}.${d.ext}`);
    if (d.ext === 'pdf') await writeFile(local, d.data);
    const text = await textFromBuffer(d.ext, Buffer.from(d.data), local);
    if (text.trim()) out.push({ name: d.name, text });
  }
  return out;
}

async function readSpec(x, work) {
  const files = [];
  for (let seq = 1; seq <= MAX_FILES; seq++) {
    let f;
    // 너무 큰 도면·영상이 섞여 있어도 나머지는 읽는다
    try { f = await get(x.file.replace(/fileSeq=\d+/, `fileSeq=${seq}`)); }
    catch (e) { if (/너무 큼/.test(e.message)) { files.push({ name: `첨부 ${seq}(너무 큼)`, data: null }); continue; } throw e; }
    if (!f) break;
    files.push(f);
    if (!/fileSeq=\d+/.test(x.file)) break;
  }
  const use = files.filter((f) => f.data).filter((f) => !SKIP.test(f.name) || isRfp(f.name));
  const parts = [];
  for (const [i, f] of use.entries()) {
    try { parts.push(...await readFileText(f, work, `${x.no}-${i}`)); }
    catch (e) { console.warn(`규격서 일부 못 읽음 ${x.no} ${f.name}: ${String(e.message).slice(0, 100)}`); }
  }
  // 제안요청서·과업지시서를 먼저 본다(기간·범위는 거기 적힌 것이 맞다)
  parts.sort((a, b) => isRfp(b.name) - isRfp(a.name));
  const text = parts.map((p, i) => `\n<<<${i ? 'NOTICE' : 'RFP'}:${p.name}>>>\n${p.text}`).join('\n');
  return { text, names: parts.map((p) => p.name), all: files.map((f) => f.name) };
}

async function main() {
  const J = async (f, d) => { try { return JSON.parse(await readFile(path.join(DATA, f), 'utf8')); } catch { return d; } };
  const [forecast, prespec, prev] = await Promise.all([J('forecast.json', null), J('prespec.json', null), J('spec-docs.json', { items: {} })]);
  if (!forecast || !prespec) { console.warn('발주 예측이나 사전규격 자료가 없어 규격서 읽기를 건너뜁니다.'); return; }
  const by = new Map(prespec.items.map((x) => [x.no, x]));
  const want = [...forecast.items.map((x) => x.prespec?.no), ...(forecast.specs || []).map((x) => x.no)].filter(Boolean).map((n) => by.get(n)).filter((x) => x?.file);
  const items = {};
  // 실패한 것은 세 번까지만 다시 해 본다
  const todo = want.filter((x) => {
    const p = prev.items[x.no];
    if (p) items[x.no] = p;
    return !p || p.v !== VERSION || (p.err && p.err < 3);
  });
  const work = await mkdtemp(path.join(tmpdir(), 'spec-docs-'));
  const dump = process.env.SPEC_DUMP; // 규칙을 고칠 때 원문을 따로 남겨 보는 용도
  if (dump) await mkdir(dump, { recursive: true });
  const until = Date.now() + BUDGET_MS;
  let ok = 0, bad = 0, i = 0;
  await Promise.all(Array.from({ length: WORKERS }, async () => {
    while (i < todo.length && Date.now() < until) {
      const x = todo[i++], tries = (prev.items[x.no]?.v === VERSION && prev.items[x.no].err) || 0;
      try {
        const r = await readSpec(x, work);
        if (dump) await writeFile(path.join(dump, `${x.no}.txt`), r.text);
        items[x.no] = r.text.trim() ? { v: VERSION, files: r.names, ...specSummary(r.text) } : { v: VERSION, none: r.all };
        ok++;
      } catch (e) {
        bad++;
        items[x.no] = { v: VERSION, err: tries + 1 };
        console.warn(`규격서 읽기 실패 ${x.no}: ${String(e.message).slice(0, 120)}`);
      }
    }
  }));
  await rm(work, { recursive: true, force: true });
  await writeFile(OUT, JSON.stringify({ updatedAt: new Date().toISOString(), items }) + '\n');
  const all = Object.values(items), n = (f) => all.filter(f).length;
  console.log(`규격서: 대상 ${want.length}건 · 이번에 읽음 ${ok}건 · 실패 ${bad}건 · 남음 ${Math.max(0, todo.length - i)}건`);
  console.log(`  기간 ${n((x) => x.period)} · 계약 방법 ${n((x) => x.method)} · 업종 ${n((x) => x.licenses)} · 규모 ${n((x) => x.size)} · 지역 ${n((x) => x.regions)} · 배점 ${n((x) => x.split || x.quant)} · 사업 내용 ${n((x) => x.scope)} · 글자 없음 ${n((x) => x.none)}`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main();
