const DAY = 86_400_000;
const KST = 9 * 3_600_000;

// 같은 한국 날짜에 속하는 마감만 한 칸으로 묶는다. 오늘은 남은 마감만 센다.
export function deadlineCalendar(timestamps, now = Date.now()) {
  const today = Math.floor((now + KST) / DAY);
  const days = Array.from({ length: 14 }, (_, i) => {
    const d = new Date((today + i) * DAY);
    return {
      key: d.toISOString().slice(0, 10),
      month: d.getUTCMonth() + 1,
      date: d.getUTCDate(),
      weekday: d.getUTCDay(),
      count: 0,
    };
  });
  let total = 0, later = 0, max = 0;
  for (const time of timestamps) {
    if (!Number.isFinite(time) || time < now || time > 8.64e15) continue;
    const i = Math.floor((time + KST) / DAY) - today;
    if (i >= days.length) {
      later++;
      continue;
    }
    const count = ++days[i].count;
    total++;
    max = Math.max(max, count);
  }
  return { days, total, later, max };
}

const week = ['일', '월', '화', '수', '목', '금', '토'];
const number = new Intl.NumberFormat('ko-KR');

export function calendarMarkup(model, selectedDay, byRegistration, unconfirmed = 0, expired = 0) {
  const { days, total, later, max } = model;
  const first = days[0], last = days.at(-1);
  const range = `${first.month}월 ${first.date}일 – ${last.month === first.month ? '' : last.month + '월 '}${last.date}일`;
  const type = byRegistration ? '참가등록' : '입찰';
  const buttons = days.map(({ key, month, date, weekday, count }, index) => {
    const today = index === 0;
    const selected = key === selectedDay;
    const top = today ? '오늘' : date === 1 ? month + '월' : week[weekday];
    const label = `${today ? '오늘 ' : ''}${month}월 ${date}일 ${week[weekday]}요일 ${type} 마감 ${number.format(count)}건`;
    return `<button type="button" class="day${today ? ' today' : ''}" data-day="${key}" data-weekday="${weekday}"
      ${today ? 'aria-current="date"' : ''} aria-label="${label}" title="${label}" aria-pressed="${selected}" ${count || selected ? '' : 'disabled'}>
      <span class="wd">${top}</span><b>${date}</b>
      <span class="day-count">${count ? count + '<small>건</small>' : '–'}</span>
      <span class="day-bar" aria-hidden="true"><i style="width:${count ? count / max * 100 : 0}%"></i></span>
    </button>`;
  }).join('');
  return `<div class="cal-h"><strong>${range}</strong>
    <div class="cal-switch" role="group" aria-label="달력 마감 기준">
      <button type="button" data-basis="bid" aria-pressed="${!byRegistration}">입찰 마감</button>
      <button type="button" data-basis="registration" aria-pressed="${byRegistration}">참가등록 마감</button>
    </div></div>
    <div class="cal-days">${buttons}</div>
    <div class="cal-foot"><span class="cal-totals"><span>2주 내 <b>${number.format(total)}건</b></span>${later ? '<span>이후 ' + number.format(later) + '건</span>' : ''}${expired ? '<span>종료 ' + number.format(expired) + '건</span>' : ''}${unconfirmed ? '<span>미정 ' + number.format(unconfirmed) + '건</span>' : ''}</span>
      ${selectedDay ? '<button type="button" data-clear-day>날짜 해제 ×</button>' : ''}</div>`;
}
