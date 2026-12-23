// 기록 형식과 검증. 화면 입력과 백업 가져오기가 같은 규칙을 쓴다.
export const SYMPTOM_GROUPS = [
  ['머리', ['두통', '한쪽 머리 통증', '관자놀이 통증', '뒷머리 통증', '머리 무거움', '어지러움', '빙빙 도는 느낌', '멍함']],
  ['눈', ['눈 침침함', '눈 피로', '눈 건조함', '눈 충혈', '눈 통증', '눈꺼풀 떨림']],
  ['귀·코', ['귀울림', '귀 먹먹함', '코막힘', '콧물', '재채기', '코피']],
  ['입·목구멍', ['목구멍 통증', '목 이물감', '목 쉼', '입 마름', '입안 헐음', '치통·잇몸 통증']],
  ['가슴·호흡', ['두근거림', '맥박이 불규칙한 느낌', '가슴 답답함', '가슴 통증', '숨참', '기침', '가래']],
  ['위·배', ['소화불량', '속쓰림', '신물 올라옴', '더부룩함', '가스 참', '메스꺼움', '구토', '복통', '윗배 통증', '아랫배 통증', '식욕 없음', '식욕 늘어남']],
  ['대소변', ['설사', '변비', '잔변감', '소변 자주 봄', '밤에 소변 보러 깸', '소변 볼 때 통증']],
  ['목·어깨·허리', ['뒷목 뻣뻣함', '목 통증', '어깨 결림', '등 통증', '허리 통증', '골반 통증']],
  ['팔다리·관절', ['근육통', '손목·손가락 통증', '팔꿈치 통증', '무릎 통증', '발목·발 통증', '손발 저림', '손발 차가움', '손 떨림', '다리 쥐남', '다리 무거움']],
  ['피부', ['가려움', '두드러기', '발진', '뾰루지', '피부 건조함', '멍']],
  ['온몸', ['피로', '기운 없음', '몸살', '통증', '열', '오한', '식은땀', '얼굴 화끈거림', '붓기', '얼굴 붓기', '손발 붓기']],
  ['잠', ['잠 설침', '잠들기 어려움', '자다가 자주 깸', '너무 일찍 깸', '자도 개운하지 않음', '낮에 졸림']],
];
export const DEFAULT_SYMPTOMS = SYMPTOM_GROUPS.flatMap(([, names]) => names);

// 증상 목록을 고쳐 둔 사람에게도 새 기본 증상을 한 번 더해 준다. 직접 뺀 증상은 되살리지 않는다.
// 기본 증상을 늘리면 SYMPTOMS_VERSION을 올리고, 늘리기 전 목록을 아래에 남긴다.
export const SYMPTOMS_VERSION = 3;
const OLD_DEFAULTS = {
  1: ['두통', '어지러움', '피로', '소화불량', '통증'],
  2: ['두통', '어지러움', '뒷목 뻣뻣함', '눈 침침함', '귀울림', '두근거림', '가슴 답답함', '숨참', '기침', '소화불량', '메스꺼움', '복통',
    '설사', '변비', '식욕 없음', '피로', '통증', '근육통', '열', '오한', '붓기', '손발 저림', '잠 설침'],
};
export const addNewDefaults = (saved, version) => [
  ...new Set([...saved, ...DEFAULT_SYMPTOMS.filter((s) => !(OLD_DEFAULTS[version] ?? DEFAULT_SYMPTOMS).includes(s))])];

// 목록에 있는 증상을 부위별로 묶는다. 기본 목록에 없는 증상은 맨 뒤에 모은다.
export const groupSymptoms = (names) => [
  ...SYMPTOM_GROUPS.map(([title, list]) => [title, list.filter((s) => names.includes(s))]),
  ['직접 추가', names.filter((s) => !DEFAULT_SYMPTOMS.includes(s))],
].filter(([, list]) => list.length);

// 저장 값은 1~5 그대로 두고 화면에만 단어로 보여준다.
export const MOODS = ['많이 힘듦', '별로', '보통', '좋음', '아주 좋음'];
export const BODIES = ['많이 안 좋음', '안 좋음', '보통', '좋음', '아주 좋음'];
export const wordFor = (words, value) => words[Math.round(value) - 1];
export const MOOD_WORDS = ['행복', '평온', '설렘', '뿌듯', '감사', '홀가분', '지침', '무기력', '우울', '불안', '긴장', '짜증', '화남', '외로움', '걱정'];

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
  // moodWords는 나중에 생긴 항목이라 예전 기록에는 없다.
  const words = r.moodWords ?? [];
  if (!Array.isArray(words) || words.some((s) => typeof s !== 'string')) return '기분 단어를 확인해 주세요.';
  if (typeof r.memo !== 'string') return '메모를 확인해 주세요.';
  if (r.mood === null && r.body === null && !r.bp.length && r.sleep === null && !r.symptoms.length && !words.length && !r.memo) {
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
    const { id, at, mood, body, bp, sleep, symptoms, moodWords = [], memo, updatedAt, source } = r;
    return { id, at, mood, body, bp: bp.map(({ sys, dia, pulse }) => ({ sys, dia, pulse })), sleep, symptoms, moodWords, memo, updatedAt, ...(source === 'health' && { source }) };
  });
  const symptoms = Array.isArray(data.symptoms) ? data.symptoms.filter((s) => typeof s === 'string' && s) : [];
  return { records, symptoms };
}

// 같은 기록은 나중에 고친 쪽을 남긴다.
export function newerOnly(current, incoming) {
  const known = new Map(current.map((r) => [r.id, r.updatedAt]));
  return incoming.filter((r) => !(known.get(r.id) >= r.updatedAt));
}
