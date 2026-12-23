// 안드로이드 앱에서만 동작한다. 앱이 Health Connect에서 읽어 준 원본을 이 앱의 기록으로 바꾼다.
import { validate } from './model.js?v=6';

export const native = globalThis.MoodNative ?? null;

const HOUR = 3600000;
const pad = (n) => String(n).padStart(2, '0');
const localTime = (ms) => {
  const d = new Date(ms);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

const blank = (id, at, now) => ({
  id, at, mood: null, body: null, bp: [], sleep: null, symptoms: [], moodWords: [], memo: '', updatedAt: now, source: 'health',
});

// 겹치는 구간은 한 번만 센다.
function totalLength(spans) {
  let sum = 0;
  let end = -Infinity;
  for (const [s, e] of [...spans].sort((a, b) => a[0] - b[0])) {
    if (e > end) { sum += e - Math.max(s, end); end = e; }
  }
  return sum;
}

// 잠에서 깬 날짜로 묶고, 깨어 있던 시간은 뺀다. 낮잠은 그날 수면에 더한다.
// 읽는 기간의 첫 이틀은 잠의 일부만 들어왔을 수 있어 건너뛴다.
function sleepRecords(sessions, from, now) {
  const days = new Map();
  const partial = localTime(from + 24 * HOUR).slice(0, 10);
  for (const s of sessions) {
    if (!(s.end > s.start)) continue;
    const day = localTime(s.end).slice(0, 10);
    if (day <= partial) continue;
    days.set(day, [...(days.get(day) ?? []), s]);
  }
  return [...days].map(([day, list]) => {
    const inBed = totalLength(list.map((s) => [s.start, s.end]));
    const awake = totalLength(list.flatMap((s) => s.awake
      .map(([a, b]) => [Math.max(a, s.start), Math.min(b, s.end)]).filter(([a, b]) => b > a)));
    const main = list.reduce((a, b) => (b.end - b.start > a.end - a.start ? b : a));
    return { ...blank(`hc-sleep-${day}`, localTime(main.end), now), sleep: Math.round(((inBed - awake) / HOUR) * 10) / 10 };
  });
}

const bpRecords = (list, now) => list.map((m) => ({
  ...blank(`hc-bp-${m.id}`, localTime(m.time), now), bp: [{ sys: Math.round(m.sys), dia: Math.round(m.dia), pulse: null }],
}));

const valueOf = (r) => JSON.stringify([r.at, r.sleep, r.bp]);
const sameBp = (a, b) => a.at === b.at && a.bp.some((m) => m.sys === b.bp[0].sys && m.dia === b.bp[0].dia);

// 저장할 기록만 돌려준다. 직접 입력하거나 고친 기록이 항상 우선이고, 지운 기록은 되살리지 않는다.
export function toImport(data, records, deleted, now = Date.now()) {
  const byId = new Map(records.map((r) => [r.id, r]));
  const removed = new Set(deleted);
  const result = [];
  for (const r of [...sleepRecords(data.sleep, data.from, now), ...bpRecords(data.bp, now)]) {
    const old = byId.get(r.id);
    if (removed.has(r.id) || validate(r)) continue;
    if (old && (old.source !== 'health' || valueOf(old) === valueOf(r))) continue;
    const others = [...records, ...result].filter((o) => o.id !== r.id);
    if (r.sleep !== null && others.some((o) => o.sleep !== null && o.at.slice(0, 10) === r.at.slice(0, 10))) continue;
    if (r.bp.length && others.some((o) => sameBp(o, r))) continue;
    result.push(r);
  }
  return result;
}

// 앱이 결과를 window.moodNativeResult(이름, 값)으로 돌려준다.
const waiting = new Map();
if (native) {
  globalThis.moodNativeResult = (name, value) => { waiting.get(name)?.(value); waiting.delete(name); };
}
const ask = (name, start) => new Promise((resolve) => {
  waiting.get(name)?.({ error: 'replaced' });
  waiting.set(name, resolve);
  start();
});

export const readHealth = (askPermission) => ask('health', () => native.readHealth(askPermission));
export const saveFile = (name, text) => ask('file', () => native.saveFile(name, text));
