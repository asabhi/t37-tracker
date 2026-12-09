/* T37 tracker front-end. Data: /api/sightings (editable JSON), /api/news (live headlines). */
const TZ = 'Asia/Kolkata';
const DAY_COLORS = ['#e8a317', '#f08a1c', '#e2621a', '#d6452d', '#a8261c'];
const $ = (id) => document.getElementById(id);
const fmt = (d) => new Intl.DateTimeFormat('en-IN', { timeZone: TZ, day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', hour12: true }).format(d);
const ymd = (d) => new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(d); // YYYY-MM-DD in IST

let map, data, pts = [], layers = [], markers = [], playTimer = null;

function ago(ms) {
  const m = Math.max(0, Math.round(ms / 60000));
  if (m < 60) return m + ' min ago';
  const h = Math.floor(m / 60);
  if (h < 48) return h + ' h ' + (m % 60) + ' min ago';
  return Math.floor(h / 24) + ' days ago';
}
const dayNo = (t) => Math.floor((new Date(ymd(t)) - new Date(ymd(new Date(data.escapedAt)))) / 864e5) + 1;
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

function initMap() {
  map = L.map('map', { scrollWheelZoom: false }).setView(data.mapCenter, 15);
  L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom: 19, attribution: '&copy; OpenStreetMap contributors'
  }).addTo(map);
  map.on('focus', () => map.scrollWheelZoom.enable());
  map.on('blur', () => map.scrollWheelZoom.disable());
}

function pinIcon(p, i, ghost) {
  return L.divIcon({
    className: '', iconSize: [30, 30], iconAnchor: [15, 15],
    html: `<div class="pin ${p.precision === 'inferred' ? 'inferred' : ''} ${ghost ? 'ghost' : ''}">${i + 1}</div>`
  });
}
const tigerIcon = L.divIcon({
  className: '', iconSize: [62, 62], iconAnchor: [31, 31],
  html: '<div class="tigerpin"><svg viewBox="0 0 100 100"><use href="#tiger"/></svg></div>'
});

function popup(p) {
  const src = (p.sources || []).map((s) => `<a href="${esc(s.url)}" target="_blank" rel="noopener">${esc(s.title)}</a>`).join(' &middot; ');
  return `<b>${esc(p.label)}</b><br>${fmt(new Date(p.time))}${p.timeApprox ? ' (approx.)' : ''}<br>${esc(p.place)}<br><small>${esc(p.detail || '')}</small><br><small>${src}</small>`;
}

/** Draw everything up to and including day `maxDay` (0 = none, 99 = all). */
function draw(maxDay) {
  layers.forEach((l) => map.removeLayer(l)); layers = []; markers = [];
  const shown = pts.filter((p) => p.day <= maxDay);

  // glow underlay + legs coloured by day; dashed when either end is only inferred
  for (let i = 1; i < shown.length; i++) {
    const a = shown[i - 1], b = shown[i];
    if (a.lat === b.lat && a.lng === b.lng) continue;
    const ll = [[a.lat, a.lng], [b.lat, b.lng]];
    const col = DAY_COLORS[Math.min(b.day - 1, DAY_COLORS.length - 1)];
    layers.push(L.polyline(ll, { color: col, weight: 14, opacity: .22, lineCap: 'round' }).addTo(map));
    const dashed = a.precision === 'inferred' || b.precision === 'inferred';
    layers.push(L.polyline(ll, { color: col, weight: 5, opacity: .95, dashArray: dashed ? '10 9' : null }).addTo(map));
    layers.push(L.polyline(ll, { color: '#fff', weight: 3, opacity: .9, className: 'route-flow' }).addTo(map));
  }
  shown.forEach((p, idx) => {
    const isLast = idx === shown.length - 1;
    const m = L.marker([p.lat, p.lng], { icon: isLast ? tigerIcon : pinIcon(p, p.idx), zIndexOffset: isLast ? 1000 : 0 })
      .bindPopup(popup(p)).addTo(map);
    m._pt = p; markers.push(m); layers.push(m);
    if (!isLast) { /* keep numbers visible under overlapping legs */ }
  });
  if (data.status === 'captured' && data.capture && maxDay >= 99) {
    const c = data.capture;
    layers.push(L.marker([c.lat, c.lng], { icon: L.divIcon({ className: '', iconSize: [34, 34], iconAnchor: [17, 17], html: '<div class="pin" style="background:#3f8f5a">&#10003;</div>' }) })
      .bindPopup(`<b>CAPTURED</b><br>${fmt(new Date(c.time))}<br>${esc(c.place || '')}`).addTo(map));
  }
  document.querySelectorAll('#timeline li').forEach((li, i) => li.classList.toggle('dim', pts[i].day > maxDay));
  if (shown.length > 1) map.fitBounds(L.latLngBounds(shown.map((p) => [p.lat, p.lng])).pad(0.45), { maxZoom: 16, animate: true });
}

