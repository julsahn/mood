import * as db from './db.js';
import { MIN_COUNT, mean, inRange, daily, byTimeOfDay, bySleep, byMood } from './analysis.js';
import { chart } from './chart.js';
import { DEFAULT_SYMPTOMS, validate, makeBackup, parseBackup, newerOnly } from './model.js';

const $ = (id) => document.getElementById(id);
const LABELS = ['매우 나쁨', '나쁨', '보통', '좋음', '매우 좋음'];

let records = [];
let symptoms = DEFAULT_SYMPTOMS;
let editing = null;
let deleteId = null;
let days = 30;

function el(tag, props = {}, ...children) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
}

function toast(text) {
  $('toast').textContent = text;
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => { $('toast').textContent = ''; }, 3500);
}

const pad = (n) => String(n).padStart(2, '0');
function nowLocal() {
  const d = new Date();
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

// ---- 화면 전환 ----
function show(view) {
  for (const name of ['entry', 'list', 'stats', 'settings']) $(`view-${name}`).hidden = name !== view;
  document.querySelectorAll('nav button').forEach((b) => {
    if (b.dataset.view === view) b.setAttribute('aria-current', 'page');
    else b.removeAttribute('aria-current');
  });
  if (view === 'list') renderList();
  if (view === 'stats') renderStats();
  if (view === 'settings') renderSettings();
  window.scrollTo(0, 0);
}

// ---- 입력 ----
function buildScale(id) {
  LABELS.forEach((label, i) => {
    const input = el('input', { type: 'radio', name: id, value: i + 1 });
    // 고른 값을 다시 누르면 선택을 푼다.
    let was = false;
    const wrap = el('label', {}, input, el('b', { textContent: i + 1 }), el('span', { textContent: label }));
    wrap.addEventListener('pointerdown', () => { was = input.checked; });
    input.addEventListener('click', () => { if (was) input.checked = false; was = false; });
    $(id).append(wrap);
  });
}

function addBpRow(m = {}) {
  const field = (name, value) => el('input', {
    type: 'text', inputMode: 'numeric', autocomplete: 'off', maxLength: 3, value: value ?? '', ariaLabel: name,
  });
  const row = el('div', { className: 'bp-row' }, field('수축기', m.sys), field('이완기', m.dia), field('맥박', m.pulse));
  $('bp-rows').append(row);
  $('bp-add').hidden = $('bp-rows').children.length >= 3;
}

function renderSymptomChips(selected) {
  const names = [...new Set([...symptoms, ...selected])];
  $('symptoms').replaceChildren(...names.map((name) => el('label', {},
    el('input', { type: 'checkbox', value: name, checked: selected.includes(name) }),
    el('span', { textContent: name }))));
}

const checkedValues = (id) => [...$(id).querySelectorAll('input:checked')].map((i) => i.value);

function fillForm(r) {
  editing = r;
  $('entry-title').textContent = r ? '기록 수정' : '지금 기록하기';
  $('cancel-edit').hidden = !r;
  $('entry-error').textContent = '';
  $('at').value = r?.at ?? nowLocal();
  for (const key of ['mood', 'body']) {
    $(key).querySelectorAll('input').forEach((i) => { i.checked = Number(i.value) === r?.[key]; });
  }
  $('bp-rows').replaceChildren();
  (r?.bp.length ? r.bp : [{}]).forEach(addBpRow);
  renderSymptomChips(r?.symptoms ?? []);
  $('sleep').value = r?.sleep ?? '';
  $('memo').value = r?.memo ?? '';
}

// 빈 칸은 null, 숫자가 아니면 NaN이 되어 검증에서 걸린다.
const num = (text) => (text.trim() === '' ? null : Number(text.trim().replace(',', '.')));

function readForm() {
  const pick = (id) => { const [v] = checkedValues(id); return v ? Number(v) : null; };
  const bp = [...$('bp-rows').children]
    .map((row) => { const [sys, dia, pulse] = [...row.children].map((i) => num(i.value)); return { sys, dia, pulse }; })
    .filter((m) => m.sys !== null || m.dia !== null || m.pulse !== null);
  return {
    id: editing?.id ?? crypto.randomUUID(),
    at: $('at').value.slice(0, 16),
    mood: pick('mood'),
    body: pick('body'),
    bp,
    sleep: num($('sleep').value),
    symptoms: checkedValues('symptoms'),
    memo: $('memo').value.trim(),
    updatedAt: Date.now(),
  };
}

async function save(event) {
  event.preventDefault();
  const r = readForm();
  let problem = validate(r);
  if (!problem && r.sleep !== null
    && records.some((o) => o.id !== r.id && o.sleep !== null && o.at.slice(0, 10) === r.at.slice(0, 10))) {
    problem = '이 날짜에는 수면 시간이 이미 있습니다. 기록 화면에서 수정해 주세요.';
  }
  $('entry-error').textContent = problem ?? '';
  if (problem) return;
  const wasEditing = Boolean(editing);
  try {
    await db.putRecords([r]);
  } catch (e) {
    $('entry-error').textContent = `저장하지 못했습니다. 입력한 내용은 그대로 있습니다. (${e?.message ?? e})`;
    return;
  }
  records = [...records.filter((o) => o.id !== r.id), r];
  fillForm(null);
  toast(wasEditing ? '수정했습니다.' : '저장했습니다.');
  if (wasEditing) show('list'); else window.scrollTo(0, 0);
  navigator.storage?.persist?.().catch(() => {});
}

// ---- 기록 ----
const average = (list) => Math.round(list.reduce((a, b) => a + b, 0) / list.length);

function summary(r) {
  const parts = [];
  if (r.mood !== null) parts.push(`기분 ${r.mood}`);
  if (r.body !== null) parts.push(`몸 상태 ${r.body}`);
  if (r.bp.length) {
    const pulses = r.bp.map((m) => m.pulse).filter((p) => p !== null);
    parts.push(`혈압 ${average(r.bp.map((m) => m.sys))}/${average(r.bp.map((m) => m.dia))}${r.bp.length > 1 ? ` (${r.bp.length}회 평균)` : ''}`);
    if (pulses.length) parts.push(`맥박 ${average(pulses)}`);
  }
  if (r.sleep !== null) parts.push(`수면 ${r.sleep}시간`);
  return parts.join(' · ');
}

function renderList() {
  const sorted = [...records].sort((a, b) => b.at.localeCompare(a.at));
  if (!sorted.length) {
    $('list').replaceChildren(el('p', { className: 'muted', textContent: '아직 기록이 없습니다. 입력 화면에서 첫 기록을 남겨보세요.' }));
    return;
  }
  const nodes = [];
  let day = '';
  for (const r of sorted) {
    if (r.at.slice(0, 10) !== day) {
      day = r.at.slice(0, 10);
      const [y, m, d] = day.split('-').map(Number);
      const text = new Date(y, m - 1, d).toLocaleDateString('ko-KR', { year: 'numeric', month: 'long', day: 'numeric', weekday: 'short' });
      nodes.push(el('h2', { textContent: text }));
    }
    const edit = el('button', { type: 'button', className: 'record' }, el('time', { textContent: r.at.slice(11) }));
    for (const text of [summary(r), r.symptoms.join(', '), r.memo]) if (text) edit.append(el('span', { textContent: text }));
    edit.addEventListener('click', () => { fillForm(r); show('entry'); });
    const del = el('button', { type: 'button', className: 'delete', textContent: '삭제', ariaLabel: `${r.at.replace('T', ' ')} 기록 삭제` });
    del.addEventListener('click', () => { deleteId = r.id; $('confirm').showModal(); });
    nodes.push(el('div', { className: 'card' }, edit, del));
  }
  $('list').replaceChildren(...nodes);
}

async function confirmDelete() {
  $('confirm').close();
  try {
    await db.deleteRecord(deleteId);
  } catch (e) { toast(`삭제하지 못했습니다. (${e?.message ?? e})`); return; }
  records = records.filter((r) => r.id !== deleteId);
  if (editing?.id === deleteId) fillForm(null);
  renderList();
  toast('삭제했습니다.');
}

// ---- 분석 ----
const whole = (v) => String(Math.round(v));
const tenth = (v) => String(Math.round(v * 10) / 10);

function panel(title, ...children) {
  return el('section', { className: 'panel' }, el('h2', { textContent: title }), ...children);
}

function table(head, rows) {
  const line = (cells, tag) => el('tr', {}, ...cells.map((c) => el(tag, { textContent: c })));
  return el('table', {}, el('thead', {}, line(head, 'th')), el('tbody', {}, ...rows.map((r) => line(r, 'td'))));
}

function comparison(title, unit, groups) {
  return panel(title, table(['구분', '평균 혈압', unit], groups.map((g) => [
    g.label, g.count >= MIN_COUNT ? `${whole(g.sys)}/${whole(g.dia)}` : '기록 부족', String(g.count),
  ])));
}

function renderStats() {
  document.querySelectorAll('#range button').forEach((b) => b.setAttribute('aria-pressed', Number(b.dataset.days) === days));
  const today = nowLocal().slice(0, 10);
  const slice = inRange(records, days, today);
  if (!slice.length) {
    $('stats').replaceChildren(el('p', { className: 'muted', textContent: '이 기간에는 기록이 없습니다.' }));
    return;
  }
  const rows = daily(slice, days, today);
  const column = (key) => rows.map((d) => d[key]).filter((v) => v !== null);
  const [sys, dia, mood, sleep] = ['sys', 'dia', 'mood', 'sleep'].map(column);
  const nodes = [];

  const tile = (name, value) => el('div', {}, el('span', { textContent: name }), el('b', { textContent: value }));
  nodes.push(el('div', { className: 'tiles' },
    tile('평균 혈압', sys.length ? `${whole(mean(sys))}/${whole(mean(dia))}` : '-'),
    tile('평균 기분', mood.length ? tenth(mean(mood)) : '-'),
    tile('평균 수면', sleep.length ? `${tenth(mean(sleep))}시간` : '-')));
  nodes.push(el('p', { className: 'muted', textContent: '평균은 하루 평균을 먼저 낸 뒤 계산합니다.' }));

  if (sys.length) {
    const min = Math.floor((Math.min(75, ...dia) - 5) / 10) * 10;
    const max = Math.ceil((Math.max(140, ...sys) + 5) / 10) * 10;
    const gap = max - min > 120 ? 40 : 20;
    const ticks = [];
    for (let t = Math.ceil(min / gap) * gap; t <= max; t += gap) ticks.push(t);
    nodes.push(panel('혈압 추이 (mmHg)', ...chart({
      rows, min, max, ticks, refs: [135, 85], label: '혈압 추이',
      series: [{ key: 'sys', name: '수축기', className: 's1', format: whole }, { key: 'dia', name: '이완기', className: 's2', format: whole }],
    }), el('p', { className: 'muted', textContent: '점선은 가정혈압의 고혈압 기준 135/85입니다(질병관리청). 참고용이며 진단이 아닙니다.' })));
  }
  if (mood.length) {
    nodes.push(panel('기분 추이 (1~5)', ...chart({
      rows, min: 0.7, max: 5.3, ticks: [1, 2, 3, 4, 5], label: '기분 추이',
      series: [{ key: 'mood', name: '기분', className: 's1', format: tenth }],
    })));
  }
  if (sleep.length) {
    const max = Math.max(10, ...sleep);
    nodes.push(panel('수면 추이 (시간)', ...chart({
      rows, min: 0, max, ticks: max > 12 ? [0, 8, 16, 24].filter((t) => t <= max) : [0, 4, 8], bars: true, label: '수면 추이',
      series: [{ key: 'sleep', name: '시간', className: 's1', format: tenth }],
    })));
  }
  if (sys.length) {
    nodes.push(comparison('아침과 저녁 혈압', '기록 수', byTimeOfDay(slice)),
      comparison('수면 시간별 혈압', '일수', bySleep(rows)),
      comparison('기분별 혈압', '일수', byMood(rows)),
      el('p', { className: 'muted', textContent: `${MIN_COUNT}개보다 적으면 비교하지 않습니다. 함께 나타난 경향일 뿐, 수면이나 기분이 혈압을 바꿨다는 뜻은 아닙니다.` }));
  }
  const cell = (v, f) => (v === null ? '-' : f(v));
  nodes.push(el('details', {}, el('summary', { textContent: '날짜별 값을 표로 보기' }), table(['날짜', '혈압', '기분', '수면'],
    rows.filter((d) => d.sys !== null || d.mood !== null || d.sleep !== null).reverse()
      .map((d) => [d.day.slice(5).replace('-', '/'), d.sys === null ? '-' : `${whole(d.sys)}/${whole(d.dia)}`, cell(d.mood, tenth), cell(d.sleep, tenth)]))));
  $('stats').replaceChildren(...nodes);
}

// ---- 설정 ----
async function renderSettings() {
  $('symptom-list').replaceChildren(...symptoms.map((name) => {
    const remove = el('button', { type: 'button', className: 'link', textContent: '빼기', ariaLabel: `${name} 빼기` });
    remove.addEventListener('click', () => saveSymptoms(symptoms.filter((s) => s !== name)));
    return el('li', {}, el('span', { textContent: name }), remove);
  }));
  const last = await db.getSetting('lastBackup');
  $('backup-status').textContent = `기록 ${records.length}개 · ${last
    ? `마지막 백업 ${new Date(last).toLocaleDateString('ko-KR')}` : '아직 백업하지 않음'}`;
}

async function saveSymptoms(next) {
  await db.setSetting('symptoms', next);
  symptoms = next;
  renderSymptomChips(checkedValues('symptoms'));
  await renderSettings();
}

async function exportBackup() {
  const name = `mood-backup-${nowLocal().slice(0, 10)}.json`;
  const file = new File([makeBackup(records, symptoms)], name, { type: 'application/json' });
  let shared = false;
  if (matchMedia('(pointer: coarse)').matches && navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file] }); shared = true; } catch (e) {
      if (e.name === 'AbortError') return;
    }
  }
  if (!shared) {
    const url = URL.createObjectURL(file);
    const link = el('a', { href: url, download: name });
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  }
  await db.setSetting('lastBackup', Date.now());
  await renderSettings();
  toast('백업 파일을 내보냈습니다. 저장된 위치를 확인해 주세요.');
}

