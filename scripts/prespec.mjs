// 사전규격(본 공고 전에 규격서를 먼저 공개하고 의견을 받는 단계)을 모은다.
// 사전규격이 떴으면 그 사업은 보통 몇 주 안에 본 공고가 나온다 → 발주 예측을 '곧 공고'로 바꾸는 데 쓴다.
//
//   DATA_GO_KR_KEY=… node scripts/prespec.mjs   → site/data/prespec.json
//
// 공공데이터포털에서 '조달청_나라장터 사전규격정보서비스'(15129437)를 따로 활용 신청해야 한다.
// 신청 전이거나 오류가 나면 조용히 건너뛰고 예전 파일을 그대로 둔다.
// 오퍼레이션·응답 필드 이름이 문서에 없어서, 나라장터 다른 서비스의 이름 규칙으로 몇 가지를 차례로 시도하고
// 처음 성공했을 때 실제 필드 이름을 기록에 남긴다.

import { readFile, writeFile, mkdir } from 'node:fs/promises';
import path from 'node:path';
import { ROOT, config, API, apiKey, kstStamp, num, callApi, wanted, saveUsage } from './lib.mjs';

const OUT = path.join(ROOT, 'site', 'data', 'prespec.json');
const DAY = 86400e3;
const KEEP_DAYS = 150; // 이보다 오래된 사전규격은 버린다(본 공고가 이미 났을 때가 많다)
const FIRST_DAYS = 120;

const readJson = async (f, d) => { try { return JSON.parse(await readFile(f, 'utf8')); } catch { return d; } };
const prev = await readJson(OUT, { items: [], scannedTo: null });
if (!apiKey) { console.warn('DATA_GO_KR_KEY 가 없어 사전규격 수집을 건너뜁니다.'); process.exit(0); }

// 검색조건 버전(PPSSrch)이 업종·SW 사업 여부로 거를 수 있어 먼저 시도한다.
const OPS = ['getPublicPrcureThngInfoServcPPSSrch', 'getPublicPrcureThngInfoServc'];
const pick = (it, ...keys) => { for (const k of keys) if (it[k] != null && it[k] !== '') return it[k]; return ''; };
const kwRe = new RegExp(config.keywords.map((k) => k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|'), 'i');

function normalize(it) {
  const title = String(pick(it, 'prdctClsfcNoNm', 'bsnsNm', 'bfSpecNm', 'prdctNm', 'ntceNm')).trim();
  const org = String(pick(it, 'rlDminsttNm', 'dminsttNm', 'orderInsttNm', 'ntceInsttNm')).trim();
  const bidNos = String(pick(it, 'bidNtceNoList', 'bidNtceNo')).split(/[,\s]+/).filter((x) => /^[A-Z0-9]{8,}/.test(x));
  const files = [1, 2, 3, 4, 5].map((i) => pick(it, `specDocFileUrl${i}`)).filter(Boolean);
  return {
    no: String(pick(it, 'bfSpecRgstNo')).trim(),
    refNo: String(pick(it, 'refNo')).trim(),
    title, org,
    orderOrg: String(pick(it, 'orderInsttNm', 'ntceInsttNm')).trim(),
    budget: num(pick(it, 'asignBdgtAmt', 'bdgtAmt')),
    openedAt: String(pick(it, 'rcptDt', 'rgstDt', 'opninRgstBgnDt')).slice(0, 16) || null,
    closeAt: String(pick(it, 'opninRgstClseDt', 'opninRgstClsDt', 'opninRgstEndDt')).slice(0, 16) || null,
    sw: String(pick(it, 'swBizObjYn')) === 'Y' || undefined,
    bidNos: bidNos.length ? bidNos : undefined,
    file: files[0] || undefined,
  };
}

let op = null;
let logged = false;
async function fetchWindow(b, e) {
  const out = [];
  for (let page = 1; page <= 30; page++) {
    const params = { inqryDiv: '1', inqryBgnDt: kstStamp(new Date(b)), inqryEndDt: kstStamp(new Date(e)), numOfRows: '100', pageNo: String(page) };
    let r = null;
    for (const name of op ? [op] : OPS) {
      try { r = await callApi(API.prespec, name, params, { allowNoData: true }); op = name; break; }
      catch (err) { if (op || name === OPS.at(-1)) throw err; }
    }
    if (!logged && r.items.length) { logged = true; console.log(`사전규격 응답 필드(${op}):`, Object.keys(r.items[0]).join(', ')); }
    out.push(...r.items);
    if (page * 100 >= r.total || !r.items.length) break;
  }
  return out;
}

const now = Date.now();
// 본 공고가 나오면 규격에 공고 번호가 붙는다. 새 규격만 받으면 그걸 영영 모르므로, 하루 한 번은 최근 것을 다시 훑는다.
const RESCAN_DAYS = 70;
const full = !prev.fullAt || now - Date.parse(prev.fullAt) > 20 * 3600e3;
const from = !prev.scannedTo ? now - FIRST_DAYS * DAY : full ? now - RESCAN_DAYS * DAY : Date.parse(prev.scannedTo) - DAY;
const byNo = new Map((prev.items || []).map((x) => [x.no, x]));
let got = 0, kept = 0;
try {
  for (let e = now; e > from; e -= 6 * DAY) {
    const rows = await fetchWindow(Math.max(from, e - 6 * DAY), e);
    got += rows.length;
    for (const it of rows) {
      const x = normalize(it);
      if (!x.no || !x.title) continue;
      if (!kwRe.test(x.title) || !wanted({ title: x.title, org: x.org, amount: x.budget })) continue;
      byNo.set(x.no, { ...byNo.get(x.no), ...Object.fromEntries(Object.entries(x).filter(([, v]) => v !== undefined && v !== '')) });
      kept++;
    }
  }
} catch (err) {
  console.warn('사전규격을 받지 못했어요(활용 신청 전이거나 포털 오류). 예전 자료를 그대로 둡니다:', err.message);
  await saveUsage?.();
  process.exit(0);
}

const cutoff = now - KEEP_DAYS * DAY;
const items = [...byNo.values()]
  .filter((x) => !x.openedAt || Date.parse(x.openedAt.replace(' ', 'T') + '+09:00') >= cutoff)
  .sort((a, b) => String(b.openedAt).localeCompare(String(a.openedAt)));
await mkdir(path.dirname(OUT), { recursive: true });
await writeFile(OUT, JSON.stringify({ updatedAt: new Date(now).toISOString(), scannedTo: new Date(now).toISOString(), fullAt: full ? new Date(now).toISOString() : prev.fullAt, operation: op, items }) + '\n');
await saveUsage?.();
console.log(`사전규격: 이번에 ${got}건 받아 ${kept}건이 조건에 맞음 · 보관 ${items.length}건`);