function renderStatic() {
  const last = pts[pts.length - 1];
  const captured = data.status === 'captured';
  const badge = $('badge');
  badge.textContent = captured ? 'CAPTURED' : 'STILL AT LARGE';
  badge.className = 'badge ' + (captured ? 'captured' : 'at_large');

  const end = captured && data.capture ? new Date(data.capture.time) : new Date();
  const days = dayNo(end);
  $('daycount').textContent = captured ? `Recaptured on day ${days}` : `Day ${days} of the search`;

  $('lastCard').innerHTML = `
    <div class="k">${captured ? 'Captured' : 'Last confirmed sighting'}</div>
    <div class="big">${esc((captured && data.capture ? data.capture : last).place)}</div>
    <div>${fmt(new Date((captured && data.capture ? data.capture : last).time))} IST &middot; <span class="ago" data-t="${(captured && data.capture ? data.capture : last).time}"></span></div>
    <div class="muted" style="margin-top:4px;font-size:13px">${esc(last.detail || '')}</div>`;

  $('timeline').innerHTML = pts.map((p, i) => `
    <li data-n="${i + 1}" class="${i === pts.length - 1 ? 'latest' : ''}" data-i="${i}">
      <div class="t">Day ${p.day} &middot; ${fmt(new Date(p.time))}${p.timeApprox ? ' (approx.)' : ''}${p.precision === 'inferred' ? '<span class="tag">location inferred</span>' : ''}</div>
      <div class="lb">${esc(p.label)}</div>
      <div class="pl">${esc(p.place)}</div>
      <div class="src">${(p.sources || []).map((s) => `<a href="${esc(s.url)}" target="_blank" rel="noopener">${esc(s.title)}</a>`).join('')}</div>
    </li>`).join('');
  $('timeline').querySelectorAll('li').forEach((li) => li.addEventListener('click', (e) => {
    if (e.target.tagName === 'A') return;
    const p = pts[+li.dataset.i];
    map.flyTo([p.lat, p.lng], 17, { duration: .8 });
    const m = markers.find((x) => x._pt === p); if (m) m.openPopup();
  }));

  const maxDay = Math.max(...pts.map((p) => p.day));
  const s = $('daySlider'); s.max = maxDay; s.value = maxDay;
  tickAgo();
}

function tickAgo() {
  document.querySelectorAll('.ago').forEach((el) => { el.textContent = ago(Date.now() - new Date(el.dataset.t)); });
}

function setSlider(v) {
  const max = +$('daySlider').max;
  $('dayLabel').textContent = v >= max ? 'All days' : 'Up to day ' + v;
  draw(v >= max ? 99 : v);
}

function play() {
  if (playTimer) { clearInterval(playTimer); playTimer = null; $('play').innerHTML = '&#9654; Replay route'; return; }
  const max = +$('daySlider').max; let step = 0; $('play').innerHTML = '&#9632; Stop';
  const run = () => {
    step++;
    $('daySlider').value = step; setSlider(step);
    if (step >= max) { clearInterval(playTimer); playTimer = null; $('play').innerHTML = '&#9654; Replay route'; }
  };
  $('daySlider').value = 1; setSlider(1); step = 1;
  playTimer = setInterval(run, 1800);
}

async function loadNews() {
  try {
    const r = await (await fetch('/api/news')).json();
    const items = r.items || [];
    $('newsAge').textContent = r.updated ? '(refreshed ' + fmt(new Date(r.updated)) + ')' : '';
    $('news').innerHTML = items.length
      ? items.slice(0, 10).map((n) => `<li><a href="${esc(n.link)}" target="_blank" rel="noopener">${esc(n.title)}</a><span class="m">${esc(n.source || '')} &middot; ${n.published ? fmt(new Date(n.published)) : ''}</span></li>`).join('')
      : `<li class="muted">No headlines available${r.error ? ' (' + esc(r.error) + ')' : ''}.</li>`;

    // soft hint only: a headline that sounds like a capture newer than the last logged sighting
    const lastT = new Date(pts[pts.length - 1].time);
    const hit = items.find((n) => new Date(n.published) > lastT &&
      /(captur|tranquili|recaptur|darted|caught)/i.test(n.title) &&
      !/(evad|yet to|not (been )?captur|uncaptur|elusive|escape)/i.test(n.title));
    const b = $('banner');
    if (hit && data.status !== 'captured') {
      b.hidden = false;
      b.innerHTML = `A newer headline mentions a capture: <a href="${esc(hit.link)}" target="_blank" rel="noopener">${esc(hit.title)}</a>. Verify, then set <code>"status": "captured"</code> in data/sightings.json to finish the trail.`;
    } else b.hidden = true;
  } catch (e) { $('news').innerHTML = '<li class="muted">Could not load headlines.</li>'; }
}

async function loadSightings() {
  const fresh = await (await fetch('/api/sightings')).json();
  const changed = !data || JSON.stringify(fresh) !== JSON.stringify(data);
  data = fresh;
  pts = data.sightings.slice().sort((a, b) => new Date(a.time) - new Date(b.time))
    .map((p, i) => ({ ...p, idx: i, day: Math.max(1, dayNo(new Date(p.time))) }));
  // the pre-escape "last fed" point belongs to day 1
  return changed;
}

(async function main() {
  await loadSightings();
  initMap(); renderStatic(); setSlider(+$('daySlider').max);
  $('daySlider').addEventListener('input', (e) => { if (playTimer) play(); setSlider(+e.target.value); });
  $('play').addEventListener('click', play);
  loadNews();
  setInterval(tickAgo, 30000);
  setInterval(loadNews, 5 * 60 * 1000);
  setInterval(async () => { if (!playTimer && await loadSightings()) { renderStatic(); setSlider(+$('daySlider').max); } }, 60 * 1000);
})();
