// 나라장터 계약 기록을 모은다(직전 수행사 찾기용). 공고 없이 맺은 수의계약과 기관이 스스로 맺은 계약까지 들어 있다.
//
//   DATA_GO_KR_KEY=… node scripts/contracts.mjs   → cache/contracts/<년-월>.json
//
// 한 번에 7일치까지만 물을 수 있다. 분류로 거르면 기관이 스스로 맺은 계약이 통째로 빠져서 계약 이름의 낱말로 묻는다.
// 처음에는 최근 27개월을 여러 번에 나눠 채우고(하던 자리는 state 에 남는다), 그 뒤로는 늦게 올라오는 계약 때문에 최근 5주를 다시 훑는다.
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import path from 'node:path';
import { ROOT, API, apiKey, callApi, budgetLeft, saveUsage, stats } from './lib.mjs';
import { normContract } from './contract-match.mjs';

const DIR = path.join(ROOT, 'cache', 'contracts'), STATE = path.join(DIR, 'state.json');
const DAY = 86400e3, WEEK = 7 * DAY, MONTHS = 27, RESCAN_WEEKS = 5, LIMIT_MS = 7 * 60e3, ROWS = 500, CONC = 6;
export const WORDS = ['시스템', '홈페이지', '유지보수', '플랫폼', '전산', '정보화', '포털', '소프트웨어'];
const readJson = async (f, d) => { try { return JSON.parse(await readFile(f, 'utf8')); } catch { return d; } };
const ymd = (t) => new Date(t).toISOString().slice(0, 10).replace(/-/g, '');

if (!apiKey) { console.warn('DATA_GO_KR_KEY 가 없어 계약 기록 수집을 건너뜁니다.'); process.exit(0); }
await mkdir(DIR, { recursive: true });
const state = await readJson(STATE, { weeks: {} });
const now = Date.now(), t0 = now;
// 주 번호를 고정해 두면(1970년부터 7일씩) 언제 돌려도 같은 칸이 나온다.
const cur = Math.floor((now + 9 * 3600e3) / WEEK), first = cur - Math.ceil((MONTHS * 30.5) / 7);
const weeks = [];
for (let w = cur; w >= first; w--) if (cur - w < RESCAN_WEEKS ? now - Date.parse(state.weeks[w] || 0) > 20 * 3600e3 : !state.weeks[w]) weeks.push(w);

const months = new Map(); // 월 → Map(번호 → 계약). 건드린 달만 읽고 쓴다.
const monthOf = async (m) => months.get(m) || months.set(m, new Map((await readJson(path.join(DIR, m + '.json'), [])).map((c) => [c.no, c]))).get(m);
const late = () => Date.now() - t0 > LIMIT_MS;
let got = 0, failed = 0;

async function ask(word, w) {
  const a = w * WEEK, out = [];
  for (let page = 1; page <= 40; page++) {
    const r = await callApi(API.cntrct, 'getCntrctInfoListServcPPSSrch', { inqryDiv: '1', inqryBgnDate: ymd(a), inqryEndDate: ymd(a + 6 * DAY), cntrctNm: word, numOfRows: String(ROWS), pageNo: String(page) }, { allowNoData: true });
    out.push(...r.items);
    if (!r.items.length || out.length >= r.total) break;
  }
  return out;
}

const jobs = weeks.flatMap((w) => WORDS.map((word) => ({ w, word })));
const left = new Map(weeks.map((w) => [w, WORDS.length])), found = [];
await Promise.all(Array.from({ length: CONC }, async () => {
  while (jobs.length && !late() && failed < 10 && budgetLeft(API.cntrct)) {
    const { w, word } = jobs.shift();
    try {
      found.push(...(await ask(word, w)));
      left.set(w, left.get(w) - 1);
      if (!left.get(w)) state.weeks[w] = new Date().toISOString(); // 낱말을 다 물은 주만 끝난 것으로 친다
    } catch (e) { failed++; console.warn(`계약 조회 실패 ${word} ${ymd(w * WEEK)}: ${e.message}`); }
  }
}));

for (const it of found) {
  const c = normContract(it);
  if (!c) continue;
  got++;
  const m = await monthOf(c.d.slice(0, 7));
  if (!(m.get(c.no)?.d < c.d)) m.set(c.no, c);
}
for (const [m, map] of months) await writeFile(path.join(DIR, m + '.json'), '[\n' + [...map.values()].sort((a, b) => a.no.localeCompare(b.no)).map((c) => JSON.stringify(c)).join(',\n') + '\n]\n');
for (const w of Object.keys(state.weeks)) if (Number(w) < first) delete state.weeks[w];
await writeFile(STATE, JSON.stringify(state) + '\n');
await saveUsage();
console.log(`계약 기록: ${weeks.length}주 가운데 ${weeks.filter((w) => !left.get(w)).length}주 확인 · ${got}건 받음 · 실패 ${failed} · 호출 ${stats.calls}회`);
