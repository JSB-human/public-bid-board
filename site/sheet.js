// 참가 판단 한 장: 공고 하나의 판단 근거를 회의용으로 모은다. 여기서는 모양만 만들고 숫자는 strategy-ui.js 가 넣는다.
// d = { title, org, id, url, made, company, verdict:{tone,text}, tiles:[[이름,값,설명]], groups:[{h,rows:[[이름,값,tone]]}], good:[], bad:[], memo }
const DAYS = '일월화수목금토';

// '2026-12-29 10:00:00' → '12.29(화) 10:00 · 6일 남음'
export function when(s, now = Date.now()) {
  const m = String(s || '').match(/^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}:\d{2}))?/);
  if (!m) return '';
  const day = Date.UTC(+m[1], +m[2] - 1, +m[3]), today = Math.floor((now + 9 * 3600e3) / 864e5) * 864e5, left = Math.round((day - today) / 864e5);
  const ended = Date.parse(`${m[1]}-${m[2]}-${m[3]}T${m[4] || '23:59'}:00+09:00`) < now;
  return `${+m[2]}.${+m[3]}(${DAYS[new Date(day).getUTCDay()]})${m[4] ? ` ${m[4]}` : ''} · ${ended ? '지남' : left === 0 ? '오늘' : `${left}일 남음`}`;
}

const groupsOf = (d) => d.groups.map((g) => ({ ...g, rows: g.rows.filter((r) => r && r[1]) })).filter((g) => g.rows.length);
const MARK = { ok: '맞음', warn: '확인', bad: '안 맞음', info: '참고' };

export function sheetHtml(d, esc) {
  const list = (title, xs) => (xs.length ? `<div><h3>${title}</h3><ul>${xs.map((x) => `<li>${esc(x)}</li>`).join('')}</ul></div>` : '');
  return `<article class="sht">
    <header><small>참가 판단 한 장${d.company ? ` · ${esc(d.company)}` : ''}</small><h2>${esc(d.title)}</h2><p>${esc(d.org)} · ${esc(d.id)}</p></header>
    <p class="sht-v ${d.verdict.tone}">${esc(d.verdict.text)}</p>
    <dl class="sht-tiles">${d.tiles.filter((t) => t && t[1]).map(([k, v, s]) => `<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd>${s ? `<small>${esc(s)}</small>` : ''}</div>`).join('')}</dl>
    ${d.good.length || d.bad.length ? `<div class="sht-two">${list('유리한 점', d.good)}${list('불리한 점', d.bad)}</div>` : ''}
    <div class="sht-groups">${groupsOf(d).map((g, i, all) => `<section${g.half && all.filter((x) => x.half).length === 2 ? ' class="half"' : ''}><h3>${esc(g.h)}</h3><dl>${g.rows.map(([k, v, t]) => `<div><dt>${esc(k)}</dt><dd>${MARK[t] ? `<em class="${t}">${MARK[t]}</em>` : ''}${esc(v)}</dd></div>`).join('')}</dl></section>`).join('')}</div>
    <div class="sht-sign"><span>□ 참가</span><span>□ 보류</span><span>□ 불참</span><span>담당</span><span>메모${d.memo ? ` ${esc(d.memo)}` : ''}</span></div>
    <footer>${esc(d.made)} 입찰노트에서 만듦. 자격과 일정은 공고문이 기준이에요. 수주 가능성은 제안서 품질과 투찰 가격을 반영하지 않아요.</footer>
  </article>`;
}

export function sheetText(d) {
  const out = [`[참가 판단] ${d.title}`, `${d.org} · ${d.id}`, '', `▶ ${d.verdict.text}`];
  for (const [k, v, s] of d.tiles.filter((t) => t && t[1])) out.push(`- ${k}: ${v}${s ? ` (${s})` : ''}`);
  for (const [h, xs] of [['유리한 점', d.good], ['불리한 점', d.bad]]) if (xs.length) out.push('', `■ ${h}`, ...xs.map((x) => `- ${x}`));
  for (const g of groupsOf(d)) out.push('', `■ ${g.h}`, ...g.rows.map(([k, v, t]) => `- ${k}: ${v}${t === 'warn' || t === 'bad' ? ` [${MARK[t]}]` : ''}`));
  if (d.memo) out.push('', `메모: ${d.memo}`);
  return [...out, '', d.url].join('\n').trim();
}