async function importBackup(event) {
  const [file] = event.target.files;
  event.target.value = '';
  if (!file) return;
  try {
    const backup = parseBackup(await file.text());
    const fresh = newerOnly(records, backup.records);
    await db.putRecords(fresh);
    records = await db.allRecords();
    await saveSymptoms([...new Set([...symptoms, ...backup.symptoms])]);
    toast(`기록 ${fresh.length}개를 가져왔습니다.`);
  } catch (e) {
    toast(`가져오지 못했습니다. ${e.message}`);
  }
}

// ---- 시작 ----
buildScale('mood');
buildScale('body');
$('entry').addEventListener('submit', save);
$('bp-add').addEventListener('click', () => addBpRow());
$('cancel-edit').addEventListener('click', () => { fillForm(null); show('list'); });
$('range').addEventListener('click', (event) => {
  if (event.target.dataset.days) { days = Number(event.target.dataset.days); renderStats(); }
});
$('confirm-no').addEventListener('click', () => $('confirm').close());
$('confirm-yes').addEventListener('click', confirmDelete);
$('export').addEventListener('click', exportBackup);
$('import').addEventListener('click', () => $('import-file').click());
$('import-file').addEventListener('change', importBackup);
$('symptom-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  const name = $('symptom-new').value.trim();
  if (name && !symptoms.includes(name)) await saveSymptoms([...symptoms, name]);
  $('symptom-new').value = '';
});
document.querySelectorAll('nav button').forEach((b) => b.addEventListener('click', () => {
  // 입력 중이던 내용은 두고, 비어 있으면 시각만 지금으로 맞춘다.
  if (b.dataset.view === 'entry' && !editing && validate(readForm()) === '한 가지 이상 입력해 주세요.') fillForm(null);
  show(b.dataset.view);
}));

try {
  records = await db.allRecords();
  symptoms = (await db.getSetting('symptoms')) ?? DEFAULT_SYMPTOMS;
} catch (e) {
  toast(`저장소를 열지 못했습니다. (${e?.message ?? e})`);
}
fillForm(null);
show('entry');
navigator.serviceWorker?.register('sw.js').catch(() => {});
