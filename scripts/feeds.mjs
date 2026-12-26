// 새 공고 구독 주소를 만든다: RSS(새 글 알림)와 캘린더 구독(마감 일정).
//   node scripts/feeds.mjs   → site/feeds/all.xml, all.ics, ind-1468.xml, ind-1468.ics, index.json …
// 사이트가 정적이라 사람마다 다른 조건으로 걸러 줄 수 없어서, 전체 + 업종 코드별 + 지역별로 나눠 만든다.
// 배포할 때마다 만들고 저장소에는 넣지 않는다(.gitignore).

import { readFile, writeFile, mkdir, rm } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'site', 'feeds');
const SITE = (process.env.SITE_URL || 'https://jsb-human.github.io/public-bid-board').replace(/\/$/, '');
const MAX_ITEMS = 60;

const { items: bids = [] } = JSON.parse(await readFile(path.join(ROOT, 'site', 'data', 'bids.json'), 'utf8'));
const kst = (s) => { const t = Date.parse(String(s || '').replace(' ', 'T') + '+09:00'); return Number.isFinite(t) ? t : null; };
const xml = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' }[c]));
const ics = (s) => String(s ?? '').replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replace(/[,;]/g, (c) => '\\' + c);
const utc = (ms) => new Date(ms).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
const eok = (n) => (!n ? '' : n >= 1e8 ? `${(n / 1e8).toFixed(1)}억` : `${Math.round(n / 1e4).toLocaleString('ko-KR')}만`);
const codesOf = (b) => [...new Set((b.licenses || []).map((l) => String(l.name || '').match(/\/\s*(\d{4})\s*$/)?.[1]).filter(Boolean))];
const regionsOf = (b) => [...new Set((b.regions || []).map((r) => String(r).slice(0, 2)).filter(Boolean))];
const link = (b) => `${SITE}/#?bid=${encodeURIComponent(b.id)}`;
const now = Date.now();

// 아직 마감 안 된 공고만, 새로 올라온 순
const open = bids
  .filter((b) => { const d = kst(b.deadline); return d == null || d > now; })
  .sort((a, b) => (kst(b.posted) || 0) - (kst(a.posted) || 0));

function rss(title, desc, list) {
  const items = list.slice(0, MAX_ITEMS).map((b) => {
    const bits = [b.org, b.amount && `추정 ${eok(b.amount)}원`, b.deadline && `입찰 마감 ${b.deadline.slice(0, 16)}`, b.detail?.regDeadline && `참가등록 마감 ${b.detail.regDeadline.slice(0, 16)}`, (b.licenses || []).map((l) => l.name).join(', ')].filter(Boolean);
    return `<item><title>${xml(b.title)}</title><link>${xml(link(b))}</link><guid isPermaLink="false">${xml(b.id + '-' + (b.ord || ''))}</guid>`
      + `${kst(b.posted) ? `<pubDate>${new Date(kst(b.posted)).toUTCString()}</pubDate>` : ''}<description>${xml(bits.join(' · '))}</description></item>`;
  }).join('\n');
  return `<?xml version="1.0" encoding="UTF-8"?>\n<rss version="2.0"><channel><title>${xml(title)}</title><link>${xml(SITE + '/')}</link><description>${xml(desc)}</description><language>ko</language><lastBuildDate>${new Date(now).toUTCString()}</lastBuildDate>\n${items}\n</channel></rss>\n`;
}

function cal(title, list) {
  const ev = [];
  for (const b of list) {
    const day = (s) => (s ? kst(s.length > 10 ? s : s + ' 23:59') : null);
    for (const [kind, label, at] of [['bid', '입찰마감', kst(b.deadline)], ['reg', '참가등록마감', kst(b.detail?.regDeadline)], ['visit', '제안서 방문제출', day(b.doc?.due?.to)], ['pre', '자격서류 제출', day(b.doc?.pre?.to)]]) {
      if (!at || at < now - 86400e3) continue;
      ev.push(['BEGIN:VEVENT', `UID:${b.id}-${kind}@public-bid-board`, `DTSTAMP:${utc(now)}`, `DTSTART:${utc(at - 3600e3)}`, `DTEND:${utc(at)}`,
        `SUMMARY:${ics(`[${label}] ${b.title}`)}`, `DESCRIPTION:${ics(`${b.org}${b.amount ? ` · 추정 ${eok(b.amount)}원` : ''}\n${link(b)}`)}`, `URL:${link(b)}`,
        'BEGIN:VALARM', 'ACTION:DISPLAY', 'TRIGGER:-P1D', `DESCRIPTION:${ics(`내일 ${label}`)}`, 'END:VALARM', 'END:VEVENT'].join('\r\n'));
    }
  }
  return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//public-bid-board//KO', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH',
    `X-WR-CALNAME:${ics(title)}`, 'X-WR-TIMEZONE:Asia/Seoul', 'REFRESH-INTERVAL;VALUE=DURATION:PT6H', 'X-PUBLISHED-TTL:PT6H', ...ev, 'END:VCALENDAR'].join('\r\n') + '\r\n';
}

await rm(OUT, { recursive: true, force: true });
await mkdir(OUT, { recursive: true });
const index = { updatedAt: new Date(now).toISOString(), site: SITE, feeds: [] };
async function put(key, title, desc, list) {
  if (!list.length) return;
  await writeFile(path.join(OUT, key + '.xml'), rss(title, desc, list));
  await writeFile(path.join(OUT, key + '.ics'), cal(title, list));
  index.feeds.push({ key, title, count: list.length });
}

await put('all', '입찰노트 · 새 공고 전체', '입찰노트가 모은 공공 정보화 사업 공고', open);
const byCode = new Map(), byRegion = new Map();
const codeName = new Map();
for (const b of open) {
  for (const l of b.licenses || []) { const m = String(l.name || '').match(/^(.*?)\s*\/\s*(\d{4})\s*$/); if (m) codeName.set(m[2], m[1]); }
  for (const c of codesOf(b)) (byCode.get(c) || byCode.set(c, []).get(c)).push(b);
  for (const r of regionsOf(b)) (byRegion.get(r) || byRegion.set(r, []).get(r)).push(b);
}
for (const [c, list] of byCode) await put(`ind-${c}`, `입찰노트 · 업종 ${codeName.get(c) || c}(${c})`, `참가 자격 업종 ${c}이 들어간 공고`, list);
const REGION_KEY = { 서울: 'seoul', 경기: 'gyeonggi', 인천: 'incheon', 부산: 'busan', 대구: 'daegu', 광주: 'gwangju', 대전: 'daejeon', 울산: 'ulsan', 세종: 'sejong', 강원: 'gangwon', 충북: 'chungbuk', 충남: 'chungnam', 전북: 'jeonbuk', 전남: 'jeonnam', 경북: 'gyeongbuk', 경남: 'gyeongnam', 제주: 'jeju' };
for (const [r, list] of byRegion) if (REGION_KEY[r]) { await put(`region-${REGION_KEY[r]}`, `입찰노트 · ${r} 지역 제한 공고`, `${r} 지역 업체만 참가할 수 있는 공고`, list); index.feeds.at(-1).region = r; }
for (const f of index.feeds) if (f.key.startsWith('ind-')) { f.code = f.key.slice(4); f.name = codeName.get(f.code) || ''; }
await writeFile(path.join(OUT, 'index.json'), JSON.stringify(index) + '\n');
console.log(`구독 주소: ${index.feeds.length}개 (진행 중 공고 ${open.length}건)`);
