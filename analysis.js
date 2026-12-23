// 분석 계산. 화면과 무관한 순수 함수만 둔다.
export const MIN_COUNT = 3; // 이보다 적으면 비교하지 않는다.

export const mean = (list) => (list.length ? list.reduce((a, b) => a + b, 0) / list.length : null);

const dayNumber = (day) => Date.parse(`${day}T00:00Z`) / 86400000;
export const dayAt = (today, back) => new Date((dayNumber(today) - back) * 86400000).toISOString().slice(0, 10);

// 오늘을 포함한 최근 days일. 미래 날짜 기록은 뺀다.
export function inRange(records, days, today) {
  const from = dayAt(today, days - 1);
  return records.filter((r) => r.at.slice(0, 10) >= from && r.at.slice(0, 10) <= today);
}

const present = (list) => list.filter((v) => v !== null);
const bpOf = (r) => (r.bp.length
  ? { sys: mean(r.bp.map((m) => m.sys)), dia: mean(r.bp.map((m) => m.dia)) } : null);

function bpMean(list) {
  return list.length ? { sys: mean(list.map((b) => b.sys)), dia: mean(list.map((b) => b.dia)) } : null;
}

// 날짜마다 한 줄. 하루에 여러 번 쟀으면 그날의 평균이다.
export function daily(records, days, today) {
  const byDay = Map.groupBy ? Map.groupBy(records, (r) => r.at.slice(0, 10)) : records.reduce(
    (map, r) => map.set(r.at.slice(0, 10), [...(map.get(r.at.slice(0, 10)) ?? []), r]), new Map());
  return Array.from({ length: days }, (_, i) => {
    const day = dayAt(today, days - 1 - i);
    const list = byDay.get(day) ?? [];
    const bp = bpMean(present(list.map(bpOf)));
    return {
      day,
      sys: bp?.sys ?? null,
      dia: bp?.dia ?? null,
      mood: mean(present(list.map((r) => r.mood))),
      sleep: mean(present(list.map((r) => r.sleep))),
    };
  });
}

function compare(groups) {
  return groups.map(([label, list]) => ({ label, count: list.length, ...(list.length >= MIN_COUNT ? bpMean(list) : {}) }));
}

// 기록 단위로 센다.
export function byTimeOfDay(records) {
  const pick = (from, to) => present(records
    .filter((r) => { const h = Number(r.at.slice(11, 13)); return h >= from && h < to; }).map(bpOf));
  return compare([['아침 (4~12시)', pick(4, 12)], ['저녁 (17~24시)', pick(17, 24)]]);
}

// 날짜 단위로 센다. 같은 날의 수면 시간 또는 평균 기분과 그날 평균 혈압을 짝짓는다.
export function bySleep(rows) {
  const pick = (min, max) => rows.filter((d) => d.sys !== null && d.sleep !== null && d.sleep >= min && d.sleep < max);
  return compare([['6시간 미만', pick(0, 6)], ['6~8시간 미만', pick(6, 8)], ['8시간 이상', pick(8, Infinity)]]);
}

export function byMood(rows) {
  const pick = (min, max) => rows.filter((d) => d.sys !== null && d.mood !== null && d.mood >= min && d.mood < max);
  return compare([['나쁨 (2.5 미만)', pick(0, 2.5)], ['보통 (2.5~3.5 미만)', pick(2.5, 3.5)], ['좋음 (3.5 이상)', pick(3.5, 6)]]);
}
