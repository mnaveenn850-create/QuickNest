/* =====================================================================
   Tiny dependency-free chart helpers (SVG / CSS). Each returns an HTML
   string. Charts are only drawn when there is data to draw.
   ===================================================================== */

const CHART_COLORS = ['#1D6F55', '#D9822B', '#2A62A8', '#BC3A2E', '#7A5AA6', '#2F9E8F', '#B89B2B', '#5B665F'];

/** Horizontal bars: [{ name, value, color? }] */
function barRows(data, { fmt = (v) => v, max = null } = {}) {
  if (!data.length) return '<p class="muted small">No data yet.</p>';
  const top = max || Math.max(...data.map((d) => d.value), 1);
  return `<div class="bars">${data.map((d, i) => `
    <div class="bar-row"><span class="name" title="${escapeHtml(d.name)}">${escapeHtml(d.name)}</span>
      <span class="track"><span class="fill" style="width:${Math.max(2, (d.value / top) * 100)}%;background:${d.color || CHART_COLORS[i % CHART_COLORS.length]}"></span></span>
      <span class="val">${fmt(d.value)}</span></div>`).join('')}</div>`;
}

/** Grouped monthly bars for created vs resolved: [{ month:'2026-03', created, resolved }] */
function trendChart(months) {
  if (!months.some((m) => m.created || m.resolved)) return '<p class="muted small">No complaints in the last 12 months.</p>';
  const W = 640; const H = 220; const pad = { l: 30, r: 8, t: 10, b: 28 };
  const iw = W - pad.l - pad.r; const ih = H - pad.t - pad.b;
  const peak = Math.max(...months.map((m) => Math.max(m.created, m.resolved)), 1);
  const nice = Math.max(4, Math.ceil(peak / 4) * 4); // 4 equal steps → whole-number ticks
  const step = iw / months.length;
  const bw = Math.min(14, step / 2.6);
  const y = (v) => pad.t + ih - (v / nice) * ih;
  const label = (m) => new Date(`${m}-01T00:00:00`).toLocaleDateString(undefined, { month: 'short' });
  const grid = [0, 0.25, 0.5, 0.75, 1].map((f) => {
    const v = nice * f;
    return `<line x1="${pad.l}" x2="${W - pad.r}" y1="${y(v)}" y2="${y(v)}" stroke="#E7E3D9" stroke-width="1"/><text x="${pad.l - 6}" y="${y(v) + 4}" text-anchor="end" font-size="10" fill="#8A958E">${v}</text>`;
  }).join('');
  const bars = months.map((m, i) => {
    const cx = pad.l + step * i + step / 2;
    return `<g><title>${label(m.month)}: ${m.created} raised, ${m.resolved} resolved</title>
      <rect x="${cx - bw - 1}" y="${y(m.created)}" width="${bw}" height="${pad.t + ih - y(m.created)}" rx="3" fill="#1D6F55"/>
      <rect x="${cx + 1}" y="${y(m.resolved)}" width="${bw}" height="${pad.t + ih - y(m.resolved)}" rx="3" fill="#D9822B"/>
      <text x="${cx}" y="${H - 8}" text-anchor="middle" font-size="10" fill="#56635B">${label(m.month)}</text></g>`;
  }).join('');
  return `<svg class="trend" viewBox="0 0 ${W} ${H}" role="img" aria-label="Complaints raised and resolved per month">${grid}${bars}</svg>
    <div class="legend"><span><i style="background:#1D6F55"></i>Raised</span><span><i style="background:#D9822B"></i>Resolved</span></div>`;
}

/** Donut + legend: [{ name, value, color? }] */
function donut(data) {
  const total = data.reduce((s, d) => s + d.value, 0);
  if (!total) return '<p class="muted small">No data yet.</p>';
  const r = 52; const c = 2 * Math.PI * r;
  let offset = 0;
  const arcs = data.filter((d) => d.value > 0).map((d, i) => {
    const len = (d.value / total) * c;
    const col = d.color || CHART_COLORS[i % CHART_COLORS.length];
    const seg = `<circle r="${r}" cx="70" cy="70" fill="none" stroke="${col}" stroke-width="20" stroke-dasharray="${len} ${c - len}" stroke-dashoffset="${-offset}" transform="rotate(-90 70 70)"><title>${escapeHtml(d.name)}: ${d.value}</title></circle>`;
    offset += len;
    return seg;
  }).join('');
  return `<div class="donut-wrap"><svg viewBox="0 0 140 140" role="img" aria-label="Breakdown">${arcs}<text x="70" y="68" text-anchor="middle" font-size="22" font-weight="800" fill="#1E2823">${total}</text><text x="70" y="85" text-anchor="middle" font-size="9" fill="#56635B">TOTAL</text></svg>
    <div class="donut-legend">${data.map((d, i) => `<div><i style="background:${d.color || CHART_COLORS[i % CHART_COLORS.length]}"></i>${escapeHtml(d.name)}<b>${d.value}</b></div>`).join('')}</div></div>`;
}

/** 5400 minutes -> "3d 18h"; 95 -> "1h 35m". */
function fmtMinutes(min) {
  if (min === null || min === undefined) return '—';
  if (min < 60) return `${min}m`;
  const h = Math.floor(min / 60);
  if (h < 24) return `${h}h ${String(min % 60).padStart(2, '0')}m`;
  return `${Math.floor(h / 24)}d ${h % 24}h`;
}
