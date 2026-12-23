// 작은 SVG 그래프. 손가락이나 방향키로 날짜를 짚으면 그날 값을 보여준다.
const NS = 'http://www.w3.org/2000/svg';
const W = 343, H = 190, R = 34, T = 10, B = 24;

function svg(tag, attrs, text) {
  const node = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
  if (text !== undefined) node.textContent = text;
  return node;
}

const short = (day) => `${Number(day.slice(5, 7))}/${Number(day.slice(8))}`;

// series: [{ key, name, className, format }], refs: 참고선 값
export function chart({ rows, series, min, max, ticks, refs = [], bars = false, label, tickText = String, left: L = 30 }) {
  const step = (W - L - R) / rows.length;
  const x = (i) => L + step * (i + 0.5);
  const y = (v) => T + (H - T - B) * (1 - (v - min) / (max - min));
  const root = svg('svg', { viewBox: `0 0 ${W} ${H}`, class: 'chart', tabindex: 0, role: 'group', 'aria-label': `${label}. 좌우 방향키로 날짜별 값을 볼 수 있습니다.` });

  for (const t of ticks) {
    root.append(svg('line', { x1: L, x2: W - R, y1: y(t), y2: y(t), class: 'grid' }),
      svg('text', { x: L - 6, y: y(t) + 4, 'text-anchor': 'end' }, tickText(t)));
  }
  for (const v of refs) {
    root.append(svg('line', { x1: L, x2: W - R, y1: y(v), y2: y(v), class: 'ref' }),
      svg('text', { x: W - R + 6, y: y(v) + 4 }, v));
  }
  const marks = [0, Math.floor((rows.length - 1) / 2), rows.length - 1];
  for (const i of marks) root.append(svg('text', { x: x(i), y: H - 6, 'text-anchor': 'middle' }, short(rows[i].day)));

  const cross = svg('line', { y1: T, y2: H - B, class: 'cross', visibility: 'hidden' });
  root.append(cross);
  for (const s of series) {
    const points = rows.map((r, i) => [i, r[s.key]]).filter(([, v]) => v !== null);
    if (bars) {
      const w = Math.min(24, Math.max(1.5, step - 2));
      for (const [i, v] of points) {
        const h = y(min) - y(v), r = Math.min(4, w / 2, h);
        root.append(svg('path', { class: `bar ${s.className}`, d: `M${x(i) - w / 2},${y(min)}v${-(h - r)}q0,${-r} ${r},${-r}h${w - 2 * r}q${r},0 ${r},${r}v${h - r}z` }));
      }
    } else {
      root.append(svg('polyline', { class: `line ${s.className}`, points: points.map(([i, v]) => `${x(i)},${y(v)}`).join(' ') }));
      for (const [i, v] of points) root.append(svg('circle', { class: `dot ${s.className}`, cx: x(i), cy: y(v), r: rows.length > 31 ? 2.5 : 4 }));
    }
  }

  const readout = document.createElement('p');
  readout.className = 'readout';
  readout.setAttribute('aria-live', 'polite');
  const filled = rows.map((r, i) => i).filter((i) => series.some((s) => rows[i][s.key] !== null));
  let at = filled.length - 1;
  function select(n) {
    at = Math.max(0, Math.min(filled.length - 1, n));
    const i = filled[at];
    cross.setAttribute('x1', x(i));
    cross.setAttribute('x2', x(i));
    cross.setAttribute('visibility', 'visible');
    readout.replaceChildren(`${short(rows[i].day)}  `);
    for (const s of series) {
      if (rows[i][s.key] === null) continue;
      const key = document.createElement('i');
      key.className = s.className;
      const value = document.createElement('b');
      value.textContent = s.format(rows[i][s.key]);
      readout.append(key, value, ` ${s.name}  `);
    }
  }
  const point = (e) => {
    const box = root.getBoundingClientRect();
    const px = ((e.clientX - box.left) / box.width) * W;
    let best = 0;
    filled.forEach((i, n) => { if (Math.abs(x(i) - px) < Math.abs(x(filled[best]) - px)) best = n; });
    select(best);
  };
  root.addEventListener('pointerdown', point);
  root.addEventListener('pointermove', point);
  root.addEventListener('keydown', (e) => {
    const move = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
    if (move) { e.preventDefault(); select(at + move); }
  });
  select(at);
  return [readout, root];
}
