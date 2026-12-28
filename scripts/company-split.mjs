// 업체 자료(companies.json)를 화면이 가볍게 읽도록 둘로 나눈다.
//
//   node scripts/company-split.mjs        ← 이미 만든 companies.json 으로 다시 나눌 때
//
// - site/data/company-list.json : 업체 목록에 필요한 것만 (이름·지역·합계·연도별 합계)
// - site/data/co/<사업자번호 끝 두 자리>.json : 업체 상세 (이력·관계·업종·직원 수·재무)
// companies.json 전체는 관계도와 scripts/strategy.mjs 가 그대로 쓴다.

import { readFile, writeFile, mkdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { companyHistoryStats } from '../site/company-stats.js';

const DATA = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'site', 'data');
const yearOf = (s) => String(s || '').match(/^([0-9]{4})-/)?.[1] || '';
export const shardOf = (bizno) => String(bizno).slice(-2).padStart(2, '0');

// 목록 한 줄: 화면(site/insights.js)이 전체 자료와 같은 이름으로 읽도록 모양을 맞춘다.
export function listRow(c) {
  const byYear = new Map();
  for (const h of c.history || []) {
    const y = yearOf(h.openedAt);
    if (!y) continue;
    if (!byYear.has(y)) byYear.set(y, []);
    byYear.get(y).push(h);
  }
  const y = {};
  for (const [year, rows] of byYear) {
    y[year] = { ...companyHistoryStats(rows), lastAt: rows.reduce((m, h) => (h.openedAt > m ? h.openedAt : m), '') };
  }
  const row = { bizno: c.bizno, name: c.name, ceo: c.ceo, stats: c.stats, y };
  const employees = c.nps?.length ? c.nps[c.nps.length - 1].cnt : c.basic?.employees;
  if (c.basic?.region || employees != null) row.basic = { region: c.basic?.region, employees };
  if (c.status) row.status = c.status;
  return row;
}

export async function writeCompanyViews({ updatedAt, items }) {
  const years = [...new Set(items.flatMap((c) => (c.history || []).map((h) => yearOf(h.openedAt))).filter(Boolean))].sort().reverse();
  await writeFile(path.join(DATA, 'company-list.json'), JSON.stringify({ updatedAt, years, items: items.map(listRow) }) + '\n');

  const shards = new Map(Array.from({ length: 100 }, (_, i) => [String(i).padStart(2, '0'), {}]));
  for (const c of items) (shards.get(shardOf(c.bizno)) ?? shards.get('00'))[c.bizno] = c;
  await mkdir(path.join(DATA, 'co'), { recursive: true });
  await Promise.all([...shards].map(([key, byBizno]) => writeFile(path.join(DATA, 'co', `${key}.json`), JSON.stringify({ updatedAt, items: byBizno }) + '\n')));
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  const payload = JSON.parse(await readFile(path.join(DATA, 'companies.json'), 'utf8'));
  await writeCompanyViews(payload);
  console.log(`업체 ${payload.items.length}곳을 목록 1개와 상세 100조각으로 나눴어요.`);
}
