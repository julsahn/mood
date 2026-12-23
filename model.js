// 기록 형식과 검증. 화면 입력과 백업 가져오기가 같은 규칙을 쓴다.
export const DEFAULT_SYMPTOMS = ['두통', '어지러움', '피로', '소화불량', '통증'];

const isInt = (v, min, max) => Number.isInteger(v) && v >= min && v <= max;

export function isLocalTime(s) {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(s)) return false;
  const d = new Date(`${s}Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 16) === s;
}

// 문제가 있으면 안내 문구를, 없으면 null을 돌려준다.
export function validate(r) {
  if (!isLocalTime(r.at)) return '기록 시각을 확인해 주세요.';
  if (r.mood !== null && !isInt(r.mood, 1, 5)) return '기분 값을 확인해 주세요.';
  if (r.body !== null && !isInt(r.body, 1, 5)) return '몸 상태 값을 확인해 주세요.';
  if (!Array.isArray(r.bp) || r.bp.length > 3) return '혈압은 3회까지 입력할 수 있습니다.';
  for (const m of r.bp) {
    if (!m || m.sys === null || m.dia === null) return '수축기와 이완기 혈압을 함께 입력해 주세요.';
    if (!isInt(m.sys, 50, 260)) return '수축기 혈압은 50~260 사이의 정수로 입력해 주세요.';
    if (!isInt(m.dia, 30, 160)) return '이완기 혈압은 30~160 사이의 정수로 입력해 주세요.';
    if (m.dia >= m.sys) return '이완기 혈압은 수축기보다 낮아야 합니다.';
    if (m.pulse !== null && !isInt(m.pulse, 30, 220)) return '맥박은 30~220 사이의 정수로 입력해 주세요.';
  }
  if (r.sleep !== null && !(typeof r.sleep === 'number' && r.sleep >= 0 && r.sleep <= 24)) {
    return '수면 시간은 0~24 사이로 입력해 주세요.';
  }
  if (!Array.isArray(r.symptoms) || r.symptoms.some((s) => typeof s !== 'string')) return '증상을 확인해 주세요.';
  if (typeof r.memo !== 'string') return '메모를 확인해 주세요.';
  if (r.mood === null && r.body === null && !r.bp.length && r.sleep === null && !r.symptoms.length && !r.memo) {
    return '한 가지 이상 입력해 주세요.';
  }
  return null;
}

export function makeBackup(records, symptoms) {
  return JSON.stringify({ app: 'mood', version: 1, exportedAt: new Date().toISOString(), symptoms, records }, null, 2);
}

export function parseBackup(text) {
  let data;
  try { data = JSON.parse(text); } catch { throw new Error('JSON 파일이 아닙니다.'); }
  if (data?.app !== 'mood' || data.version !== 1 || !Array.isArray(data.records)) {
    throw new Error('이 앱의 백업 파일이 아닙니다.');
  }
  const records = data.records.map((r, i) => {
    const ok = r && typeof r.id === 'string' && r.id && Number.isFinite(r.updatedAt);
    const problem = ok ? validate(r) : '기록 형식이 올바르지 않습니다.';
    if (problem) throw new Error(`${i + 1}번째 기록: ${problem}`);
    const { id, at, mood, body, bp, sleep, symptoms, memo, updatedAt } = r;
    return { id, at, mood, body, bp: bp.map(({ sys, dia, pulse }) => ({ sys, dia, pulse })), sleep, symptoms, memo, updatedAt };
  });
  const symptoms = Array.isArray(data.symptoms) ? data.symptoms.filter((s) => typeof s === 'string' && s) : [];
  return { records, symptoms };
}

// 같은 기록은 나중에 고친 쪽을 남긴다.
export function newerOnly(current, incoming) {
  const known = new Map(current.map((r) => [r.id, r.updatedAt]));
  return incoming.filter((r) => !(known.get(r.id) >= r.updatedAt));
}
