// Facebook congratulation post: class + full-body photo (shared via Supabase athlete_info), form UI, canvas renderer.
(function () {
  // software (CPU) canvas for the poster renders: Android Chrome's GPU canvas draws large stroked + gradient-filled text wrong (halo runs past the edge, fill cut off)
  const SW = { willReadFrequently: true };
  const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const nrm = s => String(s).replace(/[\s.​]/g, '');
  const CL = () => (typeof DATA !== 'undefined' && DATA.cloud && DATA.cloud.url) ? DATA.cloud : null;
  const hdr = c => ({ apikey: c.key, Authorization: 'Bearer ' + c.key, 'Content-Type': 'application/json' });
  const DEFo = () => (typeof DATA !== 'undefined' && DATA.info) || {};
  const CLS = {};          // name -> class from cloud ('' = cleared)
  const POST = {};         // name -> dataURL (cloud or local)
  const POSTT = {};        // name -> cloud updated_at of POST
  let cloud = null;        // null unknown, true table ok, false missing/offline
  const OPTS = {};         // name -> {layout:'full'|'center', only:'all'|'medal'}
  let optsCloud = false;

  // ---------- local fallback ----------
  const LS = 'sri-info';
  const lsGet = () => { try { return JSON.parse(localStorage.getItem(LS) || '{}') } catch (e) { return {} } };
  const lsSet = o => { try { localStorage.setItem(LS, JSON.stringify(o)) } catch (e) { } };
  let idb = null;
  function openDB() {
    return new Promise(res => {
      try { const r = indexedDB.open('sri-post', 1); r.onupgradeneeded = () => r.result.createObjectStore('p'); r.onsuccess = () => res(r.result); r.onerror = () => res(null) } catch (e) { res(null) }
    });
  }
  async function idbGet(k) { idb = idb || await openDB(); if (!idb) return null; return new Promise(res => { try { const q = idb.transaction('p').objectStore('p').get(k); q.onsuccess = () => res(q.result || null); q.onerror = () => res(null) } catch (e) { res(null) } }) }
  async function idbPut(k, v) { idb = idb || await openDB(); if (!idb) return; try { const s = idb.transaction('p', 'readwrite').objectStore('p'); v ? s.put(v, k) : s.delete(k) } catch (e) { } }

  async function sync() {
    const c = CL(); if (!c) { cloud = false; return }
    try {
      let r = await fetch(c.url + '/rest/v1/athlete_info?select=athlete,cls,opts,updated_at', { headers: hdr(c), cache: 'no-store' });
      optsCloud = r.ok;
      if (!r.ok) r = await fetch(c.url + '/rest/v1/athlete_info?select=athlete,cls,updated_at', { headers: hdr(c), cache: 'no-store' });
      if (!r.ok) throw 0;
      (await r.json()).forEach(x => { if (x.cls !== null) CLS[x.athlete] = x.cls; if (x.opts) OPTS[x.athlete] = x.opts; if (POSTT[x.athlete] && POSTT[x.athlete] !== x.updated_at) delete POST[x.athlete] });
      cloud = true;
    } catch (e) { cloud = false }
  }
  // push anything saved only on this device (while the cloud was unreachable) up to the shared store
  let pushing = false;
  async function pushLocal() {
    if (!cloud || pushing) return; pushing = true;
    try {
      const l = lsGet(); let ch = false;
      for (const n of Object.keys(l)) {
        const e = l[n];
        if ('cls' in e) { try { await rpc('set_class', { p_athlete: n, p_cls: e.cls }); CLS[n] = e.cls; delete e.cls; ch = true } catch (er) { } }
        if (e.opts && optsCloud) { try { await rpc('set_post_opts', { p_athlete: n, p_opts: e.opts }); OPTS[n] = e.opts; delete e.opts; ch = true } catch (er) { } }
        if (!Object.keys(e).length) delete l[n];
      }
      if (ch) lsSet(l);
      idb = idb || await openDB();
      if (idb) {
        const keys = await new Promise(res => { try { const q = idb.transaction('p').objectStore('p').getAllKeys(); q.onsuccess = () => res(q.result || []); q.onerror = () => res([]) } catch (er) { res([]) } });
        for (const n of keys) { const v = await idbGet(n); if (!v) continue; try { await rpc('set_post_photo', { p_athlete: n, p_img: v }); await idbPut(n, null); POST[n] = v } catch (er) { } }
      }
    } finally { pushing = false }
  }
  // DATA is declared by the page's inline script, which runs after this file: sync once the DOM is ready
  const ready = new Promise(res => { const go = () => sync().then(() => { pushLocal(); res() }, res); document.readyState === 'loading' ? document.addEventListener('DOMContentLoaded', go) : setTimeout(go, 0) });
  setInterval(() => sync(), 120000);

  function clsOf(n) { if (n in CLS) return CLS[n]; const l = lsGet()[n]; if (l && 'cls' in l) return l.cls; return (DEFo()[n] || {}).cls || '' }
  const dispName = n => (DEFo()[n] || {}).nm || n;
  async function postOf(n) {
    if (POST[n] !== undefined) return POST[n];
    await ready;
    const c = CL();
    if (cloud && c) {
      try { const r = await fetch(c.url + '/rest/v1/athlete_info?select=post_img,updated_at&athlete=eq.' + encodeURIComponent(n), { headers: hdr(c), cache: 'no-store' });
        const j = r.ok ? await r.json() : []; if (j[0] && j[0].post_img) { POST[n] = j[0].post_img; POSTT[n] = j[0].updated_at; return POST[n] } } catch (e) { }
    }
    POST[n] = await idbGet(n); return POST[n];
  }
  async function rpc(fn, body) { const c = CL(); const r = await fetch(c.url + '/rest/v1/rpc/' + fn, { method: 'POST', headers: hdr(c), body: JSON.stringify(body) }); if (!r.ok) throw new Error(r.status) }
  async function saveCls(n, v) {
    v = v.trim(); if (v === clsOf(n)) return true;
    if (cloud) { try { await rpc('set_class', { p_athlete: n, p_cls: v }); CLS[n] = v; return true } catch (e) { } }
    const o = lsGet(); o[n] = Object.assign(o[n] || {}, { cls: v }); lsSet(o); return false;
  }
  async function savePost(n, url) {
    POST[n] = url || null; delete POSTT[n];
    if (cloud) { try { await rpc('set_post_photo', { p_athlete: n, p_img: url || null }); return true } catch (e) { } }
    await idbPut(n, url || null); return false;
  }

  function optsOf(n) { return Object.assign({}, (lsGet()[n] || {}).opts || {}, OPTS[n] || {}) }
  async function saveOpts(n, o) {
    OPTS[n] = o;
    if (cloud && optsCloud) { try { await rpc('set_post_opts', { p_athlete: n, p_opts: o }); return true } catch (e) { } }
    const l = lsGet(); l[n] = Object.assign(l[n] || {}, { opts: o }); lsSet(l); return false;
  }

  // ---------- data ----------
  const G = { M: 'ชาย', F: 'หญิง' }, LV = ['เหรียญทอง', 'เหรียญเงิน', 'เหรียญทองแดง'];
  const ageL = a => /ปี/.test(a) ? a : a + ' ปี';
  const evName = e => e.relay ? `${e.stroke.replace(/\s*4x25$/, '')} 4x25 เมตร` : `${e.stroke} ${e.dist} เมตร`;
  function gather(n) {
    const EV = DATA.events, R = DATA.races;
    const ind = R.filter(r => r.name === n && !EV[r.ev].relay), rel = R.filter(r => EV[r.ev].relay && r.res && (r.res.sw || []).includes(n));
    const e0 = EV[(ind.find(r => !/ขึ้นไป/.test(EV[r.ev].age)) || ind[0]).ev], g = e0.g, cat = g + '|' + e0.age;
    const st = ((DATA.stand || {})[cat] || {}).our || {}, me = st[nrm(n)] || {};
    const all = ind.concat(rel).map(r => ({ r, e: EV[r.ev] }));
    const medals = all.filter(x => x.r.res && x.r.res.lv != null).sort((a, b) => a.r.res.lv - b.r.res.lv || a.e.relay - b.e.relay || a.r.ev - b.r.ev).map(x => ({ lv: x.r.res.lv, ev: evName(x.e) }));
    const part = all.filter(x => !(x.r.res && x.r.res.lv != null)).sort((a, b) => a.r.ev - b.r.ev).map(x => ({ ev: evName(x.e) }));
    const done = ind.filter(r => r.res && r.res.pl).sort((a, b) => a.ev - b.ev).map(r => ({ pl: r.res.pl, ev: evName(EV[r.ev]), t: r.res.f }));
    return { name: n, disp: dispName(n), g, catL: /^ไม่เกิน/.test(e0.age) ? `รุ่นอายุ${e0.age} ${G[g]}` : `รุ่น ${ageL(e0.age)}${G[g]}`, medals, part, done, rk: me.rk, rp: me.p, cls: clsOf(n) };
  }

  // ---------- fonts ----------
  let fontsP = null; const MEDIMG = [], DISCIMG = [], BGIMG = {};
  function fonts() {
    if (fontsP) return fontsP;
    const TH = 'U+0E01-0E5B,U+200C-200D,U+25CC', LA = 'U+0000-00FF,U+2013-2014,U+2018-201E,U+2026';
    const fs = [];
    [['500', 'normal'], ['700', 'normal'], ['800', 'italic']].forEach(([w, s]) => {
      [['thai', TH], ['latin', LA]].forEach(([sub, ur]) => { try { const f = new FontFace('KanitP', `url(kanit-${sub}-${w}-${s}.woff2)`, { weight: w, style: s, unicodeRange: ur }); document.fonts.add(f); fs.push(f.load()) } catch (e) { } });
    });
    ['gold', 'silver', 'bronze'].forEach((n, i) => fs.push(loadImg(`medal-${n}.png`).then(im => { MEDIMG[i] = im }, () => { })));
    ['gold', 'silver', 'bronze'].forEach((n, i) => fs.push(loadImg(`disc-${n}.png`).then(im => { DISCIMG[i] = im }, () => { })));
    ['a', 'b'].forEach(k => fs.push(loadImg(`bg-${k}.jpg`).then(im => { BGIMG[k] = im }, () => { })));
    fontsP = Promise.race([Promise.all(fs), new Promise(r => setTimeout(r, 6000))]).catch(() => { });
    return fontsP;
  }
  const loadImg = src => new Promise((res, rej) => { const im = new Image(); im.onload = () => res(im); im.onerror = rej; im.src = src });

  // ---------- photo crop (zoom / pan) per poster variant ----------
  let CROP = [1, 0, 0], SLOT = null, CIRC = null;
  // round portrait on the poster: the poster photo if there is one, otherwise the app profile photo
  async function circleImg(info) {
    if (CIRC) return CIRC;
    const prof = window.Photos && Photos.get && Photos.get(info.name);
    if (prof) { try { return await loadImg(prof) } catch (e) { } } return null;
  }
  function drawCrop(x, im, sx, sy, sw, sh, ay) {
    const [z, dx, dy] = CROP, b = Math.max(sw / im.width, sh / im.height) * z, w = im.width * b, h = im.height * b;
    x.drawImage(im, sx + (sw - w) / 2 + dx * sw, sy + (sh - h) * (ay == null ? .5 : ay) + dy * sh, w, h); SLOT = { w: sw, h: sh };
  }
  // ---------- drawing helpers ----------
  function rr(c, x, y, w, h, r) { c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r); c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath() }
  const K = (w, s, it) => `${it ? 'italic ' : ''}${w} ${s}px KanitP, 'IBM Plex Sans Thai', sans-serif`;
  function fit(x, t, w0, sz, maxW, it) { let s = sz; x.font = K(w0, s, it); while (x.measureText(t).width > maxW && s > 14) { s -= 2; x.font = K(w0, s, it) } return s }
  // one font size for a whole list (longest entry decides); shorten "เมตร" to "ม." if that alone would make it too small
  function uniformList(x, rows, fs, maxW, w) {
    const size = () => { let z = fs; for (const r of rows) { x.font = K(w || 700, z); while (x.measureText(r.v).width > maxW && z > 14) { z -= 1; x.font = K(w || 700, z) } } return z };
    let z = size(); if (z < fs * .85) { rows.forEach(r => r.v = r.v.replace(/ เมตร$/, ' ม.')); z = size() } return z;
  }
  // footer: club name (left) + coach credit with photo (right)
  const COACH = { name: 'โค้ชครูเก๋', img: 'coach.jpg' };
  async function footer(x, W, cy, c1, c2, sh, fs1, fs2) {
    const r = 48, ccx = W - 64 - r;
    x.save(); x.shadowColor = sh; x.shadowBlur = 10; x.textAlign = 'left';
    x.fillStyle = c1; fit(x, 'ชมรมว่ายน้ำโรงเรียนศรีอรุโณทัย', 800, fs1, ccx - r - 230 - 56, 1); x.fillText('ชมรมว่ายน้ำโรงเรียนศรีอรุโณทัย', 56, cy + 2);
    x.fillStyle = c2; x.font = K(500, fs2); x.fillText('SRIARUNOTHAI SWIMMING CLUB (SSC)', 58, cy + fs2 + 14);
    x.textAlign = 'right'; x.fillStyle = c2; x.font = K(500, 20); x.fillText('by', ccx - r - 18, cy - 12);
    x.fillStyle = c1; x.font = K(800, 32, 1); x.fillText(COACH.name, ccx - r - 16, cy + 24); x.restore();
    x.save(); x.shadowColor = 'rgba(0,0,0,.35)'; x.shadowBlur = 10; x.beginPath(); x.arc(ccx, cy, r + 5, 0, 7); const g = x.createLinearGradient(ccx - r, cy - r, ccx + r, cy + r); g.addColorStop(0, '#fff1a1'); g.addColorStop(1, '#c48a10'); x.fillStyle = g; x.fill(); x.restore();
    try { const im = await loadImg(COACH.img); x.save(); x.beginPath(); x.arc(ccx, cy, r, 0, 7); x.clip(); x.drawImage(im, ccx - r, cy - r, r * 2, r * 2); x.restore() } catch (e) { }
    x.textAlign = 'center';
  }
  const PM = () => ((typeof DATA !== 'undefined' && DATA.meet && DATA.meet.poster) || {});
  const TZ = () => ((typeof DATA !== 'undefined' && DATA.rules) || {}).tz || 6;
  function rnd(seed) { return () => (seed = (seed * 16807) % 2147483647) / 2147483647 }
  function disc(x, cx, cy, r, lv) { // ribbon-less medal for list rows
    const im = DISCIMG[lv]; if (!im) return medal(x, cx, cy, r, lv);
    x.save(); x.shadowColor = 'rgba(0,0,0,.25)'; x.shadowBlur = r * .3; x.shadowOffsetY = r * .08; x.drawImage(im, cx - r, cy - r, r * 2, r * 2); x.restore();
  }
  function medal(x, cx, cy, r, lv) {
    const im = MEDIMG[lv];
    if (im) { const w = r * 2.15, h = w * im.height / im.width; x.save(); x.shadowColor = 'rgba(0,0,0,.28)'; x.shadowBlur = r * .35; x.shadowOffsetY = r * .1; x.drawImage(im, cx - w / 2, cy - h * .64, w, h); x.restore(); return }
    const C = [['#fff2a8', '#f1b81c', '#b07a0a'], ['#ffffff', '#c9d2dc', '#7d8a98'], ['#ffd2ad', '#d98a4e', '#8a4a1d']][lv];
    const RB = [['#d42a2a', '#a01616'], ['#2f5fcf', '#1c3d93'], ['#2f9b48', '#1d6b30']][lv];
    // ribbon tails
    [[-1], [1]].forEach(([s]) => { x.beginPath(); x.moveTo(cx + s * r * .25, cy + r * .5); x.lineTo(cx + s * r * .85, cy + r * 1.45); x.lineTo(cx + s * r * .55, cy + r * 1.3); x.lineTo(cx + s * r * .4, cy + r * 1.6); x.lineTo(cx, cy + r * .6); x.closePath(); x.fillStyle = RB[0]; x.fill() });
    const g = x.createRadialGradient(cx - r * .35, cy - r * .4, r * .1, cx, cy, r); g.addColorStop(0, C[0]); g.addColorStop(.6, C[1]); g.addColorStop(1, C[2]);
    x.save(); x.shadowColor = 'rgba(0,0,0,.25)'; x.shadowBlur = 6; x.shadowOffsetY = 2; x.beginPath(); x.arc(cx, cy, r, 0, 7); x.fillStyle = g; x.fill(); x.restore();
    x.beginPath(); x.arc(cx, cy, r * .72, 0, 7); x.strokeStyle = 'rgba(255,255,255,.65)'; x.lineWidth = r * .1; x.stroke();
    x.beginPath(); x.arc(cx, cy, r * .72, 0, 7); x.strokeStyle = C[2] + '88'; x.lineWidth = r * .04; x.stroke();
  }
  function trophy(x, cx, cy, s) {
    const g = x.createLinearGradient(cx - s, cy - s, cx + s, cy + s); g.addColorStop(0, '#fff1a1'); g.addColorStop(.5, '#f2b51d'); g.addColorStop(1, '#a8700b');
    x.save(); x.fillStyle = g; x.strokeStyle = '#8a5a06'; x.lineWidth = s * .06;
    x.beginPath(); x.moveTo(cx - s * .7, cy - s * .8); x.lineTo(cx + s * .7, cy - s * .8); x.quadraticCurveTo(cx + s * .7, cy + s * .15, cx, cy + s * .3); x.quadraticCurveTo(cx - s * .7, cy + s * .15, cx - s * .7, cy - s * .8); x.fill(); x.stroke();
    [-1, 1].forEach(k => { x.beginPath(); x.arc(cx + k * s * .72, cy - s * .45, s * .3, k > 0 ? -Math.PI / 2 : Math.PI / 2, k > 0 ? Math.PI / 2 : Math.PI * 1.5, k < 0); x.lineWidth = s * .13; x.strokeStyle = '#d99a14'; x.stroke() });
    x.fillStyle = g; x.fillRect(cx - s * .12, cy + s * .28, s * .24, s * .3); rr(x, cx - s * .45, cy + s * .55, s * .9, s * .28, s * .06); x.fill(); x.restore();
  }
  function laurel(x, cx, cy, s, dir) {
    x.save(); x.translate(cx, cy); x.scale(dir, 1); x.fillStyle = '#d9a520'; x.strokeStyle = '#b8860b'; x.lineWidth = s * .05;
    x.beginPath(); x.arc(s * .9, 0, s, Math.PI * .72, Math.PI * 1.28); x.stroke();
    for (let i = 0; i < 6; i++) { const a = Math.PI * (.75 + i * .1), px = s * .9 + Math.cos(a) * s, py = Math.sin(a) * s;
      x.save(); x.translate(px, py); x.rotate(a + Math.PI * .35); x.beginPath(); x.ellipse(0, -s * .16, s * .07, s * .17, 0, 0, 7); x.fill(); x.restore() }
    x.restore();
  }
  function swoosh(x, pts, c1, c2, y0, y1) { const g = x.createLinearGradient(0, y0, 0, y1); g.addColorStop(0, c1); g.addColorStop(1, c2); x.fillStyle = g; x.beginPath(); x.moveTo(pts[0], pts[1]); for (let i = 2; i < pts.length; i += 6) x.bezierCurveTo(pts[i], pts[i + 1], pts[i + 2], pts[i + 3], pts[i + 4], pts[i + 5]); x.closePath(); x.fill() }
  function swimmer(x, cx, cy, s, col) { // freestyle swimmer, facing right
    x.save(); x.translate(cx, cy); x.scale(s, s); x.fillStyle = col; x.strokeStyle = col; x.lineCap = 'round'; x.lineJoin = 'round';
    x.beginPath(); x.arc(.62, -.2, .16, 0, 7); x.fill();                                   // head
    x.lineWidth = .24; x.beginPath(); x.moveTo(-.85, .02); x.quadraticCurveTo(-.2, -.12, .38, -.1); x.stroke(); // torso
    x.lineWidth = .13; x.beginPath(); x.moveTo(-.85, .02); x.lineTo(-1.3, -.16); x.stroke();  // legs
    x.lineWidth = .12; x.beginPath(); x.moveTo(.3, -.14); x.quadraticCurveTo(-.05, -.95, -.62, -.42); x.stroke(); // arm over
    x.lineWidth = .1; x.beginPath(); x.moveTo(.36, -.06); x.lineTo(1.12, .04); x.stroke();  // reaching arm
    x.lineWidth = .07; [.3, .48].forEach((yy, i) => { x.beginPath(); for (let k = 0; k <= 30; k++) { const px = -1.45 + k * .1 + i * .15, py = yy + Math.sin(k * .9 + i) * .05; k ? x.lineTo(px, py) : x.moveTo(px, py) } x.globalAlpha = i ? .6 : 1; x.stroke() });
    x.restore();
  }

  // ---------- centred layout (no full-body photo: round portrait in the middle) ----------
  async function centered(x, info, W, H, NAVY, GREEN) {
    const CX = W / 2; let g;
    const footY = 1205, BOT = footY - 22;
    // title: compact, centred
    { // "[swimmer] การแข่งขันว่ายน้ำ อบจ.กระบี่" as one centred unit, kept clear of the seals
      let k = 1; const unit = () => { x.font = K(800, 46 * k, 1); const a = x.measureText(PM().l1).width; x.font = K(800, 46 * k, 1); const b = x.measureText(PM().l2).width; return [a, b, 110 * k + a + 18 * k + b] };
      let [a, b, t] = unit(); while (t > 640 && k > .6) { k -= .03;[a, b, t] = unit() }
      const x0 = CX - t / 2, by = 196; swimmer(x, x0 + 50 * k, by - 22 * k, 42 * k, '#1565c0');
      x.textAlign = 'left'; x.fillStyle = NAVY; x.font = K(800, 46 * k, 1); x.fillText(PM().l1, x0 + 110 * k, by);
      x.font = K(800, 46 * k, 1); g = x.createLinearGradient(0, by - 40, 0, by + 6); g.addColorStop(0, '#1e6fd8'); g.addColorStop(1, '#0a2f78');
      const bx = x0 + 110 * k + a + 18 * k; x.save(); x.lineWidth = 6; x.strokeStyle = '#fff'; x.lineJoin = 'round'; x.strokeText(PM().l2, bx, by); x.restore(); x.fillStyle = g; x.fillText(PM().l2, bx, by); x.textAlign = 'center' }
    { const y = 214, w = 780, t = PM().ribbonC || (PM().l3 + ' · ' + PM().ribbon); x.save(); x.shadowColor = 'rgba(0,0,0,.2)'; x.shadowBlur = 8; x.shadowOffsetY = 3; g = x.createLinearGradient(0, y, 0, y + 48); g.addColorStop(0, '#3dbb4f'); g.addColorStop(1, '#16803a'); x.fillStyle = g;
      x.beginPath(); x.moveTo(CX - w / 2 + 16, y); x.lineTo(CX + w / 2 + 6, y); x.lineTo(CX + w / 2 - 16, y + 48); x.lineTo(CX - w / 2 - 6, y + 48); x.closePath(); x.fill(); x.restore();
      x.fillStyle = '#fff'; fit(x, t, 800, 28, w - 50, 1); x.fillText(t, CX, y + 34) }
    // date | venue, centred as one unit
    { const y = 298, t1 = PM().date, t2 = PM().venue1;
      x.font = K(700, 23, 1); const w1 = x.measureText(t1).width; x.font = K(500, 20); const w2 = x.measureText(t2).width;
      const tot = 40 + w1 + 34 + 30 + w2, x0 = CX - tot / 2; x.textAlign = 'left';
      x.strokeStyle = NAVY; x.lineWidth = 3; rr(x, x0, y - 25, 30, 28, 5); x.stroke(); x.fillStyle = NAVY; x.fillRect(x0, y - 25, 30, 8); for (let i = 0; i < 3; i++) for (let j = 0; j < 2; j++) x.fillRect(x0 + 5 + i * 8, y - 12 + j * 7, 4, 4);
      x.font = K(700, 23, 1); x.fillText(t1, x0 + 40, y);
      const sx = x0 + 40 + w1 + 17; x.strokeStyle = '#8aa0b4'; x.lineWidth = 2; x.beginPath(); x.moveTo(sx, y - 26); x.lineTo(sx, y + 6); x.stroke();
      const px = sx + 28; x.fillStyle = '#e0312b'; x.beginPath(); x.arc(px, y - 14, 10, Math.PI, 0); x.lineTo(px, y + 6); x.closePath(); x.fill(); x.fillStyle = '#fff'; x.beginPath(); x.arc(px, y - 14, 4, 0, 7); x.fill();
      x.fillStyle = NAVY; x.font = K(500, 20); x.fillText(t2, px + 18, y); x.textAlign = 'center' }

    // ---- measure the lower block ----
    const hasMed = info.medals.length > 0, head = hasMed ? 'รางวัลที่ได้' : 'รายการที่เข้าร่วมแข่งขัน';
    const rows = info.medals.map(m => ({ v: m.ev, lv: m.lv })).concat(info.part.map(d => ({ v: d.ev, p: 1 })));
    if (!rows.length) rows.push({ v: 'ร่วมแข่งขันด้วยความมุ่งมั่น' });
    const cols = rows.length <= 3 ? 1 : rows.length <= 8 ? 2 : 3, nr = Math.ceil(rows.length / cols);
    const troph = info.rk && info.rk <= TZ(), TOP = 318;
    // the portrait gets the space first (target ≈ 1.5/4 of the poster height), the list adapts
    const restNoList = 64 + 12 + 80 + 14 + 54 + (troph ? 14 + 48 : 0) + 22 + 50 + 12 + 24;
    let r = 250, rh = cols === 1 ? 54 : 46;
    const fitList = () => BOT - TOP - 16 - 2 * r - restNoList;
    while (nr * rh > fitList() && r > 150) r -= 5;
    while (nr * rh > fitList() && rh > 34) rh -= 1;
    const listH = nr * rh + 24, rest = restNoList - 24 + listH;
    const used = 2 * r + 16 + rest, y0 = TOP + Math.max(0, (BOT - TOP - used) / 2);
    // portrait
    const cy = y0 + r + 8;
    const sunburst = () => { x.save(); x.translate(CX, cy); for (let k = 0; k < 24; k++) { x.rotate(Math.PI / 12); x.beginPath(); x.moveTo(0, 0); x.lineTo(r * 2.1, -r * .14); x.lineTo(r * 2.1, r * .14); x.closePath(); x.fillStyle = 'rgba(255,255,255,.22)'; x.fill() } x.restore() };
    sunburst();
    x.save(); x.shadowColor = 'rgba(0,30,70,.3)'; x.shadowBlur = 22; x.beginPath(); x.arc(CX, cy, r + 14, 0, 7); g = x.createLinearGradient(CX - r, cy - r, CX + r, cy + r); g.addColorStop(0, '#ffe58a'); g.addColorStop(.5, '#f2b51d'); g.addColorStop(1, '#b67c0c'); x.fillStyle = g; x.fill(); x.restore();
    x.beginPath(); x.arc(CX, cy, r + 4, 0, 7); x.fillStyle = '#fff'; x.fill();
    x.save(); x.beginPath(); x.arc(CX, cy, r, 0, 7); x.clip();
    let ok = false; const cim = await circleImg(info);
    if (cim) { g = x.createLinearGradient(CX, cy - r, CX, cy + r); g.addColorStop(0, '#e9f7ff'); g.addColorStop(1, '#9fd6f5'); x.fillStyle = g; x.fillRect(CX - r, cy - r, r * 2, r * 2); drawCrop(x, cim, CX - r, cy - r, r * 2, r * 2); ok = true }
    if (!ok) { g = x.createLinearGradient(CX - r, cy - r, CX + r, cy + r); g.addColorStop(0, info.g === 'F' ? '#f6a3c8' : '#6fb2f2'); g.addColorStop(1, info.g === 'F' ? '#c2407f' : '#1f5fb8'); x.fillStyle = g; x.fillRect(CX - r, cy - r, r * 2, r * 2); swimmer(x, CX, cy + 8, r * .5, 'rgba(255,255,255,.95)') }
    x.restore();
    laurel(x, CX - r - 46, cy + 10, r * .62, 1); laurel(x, CX + r + 46, cy + 10, r * .62, -1);
    // congrats ribbon overlapping the portrait bottom
    let y = cy + r - 26;
    x.save(); x.shadowColor = 'rgba(120,70,0,.35)'; x.shadowBlur = 10; x.shadowOffsetY = 4; g = x.createLinearGradient(0, y, 0, y + 64); g.addColorStop(0, '#fff3b0'); g.addColorStop(.45, '#f6c637'); g.addColorStop(1, '#c98a0c'); x.fillStyle = g;
    x.beginPath(); x.moveTo(CX - 250, y); x.lineTo(CX + 250, y); x.lineTo(CX + 228, y + 32); x.lineTo(CX + 250, y + 64); x.lineTo(CX - 250, y + 64); x.lineTo(CX - 228, y + 32); x.closePath(); x.fill(); x.restore();
    x.fillStyle = '#7a1010'; x.font = K(800, 42, 1); x.fillText('ขอแสดงความยินดี', CX, y + 47);
    // name bar (full width, centred)
    y += 76; const nm = `${info.g === 'F' ? 'ด.ญ.' : 'ด.ช.'}${info.disp}`, NW = 760;
    x.save(); x.shadowColor = 'rgba(0,20,60,.35)'; x.shadowBlur = 12; x.shadowOffsetY = 4; g = x.createLinearGradient(0, y, 0, y + 80); g.addColorStop(0, '#1f63c6'); g.addColorStop(1, '#0a2c72'); x.fillStyle = g;
    x.beginPath(); x.moveTo(CX - NW / 2 + 24, y); x.lineTo(CX + NW / 2 + 6, y); x.lineTo(CX + NW / 2 - 24, y + 80); x.lineTo(CX - NW / 2 - 6, y + 80); x.closePath(); x.fill(); x.restore();
    x.fillStyle = GREEN; [[-1], [1]].forEach(([k]) => { const ex = CX + k * (NW / 2 + 22); x.beginPath(); x.moveTo(ex - 8 + (k > 0 ? 6 : 24) - 14, y); x.lineTo(ex + 8 + (k > 0 ? 6 : 24) - 14, y); x.lineTo(ex + 8 - (k > 0 ? 24 : 6) + 14 - 14, y + 80); x.lineTo(ex - 8 - (k > 0 ? 24 : 6) + 14 - 14, y + 80); x.closePath(); x.fill() });
    x.fillStyle = '#fff'; fit(x, nm, 800, 54, NW - 70, 1); x.fillText(nm, CX + 4, y + 57);
    // pills
    y += 94;
    const pill = (cx, w, t, bg, fg) => { x.save(); x.shadowColor = 'rgba(0,30,70,.2)'; x.shadowBlur = 8; x.shadowOffsetY = 2; rr(x, cx - w / 2, y, w, 54, 27); x.fillStyle = bg; x.fill(); x.restore(); if (bg === '#fff') { x.strokeStyle = '#9cc7ec'; x.lineWidth = 2; rr(x, cx - w / 2, y, w, 54, 27); x.stroke() } x.fillStyle = fg; fit(x, t, 700, 32, w - 30, 0); x.fillText(t, cx, y + 38) };
    g = x.createLinearGradient(0, y, 0, y + 54); g.addColorStop(0, '#36b54c'); g.addColorStop(1, '#16803a');
    if (info.cls) { pill(CX - 160, 290, `ชั้น ${info.cls}`, '#fff', NAVY); pill(CX + 160, 290, info.catL, g, '#fff') } else pill(CX, 380, info.catL, g, '#fff');
    y += 54;
    if (troph) { y += 14; const t = `ถ้วยนักกีฬายอดเยี่ยมประเภทบุคคล อันดับที่ ${info.rk}`; x.font = K(700, 26); const tw = x.measureText(t).width + 90;
      x.save(); x.shadowColor = 'rgba(120,70,0,.3)'; x.shadowBlur = 8; g = x.createLinearGradient(0, y, 0, y + 48); g.addColorStop(0, '#fff7cf'); g.addColorStop(1, '#ffe07a'); x.fillStyle = g; rr(x, CX - tw / 2, y, tw, 48, 24); x.fill(); x.restore();
      x.strokeStyle = '#d9a520'; x.lineWidth = 2; rr(x, CX - tw / 2, y, tw, 48, 24); x.stroke(); trophy(x, CX - tw / 2 + 34, y + 21, 20); x.fillStyle = '#7a4b00'; x.fillText(t, CX + 22, y + 33); y += 48 }
    // section header: thin rules + title
    y += 22; x.font = K(800, 38, 1); const hw = x.measureText(head).width;
    x.strokeStyle = GREEN; x.lineWidth = 3; x.beginPath(); x.moveTo(CX - hw / 2 - 210, y + 24); x.lineTo(CX - hw / 2 - 62, y + 24); x.moveTo(CX + hw / 2 + 30, y + 24); x.lineTo(CX + hw / 2 + 178, y + 24); x.stroke();
    trophy(x, CX - hw / 2 - 30, y + 22, 22); x.fillStyle = '#14783a'; x.fillText(head, CX + 0, y + 38);
    if (hasMed) { const cnt = [0, 0, 0]; info.medals.forEach(m => cnt[m.lv]++); }
    y += 50 + 12;
    // award grid
    const GW = cols === 1 ? 640 : 920, cw = GW / cols, gx = CX - GW / 2;
    x.save(); x.shadowColor = 'rgba(0,40,90,.16)'; x.shadowBlur = 14; rr(x, gx - 14, y, GW + 28, listH, 24); x.fillStyle = 'rgba(255,255,255,.85)'; x.fill(); x.restore();
    x.strokeStyle = 'rgba(80,150,220,.45)'; x.lineWidth = 2; rr(x, gx - 14, y, GW + 28, listH, 24); x.stroke();
    const fs = Math.min(cols === 3 ? 25 : 30, rh * .55), mr = Math.min(rh * .32, 20);
    const UF = uniformList(x, rows, fs, cw - 16 - (18 + 2 * mr + 12) - 10);
    rows.forEach((it, i) => {
      const row = Math.floor(i / cols), inRow = Math.min(cols, rows.length - row * cols), col = i % cols;
      const off = (cols - inRow) * cw / 2, cx0 = gx + off + col * cw, ry = y + 12 + row * rh;
      g = x.createLinearGradient(cx0, 0, cx0 + cw, 0); g.addColorStop(0, 'rgba(225,240,255,.95)'); g.addColorStop(1, 'rgba(255,255,255,.45)'); rr(x, cx0 + 6, ry + 4, cw - 12, rh - 8, (rh - 8) / 2); x.fillStyle = g; x.fill();
      const mx = cx0 + 18 + mr; if (it.lv != null) disc(x, mx, ry + rh / 2, mr * 1.08, it.lv); else { x.beginPath(); x.arc(mx, ry + rh / 2, mr, 0, 7); x.fillStyle = '#1f63c6'; x.fill(); swimmer(x, mx, ry + rh / 2 + mr * .1, mr * .62, '#fff') }
      x.textAlign = 'left'; const tx = mx + mr + 12; x.font = K(500, fs * .72); const maxw = cx0 + cw - 16 - tx - (it.t ? x.measureText(it.t).width + 16 : 0);
      x.fillStyle = it.lv === 0 ? '#7a5200' : it.lv === 1 ? '#2f4560' : it.lv === 2 ? '#7a3e14' : '#10233f'; x.font = K(700, UF); x.fillText(it.v, tx, ry + rh / 2 + UF * .36);
      if (it.t) { x.textAlign = 'right'; x.fillStyle = '#4f7fb8'; x.font = K(500, fs * .72); x.fillText(it.t, cx0 + cw - 22, ry + rh / 2 + fs * .3) }
      x.textAlign = 'center';
    });
  }

  // ---------- swim stickers (flat "lineal colour" icons, drawn in code) ----------
  const OUT = '#1c2436';
  function stk(x, cx, cy, s, rot, draw) { // white round badge + icon
    x.save(); x.translate(cx, cy); x.rotate(rot || 0);
    x.save(); x.shadowColor = 'rgba(6,26,61,.35)'; x.shadowBlur = s * .18; x.shadowOffsetY = s * .05; x.beginPath(); x.arc(0, 0, s * .62, 0, 7); x.fillStyle = '#fff'; x.fill(); x.restore();
    x.lineJoin = 'round'; x.lineCap = 'round'; x.strokeStyle = OUT; x.lineWidth = s * .045; draw(x, s * .5); x.restore();
  }
  const fs_ = (x, col) => { x.fillStyle = col; x.fill(); x.stroke() };
  function icGoggles(x, s) { // s = half size
    x.beginPath(); x.moveTo(-s * .92, s * .05); x.bezierCurveTo(-s * .9, -s * .95, s * .9, -s * .95, s * .92, s * .05); x.lineWidth = s * .26; x.strokeStyle = OUT; x.stroke(); x.lineWidth = s * .15; x.strokeStyle = '#5fc77a'; x.stroke(); x.lineWidth = s * .09; x.strokeStyle = OUT;
    rr(x, -s * .14, -s * .78, s * .28, s * .2, s * .06); fs_(x, '#6b9bd8');
    [-1, 1].forEach(d => { x.beginPath(); x.ellipse(d * s * .42, s * .2, s * .4, s * .3, 0, 0, 7); fs_(x, '#f6e27a'); x.beginPath(); x.ellipse(d * s * .42, s * .2, s * .26, s * .19, 0, 0, 7); fs_(x, '#6b9bd8');
      x.beginPath(); x.moveTo(d * s * .42 - s * .12, s * .16); x.lineTo(d * s * .42 - s * .02, s * .06); x.strokeStyle = 'rgba(255,255,255,.85)'; x.stroke(); x.strokeStyle = OUT });
    x.beginPath(); x.moveTo(-s * .04, s * .2); x.lineTo(s * .04, s * .2); x.stroke();
  }
  function icTrophy(x, s) {
    [-1, 1].forEach(d => { x.beginPath(); x.arc(d * s * .5, -s * .38, s * .24, d < 0 ? Math.PI * .5 : -Math.PI * .5, d < 0 ? Math.PI * 1.5 : Math.PI * .5, d > 0); x.lineWidth = s * .2; x.stroke(); x.lineWidth = s * .1; x.strokeStyle = '#f9c74f'; x.stroke(); x.strokeStyle = OUT; x.lineWidth = s * .09 });
    x.beginPath(); x.moveTo(-s * .55, -s * .72); x.lineTo(s * .55, -s * .72); x.quadraticCurveTo(s * .55, s * .1, 0, s * .18); x.quadraticCurveTo(-s * .55, s * .1, -s * .55, -s * .72); x.closePath(); fs_(x, '#f9c74f');
    x.beginPath(); x.moveTo(-s * .3, -s * .6); x.quadraticCurveTo(-s * .3, -s * .1, -s * .05, 0); x.strokeStyle = 'rgba(255,255,255,.8)'; x.stroke(); x.strokeStyle = OUT;
    rr(x, -s * .1, s * .16, s * .2, s * .3, s * .04); fs_(x, '#f4a63b'); rr(x, -s * .42, s * .46, s * .84, s * .3, s * .08); fs_(x, '#5b86b8');
    x.beginPath(); x.arc(0, -s * .36, s * .16, 0, 7); fs_(x, '#fff3c4');
  }
  function icCap(x, s) {   // swim cap seen from the side: dome, rolled rim, wave emblem (no goggles: those read as wheels)
    const dome = () => { x.beginPath(); x.moveTo(-s * .82, s * .38); x.bezierCurveTo(-s * .95, -s * .75, s * .75, -s * .95, s * .86, s * .2); x.quadraticCurveTo(s * .05, s * .62, -s * .82, s * .38); x.closePath() };
    dome(); x.fillStyle = '#4f8fe6'; x.fill();
    x.save(); dome(); x.clip(); x.fillStyle = '#3a74c7'; x.beginPath(); x.moveTo(-s, s * .25); x.quadraticCurveTo(0, s * .7, s, s * .05); x.lineTo(s, s); x.lineTo(-s, s); x.closePath(); x.fill();
    x.strokeStyle = 'rgba(255,255,255,.75)'; x.lineWidth = s * .09; x.beginPath(); x.arc(-s * .12, -s * .05, s * .52, Math.PI * 1.08, Math.PI * 1.42); x.stroke(); x.restore();
    dome(); x.strokeStyle = OUT; x.lineWidth = s * .09; x.stroke();
    x.beginPath(); x.moveTo(-s * .8, s * .36); x.quadraticCurveTo(s * .05, s * .6, s * .84, s * .2); x.lineWidth = s * .2; x.stroke(); x.lineWidth = s * .1; x.strokeStyle = '#f6e27a'; x.stroke();
    x.strokeStyle = '#fff'; x.lineWidth = s * .08; x.beginPath(); for (let k = 0; k <= 12; k++) { const px = -s * .05 + k * s * .045, py = -s * .08 + Math.sin(k * .9) * s * .06; k ? x.lineTo(px, py) : x.moveTo(px, py) } x.stroke();
    x.beginPath(); for (let k = 0; k <= 12; k++) { const px = -s * .02 + k * s * .045, py = s * .08 + Math.sin(k * .9) * s * .06; k ? x.lineTo(px, py) : x.moveTo(px, py) } x.stroke();
    x.strokeStyle = OUT; x.lineWidth = s * .09;
    [[-s * .62, -s * .62, s * .07], [-s * .78, -s * .4, s * .05]].forEach(([dx, dy, r]) => { x.beginPath(); x.arc(dx, dy, r, 0, 7); x.fillStyle = '#c9f0fb'; x.fill(); x.lineWidth = s * .05; x.stroke() });
  }
  function icSwimmer(x, s) {
    x.beginPath(); x.moveTo(-s * .62, s * .55); x.quadraticCurveTo(-s * .6, s * .02, -s * .22, s * .02); x.lineTo(s * .22, s * .02); x.quadraticCurveTo(s * .6, s * .02, s * .62, s * .55); x.closePath(); fs_(x, '#ff7fa8');
    x.beginPath(); x.arc(0, -s * .38, s * .34, 0, 7); fs_(x, '#ffd9c7');
    x.beginPath(); x.arc(0, -s * .38, s * .34, Math.PI * 1.05, Math.PI * 1.95); x.closePath(); fs_(x, '#f9c74f');
    x.beginPath(); x.moveTo(-s * .44, -s * .36); x.lineTo(s * .44, -s * .36); x.lineWidth = s * .08; x.stroke();
    [-1, 1].forEach(d => { x.beginPath(); x.arc(d * s * .15, -s * .36, s * .11, 0, 7); fs_(x, '#5b86b8') });
    x.beginPath(); x.moveTo(-s * .9, s * .42); for (let i = 0; i <= 8; i++) x.quadraticCurveTo(-s * .9 + (i + .5) * s * .225, s * (i % 2 ? .3 : .52), -s * .9 + (i + 1) * s * .225, s * .42);
    x.lineTo(s * .9, s * .9); x.lineTo(-s * .9, s * .9); x.closePath(); x.lineWidth = s * .09; fs_(x, '#c9f0fb');
  }
  function icLadder(x, s) {
    x.beginPath(); x.moveTo(-s * .85, s * .3); for (let i = 0; i <= 6; i++) x.quadraticCurveTo(-s * .85 + (i + .5) * s * .283, s * (i % 2 ? .2 : .4), -s * .85 + (i + 1) * s * .283, s * .3);
    x.lineTo(s * .85, s * .85); x.lineTo(-s * .85, s * .85); x.closePath(); fs_(x, '#7fd3f0');
    [-1, 1].forEach(d => { x.beginPath(); x.moveTo(d * s * .3 - s * .3, -s * .6); x.quadraticCurveTo(d * s * .3 - s * .3, -s * .85, d * s * .3 - s * .05, -s * .85); x.quadraticCurveTo(d * s * .3 + s * .2, -s * .85, d * s * .3 + s * .2, -s * .6); x.lineTo(d * s * .3 + s * .2, s * .45); x.lineWidth = s * .2; x.strokeStyle = OUT; x.stroke(); x.lineWidth = s * .11; x.strokeStyle = '#cfd8e3'; x.stroke() });
    x.lineWidth = s * .09; x.strokeStyle = OUT; [-.25, .05].forEach(yy => { x.beginPath(); x.moveTo(-s * .1, s * yy); x.lineTo(s * .5, s * yy); x.stroke() });
  }
  function icWatch(x, s) {
    rr(x, -s * .14, -s * .9, s * .28, s * .2, s * .05); fs_(x, '#f9c74f');
    x.beginPath(); x.arc(0, s * .1, s * .7, 0, 7); fs_(x, '#4f8fe6'); x.beginPath(); x.arc(0, s * .1, s * .52, 0, 7); fs_(x, '#fff');
    x.beginPath(); x.moveTo(0, s * .1); x.lineTo(0, -s * .26); x.moveTo(0, s * .1); x.lineTo(s * .26, s * .22); x.stroke();
  }
  function icWave(x, s) {
    x.beginPath(); x.arc(0, 0, s * .85, 0, 7); fs_(x, '#ffb347');
    x.save(); x.beginPath(); x.arc(0, 0, s * .85, 0, 7); x.clip(); x.lineWidth = s * .1; x.strokeStyle = '#fff';
    [.05, .38].forEach(yy => { x.beginPath(); for (let k = 0; k <= 20; k++) { const px = -s + k * s * .1, py = s * yy + Math.sin(k * .9) * s * .07; k ? x.lineTo(px, py) : x.moveTo(px, py) } x.stroke() }); x.restore();
    x.beginPath(); x.arc(0, 0, s * .85, 0, 7); x.stroke(); swimmer(x, s * .02, -s * .2, s * .42, '#fff');
  }

  // ---------- style C: landscape certificate (same photo store, crops per style, same event list) ----------
  const clsLong = c => { c = String(c).trim(); const m = c.match(/^(อ|ป|ม)\.?\s*(\d.*)$/); const L = { 'อ': 'ชั้นอนุบาล ', 'ป': 'ชั้นประถมศึกษาปีที่ ', 'ม': 'ชั้นมัธยมศึกษาปีที่ ' };
    return m ? L[m[1]] + m[2] : (/^ชั้น/.test(c) ? c : 'ชั้น ' + c) };
  async function renderC(info, photo, opts) {
    opts = opts || {}; await fonts(); CROP = opts.crop || [1, 0, 0]; SLOT = null; CIRC = (photo && photo.im) || null;
    if (opts.only === 'medal' && info.medals.length) info = Object.assign({}, info, { part: [] });
    const W = 1754, H = 1240, c = document.createElement('canvas'); c.width = W; c.height = H; let x = c.getContext('2d', SW);
    const NAVY = '#0a2a5e', NAVY2 = '#1450a3', GOLD = '#c8952a', GOLD2 = '#f3d27a', GOLDD = '#9c6f12', INK = '#22385a', MUT = '#5d6f86', WHITE = '#ffffff';
    const img = async s => { try { return await loadImg(s) } catch (e) { return null } };
    const cert = (typeof DATA !== 'undefined' && DATA.meet && DATA.meet.cert) || {};
    const [school, club, coach, ban, circ, spon, tasa, mph] = await Promise.all([img('seal-sri.png'), img('logo.png'), img(COACH.img), img(cert.banner || 'meet-banner.jpg'), circleImg(info), cert.sponsors ? img(cert.sponsors) : null, PM().certLogo ? img(PM().certLogo) : null, cert.medalPhoto ? img(cert.medalPhoto) : null]);
    let g;
    // paper
    g = x.createLinearGradient(0, 0, W, H); g.addColorStop(0, '#fffdf7'); g.addColorStop(1, '#eef5fb'); x.fillStyle = g; x.fillRect(0, 0, W, H);
    g = x.createRadialGradient(W * .78, H * .3, 20, W * .78, H * .3, W * .5); g.addColorStop(0, 'rgba(243,210,122,.20)'); g.addColorStop(1, 'rgba(243,210,122,0)'); x.fillStyle = g; x.fillRect(0, 0, W, H);
    // left water panel with a wave edge
    const PW = 800, curve = () => { x.bezierCurveTo(PW - 120, H * .28, PW + 60, H * .55, PW - 60, H * .78); x.bezierCurveTo(PW - 120, H * .9, PW - 70, H * .97, PW - 40, H) };
    x.save(); x.beginPath(); x.moveTo(0, 0); x.lineTo(PW, 0); curve(); x.lineTo(0, H); x.closePath(); x.clip();
    const bg = BGIMG.a; if (bg) { const sy = bg.height * .1, sw = bg.width * .62, sh = bg.height * .66, k = Math.max(PW / sw, H / sh); x.drawImage(bg, 0, sy, sw, sh, 0, 0, sw * k, sh * k) }
    else { g = x.createLinearGradient(0, 0, 0, H); g.addColorStop(0, '#8fd8f5'); g.addColorStop(1, '#1d79c4'); x.fillStyle = g; x.fillRect(0, 0, PW + 80, H) }
    g = x.createLinearGradient(0, 0, 0, H); g.addColorStop(0, 'rgba(10,42,94,0)'); g.addColorStop(.55, 'rgba(10,42,94,.05)'); g.addColorStop(1, 'rgba(10,42,94,.45)'); x.fillStyle = g; x.fillRect(0, 0, PW + 80, H);
    x.restore();
    x.save(); x.beginPath(); x.moveTo(PW, -20); x.lineTo(PW, 0); curve(); x.lineWidth = 22; x.strokeStyle = WHITE; x.shadowColor = 'rgba(10,42,94,.18)'; x.shadowBlur = 24; x.stroke(); x.restore();
    x.save(); x.translate(13, 0); x.beginPath(); x.moveTo(PW, -20); x.lineTo(PW, 0); curve(); x.lineWidth = 4; g = x.createLinearGradient(0, 0, 0, H); g.addColorStop(0, GOLD2); g.addColorStop(.5, GOLD); g.addColorStop(1, GOLD2); x.strokeStyle = g; x.stroke(); x.restore();

    // swim stickers fill the panel above and below the photo
    const TROPH = info.rk && info.rk <= TZ();   // trophy winners get a rosette where the ladder sticker sits
    [[112, 1090, 140, -.14, icGoggles], [282, 1160, 100, .12, icWatch], [452, 1128, 128, -.06, icCap], [628, 1046, 120, -.12, icLadder]].filter(t => !TROPH || t[4] !== icLadder).forEach(([cx, cy, sz, rot, f]) => stk(x, cx, cy, sz, rot, f));
    x.lineWidth = 1; x.strokeStyle = '#000';
    [[96, 420, 8], [672, 380, 7], [70, 760, 6], [250, 975, 8], [560, 950, 10], [690, 1180, 6]].forEach(([bx, by, br]) => { x.beginPath(); x.arc(bx, by, br, 0, 7); x.fillStyle = 'rgba(255,255,255,.55)'; x.fill(); x.strokeStyle = 'rgba(255,255,255,.9)'; x.lineWidth = 2; x.stroke() });
    // athlete: full-body cut-out / framed photo / round portrait (same choices as the posts)
    const AX = 380, FULL = !!(photo && photo.im) && opts.layout !== 'center';
    if (FULL && photo.alpha) { const im = photo.im, sw = 700, sh = H - 70, s = Math.min(sh / im.height, sw / im.width) * CROP[0], w = im.width * s, h = im.height * s; SLOT = { w: sw, h: sh };
      x.save(); x.shadowColor = 'rgba(10,42,94,.4)'; x.shadowBlur = 36; x.drawImage(im, AX - w / 2 + CROP[1] * sw, H - h + CROP[2] * sh, w, h); x.restore() }
    else if (FULL) { const fw = 440, fh = 560, B = 18; x.save(); x.translate(AX, 668); x.rotate(-.035);
      x.save(); x.shadowColor = 'rgba(6,26,61,.45)'; x.shadowBlur = 40; x.shadowOffsetY = 18; x.fillStyle = WHITE; rr(x, -fw / 2 - B, -fh / 2 - B, fw + B * 2, fh + B * 2 + 26, 10); x.fill(); x.restore();
      x.save(); rr(x, -fw / 2, -fh / 2, fw, fh, 4); x.clip(); drawCrop(x, photo.im, -fw / 2, -fh / 2, fw, fh, .2); x.restore();
      x.fillStyle = GOLD; x.fillRect(-fw / 2, fh / 2 + 12, fw, 4); x.restore() }
    else { const cy = 650, r = 238;
      x.save(); x.shadowColor = 'rgba(6,26,61,.45)'; x.shadowBlur = 40; x.shadowOffsetY = 14; x.beginPath(); x.arc(AX, cy, r + 22, 0, 7); g = x.createLinearGradient(AX - r, cy - r, AX + r, cy + r); g.addColorStop(0, '#fff1a1'); g.addColorStop(.5, GOLD); g.addColorStop(1, '#a87a17'); x.fillStyle = g; x.fill(); x.restore();
      x.beginPath(); x.arc(AX, cy, r + 6, 0, 7); x.fillStyle = WHITE; x.fill();
      x.save(); x.beginPath(); x.arc(AX, cy, r, 0, 7); x.clip();
      if (circ) drawCrop(x, circ, AX - r, cy - r, r * 2, r * 2, .2);
      else { g = x.createLinearGradient(0, cy - r, 0, cy + r); g.addColorStop(0, info.g === 'F' ? '#ffd1e3' : '#cfe6ff'); g.addColorStop(1, info.g === 'F' ? '#e0609a' : '#2a6fc4'); x.fillStyle = g; x.fillRect(AX - r, cy - r, r * 2, r * 2);
        if (club) x.drawImage(club, AX - 150, cy - 150, 300, 300) }
      x.restore() }

    // trophy winners: gold rosette pinned to the photo
    if (TROPH) { const rx = AX + 205, ry = FULL && !photo.alpha ? 930 : 850, R = 96;
      x.save(); x.shadowColor = 'rgba(6,26,61,.45)'; x.shadowBlur = 24; x.shadowOffsetY = 8;
      [[-1, NAVY], [1, NAVY2]].forEach(([d, col]) => { x.fillStyle = col; x.beginPath(); x.moveTo(rx + d * 20, ry + 40); x.lineTo(rx + d * 62, ry + R + 70); x.lineTo(rx + d * 40, ry + R + 52); x.lineTo(rx + d * 22, ry + R + 76); x.lineTo(rx - d * 6, ry + 50); x.closePath(); x.fill() });
      x.beginPath(); for (let i = 0; i <= 48; i++) { const a = i / 48 * Math.PI * 2, rr_ = i % 2 ? R : R * .9; x.lineTo(rx + Math.cos(a) * rr_, ry + Math.sin(a) * rr_) }
      g = x.createLinearGradient(rx - R, ry - R, rx + R, ry + R); g.addColorStop(0, '#fff1a1'); g.addColorStop(.5, '#f2b51d'); g.addColorStop(1, '#a8700b'); x.fillStyle = g; x.fill(); x.restore();
      x.beginPath(); x.arc(rx, ry, R * .72, 0, 7); g = x.createLinearGradient(0, ry - R, 0, ry + R); g.addColorStop(0, NAVY2); g.addColorStop(1, NAVY); x.fillStyle = g; x.fill(); x.strokeStyle = '#fff1a1'; x.lineWidth = 3; x.stroke();
      trophy(x, rx, ry - 14, 30); x.textAlign = 'center'; x.fillStyle = '#ffe58a'; x.font = K(800, 22, 1); x.fillText('อันดับ ' + info.rk, rx, ry + 44); x.textAlign = 'left' }

    // meet banner + congratulations ribbon, above the photo
    if (ban) { const BW = 620, BH = 190, bx = AX - BW / 2, by = 40, sw = ban.width * .98, sh = sw * BH / BW;
      x.save(); x.shadowColor = 'rgba(6,26,61,.4)'; x.shadowBlur = 24; x.shadowOffsetY = 8; x.fillStyle = WHITE; rr(x, bx - 8, by - 8, BW + 16, BH + 16, 20); x.fill(); x.restore();
      x.save(); rr(x, bx, by, BW, BH, 14); x.clip(); x.drawImage(ban, ban.width * .01, ban.height * .012, sw, sh, bx, by, BW, BH); x.restore();
      x.strokeStyle = GOLD; x.lineWidth = 2.5; rr(x, bx, by, BW, BH, 14); x.stroke() }
    { const t = 'ขอแสดงความยินดีกับ', y = ban ? 262 : 200; x.font = K(700, 38, 1); const tw = x.measureText(t).width + 130, h = 66, l = AX - tw / 2;
      x.save(); x.shadowColor = 'rgba(60,40,0,.4)'; x.shadowBlur = 16; x.shadowOffsetY = 5; g = x.createLinearGradient(0, y, 0, y + h); g.addColorStop(0, '#ffe58a'); g.addColorStop(1, '#e0a92a'); x.fillStyle = g;
      x.beginPath(); x.moveTo(l, y); x.lineTo(l + tw, y); x.lineTo(l + tw - 26, y + h / 2); x.lineTo(l + tw, y + h); x.lineTo(l, y + h); x.lineTo(l + 26, y + h / 2); x.closePath(); x.fill(); x.restore();
      x.fillStyle = '#5a3d00'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(t, AX, y + h / 2 + 2); x.textBaseline = 'alphabetic'; x.textAlign = 'left' }

    // right column: school + club lockup
    const X0 = 880, X1 = W - 84, CW = X1 - X0; x.textAlign = 'left'; x.textBaseline = 'alphabetic';
    const seal = (im, cx, cy, r, clip) => { x.save(); x.shadowColor = 'rgba(10,42,94,.18)'; x.shadowBlur = 14; x.beginPath(); x.arc(cx, cy, r + 5, 0, 7); x.fillStyle = WHITE; x.fill(); x.restore();
      if (im) { x.save(); if (clip) { x.beginPath(); x.arc(cx, cy, r, 0, 7); x.clip() } x.drawImage(im, cx - r, cy - r, r * 2, r * 2); x.restore() } };
    seal(school, X0 + 58, 128, 58, true); seal(club, X0 + 58 + 132, 128, 58, false);
    const TX = X0 + 274;
    x.fillStyle = MUT; x.font = K(500, 26); x.fillText('ชมรมว่ายน้ำ', TX, 96);
    x.fillStyle = NAVY; fit(x, 'โรงเรียนศรีอรุโณทัย', 700, 54, X1 - TX); x.fillText('โรงเรียนศรีอรุโณทัย', TX, 154);
    x.fillStyle = GOLD; x.font = K(500, 17); x.fillText('SRIARUNOTHAI SWIMMING CLUB · RANONG', TX + 2, 186);
    g = x.createLinearGradient(X0, 0, X1, 0); g.addColorStop(0, GOLD); g.addColorStop(1, 'rgba(200,149,42,0)'); x.fillStyle = g; x.fillRect(X0, 226, CW, 2);

    // meet title band (under the club lockup)
    { const P = PM(), t = [P.l3, P.ribbon].filter(Boolean).join(' ') || DATA.meet.name, sub = [P.l1 && P.l2 ? `${P.l1} ${P.l2}` : '', P.date].filter(Boolean).join(' · '), by = 250, bh = 54;
      x.save(); x.shadowColor = 'rgba(10,42,94,.25)'; x.shadowBlur = 10; x.shadowOffsetY = 3; g = x.createLinearGradient(X0, 0, X1, 0); g.addColorStop(0, NAVY); g.addColorStop(.6, NAVY2); g.addColorStop(1, NAVY); x.fillStyle = g;
      x.beginPath(); x.moveTo(X0, by); x.lineTo(X1, by); x.lineTo(X1 - 18, by + bh / 2); x.lineTo(X1, by + bh); x.lineTo(X0, by + bh); x.lineTo(X0 + 18, by + bh / 2); x.closePath(); x.fill(); x.restore();
      x.strokeStyle = GOLD2; x.lineWidth = 2; x.beginPath(); x.moveTo(X0 + 26, by + 6); x.lineTo(X1 - 26, by + 6); x.moveTo(X0 + 26, by + bh - 6); x.lineTo(X1 - 26, by + bh - 6); x.stroke();
      x.textAlign = 'center'; x.fillStyle = WHITE; fit(x, t, 700, 28, CW - 90, 1); x.textBaseline = 'middle'; x.fillText(t, (X0 + X1) / 2, by + bh / 2 + 2); x.textBaseline = 'alphabetic';
      x.fillStyle = MUT; fit(x, sub, 500, 21, CW); x.fillText(sub, (X0 + X1) / 2, by + bh + 30);
      if (P.venueC) { x.fillStyle = INK; fit(x, P.venueC, 500, 21, CW); x.fillText(P.venueC, (X0 + X1) / 2, by + bh + 60) }
      if (P.certNote) { const cy0 = by + bh + (P.venueC ? 74 : 44), lh = tasa ? 64 : 0, gap = tasa ? 14 : 0;
        x.font = K(700, 21); const w1 = x.measureText(P.certNote).width; x.font = K(500, 16); const w2 = P.certSub ? x.measureText(P.certSub).width : 0;
        const tw = Math.max(w1, w2), l = (X0 + X1) / 2 - (lh + gap + tw) / 2;
        if (tasa) { x.save(); x.fillStyle = '#0d2160'; rr(x, l, cy0, lh, lh, 12); x.fill(); x.clip(); const s0 = Math.min((lh - 6) / tasa.width, (lh - 6) / tasa.height); x.drawImage(tasa, l + (lh - tasa.width * s0) / 2, cy0 + (lh - tasa.height * s0) / 2, tasa.width * s0, tasa.height * s0); x.restore() }
        x.textAlign = 'left'; const tx = l + lh + gap; x.fillStyle = GOLDD; x.font = K(700, 21); x.fillText(P.certNote, tx, cy0 + (P.certSub ? 28 : 40));
        if (P.certSub) { x.fillStyle = MUT; x.font = K(500, 16); x.fillText(P.certSub, tx, cy0 + 52) } }
      x.textAlign = 'left' }

    // body: drawn on its own layer, then centred between the meet band and the footer
    const P0 = PM(), FH = (spon ? 190 : 140) + (mph ? 20 : 0), FY = H - FH, TOP = 360 + (P0.venueC ? 30 : 0) + (P0.certNote ? (P0.certLogo || P0.certSub ? 66 : 30) : 0), BOT = FY - 22, MID = (X0 + X1) / 2;
    const x0 = x, oc = document.createElement('canvas'); oc.width = W; oc.height = H; x = oc.getContext('2d', SW);
    let y = TOP;
    // name with prefix, white halo
    const nEv = info.medals.length + info.part.length, NS = nEv <= 5 ? 112 : nEv <= 9 ? 100 : 88;
    y += NS - 2; x.textAlign = 'center'; { const nm = (info.g === 'F' ? 'เด็กหญิง' : 'เด็กชาย') + info.disp; const ns = fit(x, nm, 700, NS, CW - 20);
      x.lineJoin = 'round'; x.strokeStyle = WHITE; x.lineWidth = 14; x.strokeText(nm, MID, y); g = x.createLinearGradient(0, y - ns, 0, y); g.addColorStop(0, NAVY2); g.addColorStop(1, NAVY); x.fillStyle = g; x.fillText(nm, MID, y) }
    // chips
    y += 26; { const chips = [['นักกีฬา' + info.catL, NAVY, WHITE, null]]; if (info.cls) chips.push([clsLong(info.cls), WHITE, NAVY, GOLD]);
      x.font = K(500, 25); const ws = chips.map(c => x.measureText(c[0]).width + 44), tot = ws.reduce((a, b) => a + b, 0) + 12 * (ws.length - 1); let cx = MID - tot / 2;
      chips.forEach(([t, fill, col, st], i) => { const w = ws[i], h = 48; x.save(); x.shadowColor = 'rgba(10,42,94,.18)'; x.shadowBlur = 8; x.fillStyle = fill; rr(x, cx, y, w, h, 24); x.fill(); x.restore(); if (st) { x.strokeStyle = st; x.lineWidth = 2.5; rr(x, cx + 1, y + 1, w - 2, h - 2, 23); x.stroke() }
        x.fillStyle = col; x.textAlign = 'left'; x.textBaseline = 'middle'; x.fillText(t, cx + 22, y + h / 2 + 2); x.textBaseline = 'alphabetic'; cx += w + 12 }); y += 48 }
    if (TROPH) { y += 20; const h = 70, t = `ถ้วยรางวัลนักกีฬายอดเยี่ยม อันดับที่ ${info.rk}`, sub = info.catL + (info.rp ? ` · ${info.rp} คะแนน` : '');
      x.save(); x.shadowColor = 'rgba(120,80,0,.35)'; x.shadowBlur = 16; x.shadowOffsetY = 5; g = x.createLinearGradient(X0, 0, X1, 0); g.addColorStop(0, '#fff3c4'); g.addColorStop(.5, '#ffd95e'); g.addColorStop(1, '#f0b429'); x.fillStyle = g; rr(x, X0, y, CW, h, 35); x.fill(); x.restore();
      x.strokeStyle = '#c8952a'; x.lineWidth = 2.5; rr(x, X0, y, CW, h, 35); x.stroke();
      x.beginPath(); x.arc(X0 + 35, y + h / 2, 29, 0, 7); g = x.createLinearGradient(0, y, 0, y + h); g.addColorStop(0, NAVY2); g.addColorStop(1, NAVY); x.fillStyle = g; x.fill(); trophy(x, X0 + 35, y + h / 2 - 2, 20);
      x.fillStyle = '#5a3d00'; x.textAlign = 'left'; fit(x, t, 700, 30, CW - 120); x.fillText(t, X0 + 80, y + 33); x.fillStyle = '#7a5200'; x.font = K(500, 19); x.fillText(sub, X0 + 80, y + 58);
      // sparkles
      [[X1 - 40, y + 18, 9], [X1 - 70, y + 50, 6], [X1 - 22, y + 46, 5]].forEach(([sx, sy, r]) => { x.fillStyle = '#fff'; x.beginPath(); x.moveTo(sx, sy - r); x.lineTo(sx + r * .3, sy - r * .3); x.lineTo(sx + r, sy); x.lineTo(sx + r * .3, sy + r * .3); x.lineTo(sx, sy + r); x.lineTo(sx - r * .3, sy + r * .3); x.lineTo(sx - r, sy); x.lineTo(sx - r * .3, sy - r * .3); x.closePath(); x.fill() });
      y += h }
    // events card: navy header bar + every race (medal disc where earned, swimmer badge otherwise)
    const rows = info.medals.map(m => ({ v: m.ev, lv: m.lv })).concat(info.part.map(p => ({ v: p.ev })));
    const cnt = [0, 0, 0]; info.medals.forEach(m => cnt[m.lv]++);
    y += 26; const HB = 56, avail = BOT - y - HB - 24;
    // pick the column count that gives the largest type
    const gap = 16; let cols = 1, per = rows.length, rh = 40, colW = CW - 40, fsz = 0;
    for (const c of [1, 2, 3]) { const p = Math.ceil(rows.length / c), h = Math.min(c === 1 ? 100 : c === 2 ? 80 : 60, avail / Math.max(1, p)), w = (CW - 40 - gap * (c - 1)) / c;
      const f = uniformList(x, rows.map(r => ({ v: r.v })), Math.min(c === 1 ? 48 : 40, h * .58), w - 64, 600); if (h >= 36 && f > fsz + 1) { cols = c; per = p; rh = h; colW = w; fsz = f } }
    fsz = uniformList(x, rows, Math.min(cols === 1 ? 48 : 40, rh * .58), colW - 64, 600);
    const boxH = HB + per * rh + 22;
    x.save(); x.shadowColor = 'rgba(10,42,94,.16)'; x.shadowBlur = 22; x.shadowOffsetY = 6; x.fillStyle = WHITE; rr(x, X0, y, CW, boxH, 22); x.fill(); x.restore();
    x.save(); rr(x, X0, y, CW, boxH, 22); x.clip(); g = x.createLinearGradient(X0, 0, X1, 0); g.addColorStop(0, NAVY); g.addColorStop(1, NAVY2); x.fillStyle = g; x.fillRect(X0, y, CW, HB);
    x.fillStyle = 'rgba(255,255,255,.07)'; for (let k = 0; k < 6; k++) { x.beginPath(); x.arc(X1 - 40 - k * 70, y + HB, 46, Math.PI, 0); x.fill() } x.restore();
    x.strokeStyle = GOLD; x.lineWidth = 2.5; rr(x, X0, y, CW, boxH, 22); x.stroke();
    { const hy = y + HB / 2 + 2; x.textBaseline = 'middle'; x.textAlign = 'left'; swimmer(x, X0 + 46, hy + 2, 22, GOLD2); x.fillStyle = WHITE; x.font = K(700, 27); x.fillText('รายการที่เข้าร่วมแข่งขัน', X0 + 82, hy);
      const ct = `${rows.length} รายการ`; x.font = K(700, 22); const cw2 = x.measureText(ct).width + 30; g = x.createLinearGradient(0, hy - 17, 0, hy + 17); g.addColorStop(0, '#ffe58a'); g.addColorStop(1, '#e0a92a'); x.fillStyle = g; rr(x, X1 - 22 - cw2, hy - 18, cw2, 36, 18); x.fill();
      x.fillStyle = '#5a3d00'; x.textAlign = 'center'; x.fillText(ct, X1 - 22 - cw2 / 2, hy + 1);
      if (info.medals.length) { let mx = X1 - 40 - cw2; x.textAlign = 'right'; [2, 1, 0].filter(i => cnt[i]).forEach(i => { x.fillStyle = WHITE; x.font = K(700, 24); x.fillText('×' + cnt[i], mx, hy + 1); mx -= x.measureText('×' + cnt[i]).width + 20; disc(x, mx, hy, 15, i); mx -= 28 }) }
      x.textBaseline = 'alphabetic' }
    rows.forEach((r, i) => { const col = Math.floor(i / per), row = i % per, rx = X0 + 20 + col * (colW + gap), ry = y + HB + 11 + row * rh + rh / 2, ir = Math.min(28, rh * .3);
      if (row) { x.fillStyle = 'rgba(200,149,42,.22)'; x.fillRect(rx + ir * 2 + 14, ry - rh / 2, colW - ir * 2 - 24, 1.2) }
      if (r.lv != null) disc(x, rx + ir + 2, ry, ir * 1.05, r.lv); else { x.beginPath(); x.arc(rx + ir + 2, ry, ir, 0, 7); x.fillStyle = '#1f63c6'; x.fill(); swimmer(x, rx + ir + 2, ry + ir * .1, ir * .62, '#fff') }
      x.fillStyle = INK; x.font = K(600, fsz); x.textAlign = 'left'; x.textBaseline = 'middle'; x.fillText(r.v, rx + ir * 2 + 16, ry + 2); x.textBaseline = 'alphabetic' });
    const endY = y + boxH;
    x = x0; x.textAlign = 'left'; x.drawImage(oc, 0, Math.max(0, Math.round((BOT - endY) / 2)));

    // footer: coach credit
    x.fillStyle = 'rgba(10,42,94,.12)'; x.fillRect(X0, FY, CW, 1.5);
    { const r = 46, cy = FY + (spon ? 62 : 72) + (mph ? 10 : 0); x.font = K(700, 36); const nw = x.measureText(COACH.name).width; x.font = K(500, 22); const lw = x.measureText('ฝึกสอนโดย').width;
      let cmid = MID;
      if (mph) { const h = 116, w = h * mph.width / mph.height, y0 = cy - h / 2;   // the meet's medals, small photo card
        x.save(); x.shadowColor = 'rgba(10,42,94,.25)'; x.shadowBlur = 14; x.shadowOffsetY = 4; x.fillStyle = WHITE; rr(x, X0 - 6, y0 - 6, w + 12, h + 12, 16); x.fill(); x.restore();
        x.save(); rr(x, X0, y0, w, h, 12); x.clip(); x.drawImage(mph, X0, y0, w, h); x.restore(); x.strokeStyle = GOLD; x.lineWidth = 2; rr(x, X0, y0, w, h, 12); x.stroke();
        cmid = (X0 + w + 20 + X1) / 2 }
      const tot = r * 2 + 22 + lw + 14 + nw, cx = cmid - tot / 2 + r;
      x.save(); x.beginPath(); x.arc(cx, cy, r + 5, 0, 7); g = x.createLinearGradient(cx - r, cy - r, cx + r, cy + r); g.addColorStop(0, GOLD2); g.addColorStop(1, GOLD); x.fillStyle = g; x.shadowColor = 'rgba(0,0,0,.2)'; x.shadowBlur = 10; x.fill(); x.restore();
      if (coach) { x.save(); x.beginPath(); x.arc(cx, cy, r, 0, 7); x.clip(); x.drawImage(coach, cx - r, cy - r, r * 2, r * 2); x.restore() }
      x.textAlign = 'left'; x.textBaseline = 'middle'; x.fillStyle = MUT; x.font = K(500, 22); x.fillText('ฝึกสอนโดย', cx + r + 22, cy + 2); x.fillStyle = NAVY; x.font = K(700, 36); x.fillText(COACH.name, cx + r + 22 + lw + 14, cy + 2); x.textBaseline = 'alphabetic' }
    // sponsor strip, bottom of the right column
    if (spon) { const sw = CW - 40, sh = Math.min(48, sw * spon.height / spon.width), w = sh * spon.width / spon.height; x.globalAlpha = .85; x.drawImage(spon, MID - w / 2, H - 28 - sh, w, sh); x.globalAlpha = 1 }
    return c;
  }

  // ---------- style B: dark "athlete card" (navy / cyan / gold) ----------
  async function renderB(info, photo, opts) {
    opts = opts || {}; await fonts(); CROP = opts.crop || [1, 0, 0]; SLOT = null; CIRC = (photo && photo.im) || null;
    if (opts.only === 'medal' && info.medals.length) info = Object.assign({}, info, { part: [] });
    const W = 1080, H = 1350, c = document.createElement('canvas'); c.width = W; c.height = H; const x = c.getContext('2d', SW);
    const CY = '#26d0f0', GOLD = '#f6c945', WHITE = '#ffffff', FULL = !!(photo && photo.im) && opts.layout !== 'center';
    let g;
    // background plate (Canva art) + left-side shade for legibility
    if (BGIMG.b) x.drawImage(BGIMG.b, 0, 0, W, H); else { g = x.createLinearGradient(0, 0, W * .4, H); g.addColorStop(0, '#04122a'); g.addColorStop(1, '#0a4c86'); x.fillStyle = g; x.fillRect(0, 0, W, H) }
    g = x.createLinearGradient(0, 0, W * .75, 0); g.addColorStop(0, 'rgba(2,10,28,.72)'); g.addColorStop(.6, 'rgba(2,10,28,.25)'); g.addColorStop(1, 'rgba(2,10,28,0)'); x.fillStyle = g; x.fillRect(0, 0, W, H);
    g = x.createLinearGradient(0, 0, 0, 190); g.addColorStop(0, 'rgba(2,10,28,.7)'); g.addColorStop(1, 'rgba(2,10,28,0)'); x.fillStyle = g; x.fillRect(0, 0, W, 190);

    // top bar: seals + meet
    const seal = async (src, cx, cy, r, clip) => { x.save(); x.beginPath(); x.arc(cx, cy, r + 4, 0, 7); x.fillStyle = '#fff'; x.shadowColor = 'rgba(0,0,0,.4)'; x.shadowBlur = 10; x.fill(); x.restore();
      try { const im = await loadImg(src); x.save(); if (clip) { x.beginPath(); x.arc(cx, cy, r, 0, 7); x.clip() } x.drawImage(im, cx - r, cy - r, r * 2, r * 2); x.restore() } catch (e) { } };
    await seal('seal-sri.png', 92, 92, 50, true); await seal('logo.png', 210, 92, 50, false);
    x.save(); x.shadowColor = 'rgba(0,8,25,.95)'; x.shadowBlur = 14;
    x.textAlign = 'right'; x.fillStyle = WHITE; x.font = K(800, 30, 1); fit(x, PM().bh, 800, 30, 620, 1); x.fillText(PM().bh, W - 50, 78);
    x.fillStyle = CY; x.font = K(500, 22); x.fillText(PM().bs, W - 50, 112); x.restore();
    x.fillStyle = 'rgba(255,255,255,.18)'; x.fillRect(50, 160, W - 100, 2);

    // photo (right)
    const PCX = 790;
    if (FULL) {
      const im = photo.im;
      if (photo.alpha) { const maxH = 1040, maxW = 560, sc = Math.min(maxH / im.height, maxW / im.width) * CROP[0], w = im.width * sc, h = im.height * sc, ox = CROP[1] * maxW, oy = CROP[2] * maxH; SLOT = { w: maxW, h: maxH };
        x.beginPath(); x.ellipse(PCX, 1215, w * .5, 34, 0, 0, 7); g = x.createRadialGradient(PCX, 1215, 10, PCX, 1215, w * .5); g.addColorStop(0, 'rgba(0,0,0,.45)'); g.addColorStop(1, 'rgba(0,0,0,0)'); x.fillStyle = g; x.fill();
        x.save(); x.shadowColor = 'rgba(38,208,240,.55)'; x.shadowBlur = 40; x.drawImage(im, PCX - w / 2 + ox, 1222 - h + oy, w, h); x.restore() }
      else { const fw = 430, fx = PCX - fw / 2 + 20, fy = 196, fh = 1222 - fy, sc = Math.max(fw / im.width, fh / im.height), w = im.width * sc, h = im.height * sc;
        x.save(); x.translate(fx + fw / 2, fy + fh / 2); x.rotate(.012); x.shadowColor = 'rgba(0,0,0,.5)'; x.shadowBlur = 30; rr(x, -fw / 2 - 10, -fh / 2 - 10, fw + 20, fh + 20, 30); g = x.createLinearGradient(-fw / 2, -fh / 2, fw / 2, fh / 2); g.addColorStop(0, '#ffe58a'); g.addColorStop(1, '#b8860b'); x.fillStyle = g; x.fill(); x.shadowBlur = 0;
          rr(x, -fw / 2, -fh / 2, fw, fh, 22); x.clip(); drawCrop(x, im, -fw / 2, -fh / 2, fw, fh, .2); x.restore() }
    } else {
      const cy = 470, r = 190;
      for (let k = 3; k >= 1; k--) { x.beginPath(); x.arc(PCX, cy, r + k * 26, 0, 7); x.strokeStyle = `rgba(38,208,240,${.1 + (3 - k) * .08})`; x.lineWidth = 3; x.stroke() }
      x.save(); x.shadowColor = 'rgba(0,0,0,.5)'; x.shadowBlur = 30; x.beginPath(); x.arc(PCX, cy, r + 12, 0, 7); g = x.createLinearGradient(PCX - r, cy - r, PCX + r, cy + r); g.addColorStop(0, '#fff1a1'); g.addColorStop(.5, GOLD); g.addColorStop(1, '#a8700b'); x.fillStyle = g; x.fill(); x.restore();
      x.save(); x.beginPath(); x.arc(PCX, cy, r, 0, 7); x.clip();
      let ok = false; const cim = await circleImg(info);
      if (cim) { g = x.createLinearGradient(PCX, cy - r, PCX, cy + r); g.addColorStop(0, '#1f6fb8'); g.addColorStop(1, '#0a2f63'); x.fillStyle = g; x.fillRect(PCX - r, cy - r, r * 2, r * 2); drawCrop(x, cim, PCX - r, cy - r, r * 2, r * 2); ok = true }
      if (!ok) { g = x.createLinearGradient(PCX - r, cy - r, PCX + r, cy + r); g.addColorStop(0, info.g === 'F' ? '#ff8fc0' : '#3fb7ff'); g.addColorStop(1, info.g === 'F' ? '#9b2c68' : '#0d4c9a'); x.fillStyle = g; x.fillRect(PCX - r, cy - r, r * 2, r * 2); swimmer(x, PCX, cy + 10, r * .5, 'rgba(255,255,255,.95)') }
      x.restore();
    }

    // headline + name (left column)
    const LX = 56, LW = FULL ? 520 : 500;
    x.textAlign = 'left';
    g = x.createLinearGradient(0, 200, 0, 270); g.addColorStop(0, '#fff3b0'); g.addColorStop(.5, GOLD); g.addColorStop(1, '#c48a10'); x.fillStyle = g;
    fit(x, 'ขอแสดงความยินดี', 800, 64, LW, 1); x.fillText('ขอแสดงความยินดี', LX, 258);
    x.fillStyle = CY; x.font = K(700, 28); x.fillText(info.g === 'F' ? 'เด็กหญิง' : 'เด็กชาย', LX, 316);
    const sp = info.disp.indexOf(' '), first = sp > 0 ? info.disp.slice(0, sp) : info.disp, last = sp > 0 ? info.disp.slice(sp + 1) : '';
    x.fillStyle = WHITE; x.save(); x.shadowColor = 'rgba(0,0,0,.4)'; x.shadowBlur = 12; fit(x, first, 800, 104, LW, 1); x.fillText(first, LX - 4, 418); x.restore();
    x.fillStyle = 'rgba(255,255,255,.85)'; fit(x, last, 700, 52, LW, 1); x.fillText(last, LX, 482);
    // chips
    let cx0 = LX; const chip = (t, fill) => { x.font = K(700, 26); const w = x.measureText(t).width + 40; rr(x, cx0, 512, w, 48, 24); if (fill) { x.fillStyle = CY; x.fill(); x.fillStyle = '#04223f' } else { x.strokeStyle = CY; x.lineWidth = 2.5; x.stroke(); x.fillStyle = CY } x.fillText(t, cx0 + 20, 545); cx0 += w + 14 };
    if (info.cls) chip(`ชั้น ${info.cls}`, false); chip(info.catL, true);

    // medal tally
    let y = 600; const cnt = [0, 0, 0]; info.medals.forEach(m => cnt[m.lv]++);
    if (info.medals.length) {
      [0, 1, 2].filter(lv => cnt[lv]).forEach((lv, i) => { const mx = LX + 44 + i * 172; medal(x, mx, y + 74, 40, lv);
        x.textAlign = 'left'; x.save(); x.shadowColor = 'rgba(0,0,0,.5)'; x.shadowBlur = 8; x.fillStyle = [GOLD, '#e6edf5', '#e9a46f'][lv]; x.font = K(800, 64, 1); x.fillText('×' + cnt[lv], mx + 44, y + 98); x.restore();
        x.fillStyle = 'rgba(255,255,255,.75)'; x.font = K(500, 19); x.fillText(['เหรียญทอง', 'เหรียญเงิน', 'เหรียญทองแดง'][lv], mx + 48, y + 128) });
      y += 170;
    } else { x.fillStyle = WHITE; x.font = K(800, 40, 1); x.textAlign = 'left'; x.fillText(`ลงแข่ง ${info.part.length} รายการ`, LX, y + 52); y += 80 }
    x.textAlign = 'left';
    if (info.rk && info.rk <= TZ()) { const t = `ถ้วยนักกีฬายอดเยี่ยม อันดับที่ ${info.rk}`; x.font = K(700, 26); const w = Math.min(LW, x.measureText(t).width + 80);
      g = x.createLinearGradient(LX, 0, LX + w, 0); g.addColorStop(0, '#f6c945'); g.addColorStop(1, '#d99a14'); rr(x, LX, y, w, 50, 12); x.fillStyle = g; x.fill(); trophy(x, LX + 32, y + 22, 18); x.fillStyle = '#3a2500'; fit(x, t, 700, 26, w - 70); x.fillText(t, LX + 60, y + 35); y += 66 }

    // event list
    const rows = info.medals.map(m => ({ v: m.ev, lv: m.lv })).concat(info.part.map(d => ({ v: d.ev })));
    const top = Math.max(y + 6, FULL ? 0 : 720), PW = FULL ? 510 : W - 2 * LX, avail = 1206 - top;
    let cols = FULL ? (rows.length > 9 ? 2 : 1) : (rows.length <= 5 ? 1 : rows.length <= 12 ? 2 : 3);
    const per = Math.ceil(rows.length / cols); const rh = Math.min(64, (avail - 20) / per);
    const ph2 = per * rh + 20, py = top + Math.max(0, (avail - ph2) / 2) * (FULL ? 0 : .5);
    x.save(); rr(x, LX - 16, py, PW + 32, ph2, 20); x.fillStyle = 'rgba(4,20,45,.55)'; x.fill(); x.strokeStyle = 'rgba(38,208,240,.35)'; x.lineWidth = 1.5; x.stroke(); x.restore();
    const cw = PW / cols, fs = Math.min(cols === 3 ? 23 : cols === 1 ? 32 : 27, rh * .56), mr = Math.min(rh * .3, 16);
    const UF = uniformList(x, rows, fs, cw - mr * 2 - 40);
    rows.forEach((it, i) => { const col = Math.floor(i / per), ry = py + 10 + (i % per) * rh, x0 = LX + col * cw;
      if (i % per) { x.fillStyle = 'rgba(255,255,255,.07)'; x.fillRect(x0 + 6, ry, cw - 22, 1) }
      const mx = x0 + 6 + mr; if (it.lv != null) disc(x, mx, ry + rh / 2, mr * 1.08, it.lv); else { x.beginPath(); x.arc(mx, ry + rh / 2, mr, 0, 7); x.fillStyle = 'rgba(38,208,240,.25)'; x.fill(); swimmer(x, mx, ry + rh / 2 + mr * .1, mr * .62, CY) }
      x.fillStyle = it.lv != null ? WHITE : 'rgba(220,240,255,.8)'; x.font = K(it.lv != null ? 700 : 500, UF); x.fillText(it.v, mx + mr + 14, ry + rh / 2 + UF * .36) });

    // footer band over the plate
    g = x.createLinearGradient(0, 1236, 0, H); g.addColorStop(0, 'rgba(2,10,28,0)'); g.addColorStop(.4, 'rgba(2,10,28,.7)'); g.addColorStop(1, 'rgba(2,10,28,.9)'); x.fillStyle = g; x.fillRect(0, 1236, W, H - 1236);
    await footer(x, W, 1284, WHITE, CY, 'rgba(0,0,0,.6)', 36, 18);
    return c;
  }

  async function render(info, photo, opts) {
    opts = opts || {}; CROP = opts.crop || [1, 0, 0]; SLOT = null; CIRC = (photo && photo.im) || null;
    if (opts.only === 'medal' && info.medals.length) info = Object.assign({}, info, { part: [] });
    await fonts();
    const W = 1080, H = 1350, c = document.createElement('canvas'); c.width = W; c.height = H; const x = c.getContext('2d', SW);
    const NAVY = '#0b3d91', GREEN = '#1f9d43', RC = 700;
    // background plate (Canva art) + soft light veil for text areas
    let g;
    if (BGIMG.a) x.drawImage(BGIMG.a, 0, 0, W, H); else { g = x.createLinearGradient(0, 0, 0, H); g.addColorStop(0, '#f3fbff'); g.addColorStop(1, '#9fd6f5'); x.fillStyle = g; x.fillRect(0, 0, W, H) }
    g = x.createRadialGradient(W / 2, 520, 60, W / 2, 520, 620); g.addColorStop(0, 'rgba(255,255,255,.55)'); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g; x.fillRect(0, 0, W, H);
    g = x.createLinearGradient(0, 0, 0, 170); g.addColorStop(0, 'rgba(255,255,255,.75)'); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g; x.fillRect(0, 0, W, 170);

    // header seals
    const seal = async (src, cx, cy, r, clip) => { x.save(); x.shadowColor = 'rgba(0,0,0,.22)'; x.shadowBlur = 14; x.beginPath(); x.arc(cx, cy, r + 6, 0, 7); x.fillStyle = '#fff'; x.fill(); x.restore();
      try { const im = await loadImg(src); x.save(); if (clip) { x.beginPath(); x.arc(cx, cy, r, 0, 7); x.clip() } x.drawImage(im, cx - r, cy - r, r * 2, r * 2); x.restore() } catch (e) { } };
    await seal('seal-sri.png', 112, 108, 86, true);
    await seal('logo.png', W - 112, 108, 86, false);
    x.textAlign = 'center'; x.textBaseline = 'alphabetic';
    x.fillStyle = GREEN; fit(x, 'โรงเรียนศรีอรุโณทัย จังหวัดระนอง', 700, 46, 620); x.fillText('โรงเรียนศรีอรุโณทัย จังหวัดระนอง', W / 2, 82);
    x.fillStyle = '#4f6475'; x.font = K(500, 21); const sub = 'S R I A R U N O T H A I   S C H O O L   R A N O N G'; x.fillText(sub, W / 2, 122);
    const sw = x.measureText(sub).width / 2; x.strokeStyle = '#7d93a5'; x.lineWidth = 2; x.beginPath(); x.moveTo(W / 2 - sw - 70, 115); x.lineTo(W / 2 - sw - 14, 115); x.moveTo(W / 2 + sw + 14, 115); x.lineTo(W / 2 + sw + 70, 115); x.stroke();
    x.font = K(700, 46); const hw = x.measureText('โรงเรียนศรีอรุโณทัย จังหวัดระนอง').width / 2 + 18;
    [W / 2 - hw, W / 2 + hw].forEach(px => { x.strokeStyle = GREEN; x.lineWidth = 3; x.beginPath(); x.moveTo(px, 50); x.lineTo(px, 100); x.stroke() });

    const FULL = !!(photo && photo.im) && opts.layout !== 'center', footY = 1205;
    if (!FULL) { await centered(x, info, W, H, NAVY, GREEN) } else {
    // meet title (right column)
    swimmer(x, RC - 262, 214, 52, '#1565c0');
    x.fillStyle = NAVY; fit(x, PM().l1, 800, 52, 330, 1); x.textAlign = 'left'; x.fillText(PM().l1, RC - 178, 226);
    x.textAlign = 'center'; fit(x, PM().l2, 800, 92, 600, 1);
    g = x.createLinearGradient(0, 230, 0, 320); g.addColorStop(0, '#1e6fd8'); g.addColorStop(1, '#0a2f78'); x.fillStyle = g;
    x.save(); x.shadowColor = 'rgba(255,255,255,.9)'; x.shadowBlur = 0; x.lineWidth = 10; x.strokeStyle = '#fff'; x.lineJoin = 'round'; x.strokeText(PM().l2, RC + 40, 310); x.restore(); x.fillText(PM().l2, RC + 40, 310);
    x.fillStyle = '#0d4fb0'; fit(x, PM().l3, 800, 50, 640, 1); x.fillText(PM().l3, RC, 372);
    // green ribbon
    const rb = (y, h, w) => { x.save(); x.shadowColor = 'rgba(0,0,0,.2)'; x.shadowBlur = 8; x.shadowOffsetY = 3; g = x.createLinearGradient(0, y, 0, y + h); g.addColorStop(0, '#3dbb4f'); g.addColorStop(1, '#16803a'); x.fillStyle = g;
      x.beginPath(); x.moveTo(RC - w / 2 + 18, y); x.lineTo(RC + w / 2 + 6, y); x.lineTo(RC + w / 2 - 18, y + h); x.lineTo(RC - w / 2 - 6, y + h); x.closePath(); x.fill(); x.restore() };
    rb(392, 60, 640); x.fillStyle = '#fff'; fit(x, PM().ribbon, 800, 38, 590, 1); x.fillText(PM().ribbon, RC, 436);
    // date & venue
    { const y = 492; x.textAlign = 'left';
      // calendar icon
      x.strokeStyle = NAVY; x.lineWidth = 3; rr(x, 380, y - 28, 34, 32, 5); x.stroke(); x.fillStyle = NAVY; x.fillRect(380, y - 28, 34, 9); for (let i = 0; i < 3; i++) for (let j = 0; j < 2; j++) x.fillRect(386 + i * 9, y - 14 + j * 8, 5, 4);
      x.fillStyle = NAVY; x.font = K(700, 25, 1); fit(x, PM().date, 700, 25, 290, 1); x.fillText(PM().date, 424, y);
      x.strokeStyle = '#8aa0b4'; x.lineWidth = 2; x.beginPath(); x.moveTo(722, y - 34); x.lineTo(722, y + 30); x.stroke();
      // pin
      x.fillStyle = '#e0312b'; x.beginPath(); x.arc(752, y - 16, 12, Math.PI, 0); x.lineTo(752, y + 8); x.closePath(); x.fill(); x.fillStyle = '#fff'; x.beginPath(); x.arc(752, y - 16, 4.5, 0, 7); x.fill();
      x.fillStyle = NAVY; x.font = K(500, 19); x.fillText(PM().venue[0], 774, y - 8); x.fillText(PM().venue[1] || '', 774, y + 18); x.textAlign = 'center' }

    // ---- layout of lower block (computed first so it can be centred) ----
    const TOP = 540, BOT = footY - 22;
    const hasMed = info.medals.length > 0, head = hasMed ? 'รางวัลที่ได้ :' : 'รายการที่เข้าร่วม :';
    const rows = info.medals.map(m => ({ k: LV[m.lv], v: m.ev, lv: m.lv })).concat(info.part.map(d => ({ k: 'เข้าร่วม', v: d.ev, pl: 0 })));
    if (!rows.length) rows.push({ k: 'ร่วมแข่งขัน :', v: 'ด้วยความมุ่งมั่นตั้งใจ', pl: 0 });
    const troph = info.rk && info.rk <= TZ();
    const fixedH = 74 + 18 + 84 + 20 + 56 + 18 + (troph ? 64 : 0) + 62 + 16;
    const availL = BOT - TOP - fixedH - 20;
    let cols = 1, rh = Math.min(66, availL / rows.length);
    if (rh < 42) { cols = 2; rh = Math.min(60, availL / Math.ceil(rows.length / 2)) }
    const per = Math.ceil(rows.length / cols), listH = per * rh + 20;
    const spare = availL - per * rh, y0 = TOP + Math.max(0, spare) * .45;
    const midY = (y0 + y0 + fixedH + listH) / 2;

    // kid photo / placeholder (left), drawn before the lower content
    if (photo && photo.im) {
      const im = photo.im;
      if (photo.alpha) { const maxH = footY + 60 - 190, maxW = 520, s = Math.min(maxH / im.height, maxW / im.width) * CROP[0], w = im.width * s, h = im.height * s, ox = CROP[1] * maxW, oy = CROP[2] * maxH; SLOT = { w: maxW, h: maxH };
        x.save(); x.shadowColor = 'rgba(0,30,70,.35)'; x.shadowBlur = 24; x.shadowOffsetX = 6; x.drawImage(im, 230 - w / 2 + ox, footY + 60 - h + oy, w, h); x.restore() }
      else { const fw = 352, fx = 24, fy = 236, fh = footY + 30 - fy, s = Math.max(fw / im.width, fh / im.height), w = im.width * s, h = im.height * s;
        x.save(); x.shadowColor = 'rgba(0,30,70,.35)'; x.shadowBlur = 20; rr(x, fx - 8, fy - 8, fw + 16, fh + 16, 34); g = x.createLinearGradient(fx, fy, fx + fw, fy + fh); g.addColorStop(0, '#ffe58a'); g.addColorStop(1, '#c58b12'); x.fillStyle = g; x.fill(); x.restore();
        x.save(); rr(x, fx, fy, fw, fh, 28); x.clip(); drawCrop(x, im, fx, fy, fw, fh, .2); x.restore() }
    } else {
      const cx = 205, cy = Math.max(740, Math.min(midY, 900)), r = 165;
      x.save(); x.shadowColor = 'rgba(0,30,70,.3)'; x.shadowBlur = 22; x.beginPath(); x.arc(cx, cy, r + 16, 0, 7); g = x.createLinearGradient(cx - r, cy - r, cx + r, cy + r); g.addColorStop(0, '#ffe58a'); g.addColorStop(1, '#c58b12'); x.fillStyle = g; x.fill(); x.restore();
      x.beginPath(); x.arc(cx, cy, r + 4, 0, 7); x.fillStyle = '#fff'; x.fill();
      x.save(); x.beginPath(); x.arc(cx, cy, r, 0, 7); x.clip();
      const prof = window.Photos && Photos.get && Photos.get(info.name);
      let ok = false; if (prof) { try { const im = await loadImg(prof); x.drawImage(im, cx - r, cy - r, r * 2, r * 2); ok = true } catch (e) { } }
      if (!ok) { g = x.createLinearGradient(cx - r, cy - r, cx + r, cy + r); g.addColorStop(0, info.g === 'F' ? '#f6a3c8' : '#6fb2f2'); g.addColorStop(1, info.g === 'F' ? '#c2407f' : '#1f5fb8'); x.fillStyle = g; x.fillRect(cx - r, cy - r, r * 2, r * 2); swimmer(x, cx, cy + 10, 82, 'rgba(255,255,255,.95)') }
      x.restore();
      [[cx - r - 22, cy - r + 40], [cx + r + 14, cy - r + 6], [cx + r + 22, cy + r - 40], [cx - r - 4, cy + r - 6]].forEach(([px, py], i) => { x.save(); x.translate(px, py); x.rotate(.4 * i); x.fillStyle = ['#ffd23f', '#ffffff', '#ffd23f', '#5ec8ff'][i]; x.beginPath(); for (let k = 0; k < 10; k++) { const a = k * Math.PI / 5, rr2 = k % 2 ? 7 : 17; x.lineTo(Math.cos(a) * rr2, Math.sin(a) * rr2) } x.closePath(); x.fill(); x.restore() });
    }

    // congrats ribbon
    let y = y0; const LW = 640, LX = RC - LW / 2 + 10;
    x.save(); x.shadowColor = 'rgba(120,70,0,.35)'; x.shadowBlur = 10; x.shadowOffsetY = 4;
    g = x.createLinearGradient(0, y, 0, y + 74); g.addColorStop(0, '#fff3b0'); g.addColorStop(.45, '#f6c637'); g.addColorStop(1, '#c98a0c'); x.fillStyle = g; rr(x, RC - 230, y, 460, 74, 37); x.fill(); x.restore();
    x.strokeStyle = '#a86f06'; x.lineWidth = 3; rr(x, RC - 230, y, 460, 74, 37); x.stroke();
    laurel(x, RC - 285, y + 30, 60, 1); laurel(x, RC + 285, y + 30, 60, -1);
    x.fillStyle = '#7a1010'; x.font = K(800, 48, 1); x.fillText('ขอแสดงความยินดี', RC, y + 54);
    // name bar
    y += 92; const nm = `${info.g === 'F' ? 'ด.ญ.' : 'ด.ช.'}${info.disp}`;
    x.save(); x.shadowColor = 'rgba(0,20,60,.35)'; x.shadowBlur = 12; x.shadowOffsetY = 4; g = x.createLinearGradient(0, y, 0, y + 84); g.addColorStop(0, '#1f63c6'); g.addColorStop(1, '#0a2c72'); x.fillStyle = g;
    x.beginPath(); x.moveTo(LX + 26, y); x.lineTo(LX + LW + 6, y); x.lineTo(LX + LW - 20, y + 84); x.lineTo(LX - 6, y + 84); x.closePath(); x.fill(); x.restore();
    x.fillStyle = GREEN; x.beginPath(); x.moveTo(LX + LW + 14, y); x.lineTo(LX + LW + 30, y); x.lineTo(LX + LW + 4, y + 84); x.lineTo(LX + LW - 12, y + 84); x.closePath(); x.fill();
    x.fillStyle = '#fff'; fit(x, nm, 800, 54, LW - 50, 1); x.fillText(nm, RC + 6, y + 60);
    // class + category pills
    y += 104;
    const pill = (cx, w, t, bg, fg) => { x.save(); x.shadowColor = 'rgba(0,30,70,.2)'; x.shadowBlur = 8; x.shadowOffsetY = 2; rr(x, cx - w / 2, y, w, 56, 28); x.fillStyle = bg; x.fill(); x.restore(); if (bg === '#fff') { x.strokeStyle = '#9cc7ec'; x.lineWidth = 2; rr(x, cx - w / 2, y, w, 56, 28); x.stroke() } x.fillStyle = fg; fit(x, t, 700, 34, w - 30, 0); x.fillText(t, cx, y + 40) };
    if (info.cls) { pill(RC - 165, 290, `ชั้น ${info.cls}`, '#fff', NAVY); g = x.createLinearGradient(0, y, 0, y + 56); g.addColorStop(0, '#36b54c'); g.addColorStop(1, '#16803a'); pill(RC + 165, 300, info.catL, g, '#fff') }
    else { g = x.createLinearGradient(0, y, 0, y + 56); g.addColorStop(0, '#36b54c'); g.addColorStop(1, '#16803a'); pill(RC, 360, info.catL, g, '#fff') }
    y += 74;
    // individual trophy
    if (troph) {
      const t = `ถ้วยนักกีฬายอดเยี่ยมประเภทบุคคล อันดับที่ ${info.rk}`;
      x.save(); x.shadowColor = 'rgba(120,70,0,.3)'; x.shadowBlur = 8; g = x.createLinearGradient(0, y, 0, y + 50); g.addColorStop(0, '#fff7cf'); g.addColorStop(1, '#ffe07a'); x.fillStyle = g; rr(x, LX, y, LW, 50, 25); x.fill(); x.restore();
      x.strokeStyle = '#d9a520'; x.lineWidth = 2; rr(x, LX, y, LW, 50, 25); x.stroke(); trophy(x, LX + 36, y + 22, 22);
      x.fillStyle = '#7a4b00'; fit(x, t, 700, 28, LW - 90); x.fillText(t, RC + 20, y + 35); y += 64 }
    // header
    x.save(); x.shadowColor = 'rgba(0,60,20,.3)'; x.shadowBlur = 8; g = x.createLinearGradient(0, y, 0, y + 62); g.addColorStop(0, '#42c255'); g.addColorStop(1, '#14783a'); x.fillStyle = g; rr(x, RC - 210, y, 420, 62, 31); x.fill(); x.restore();
    laurel(x, RC - 250, y + 26, 50, 1); laurel(x, RC + 250, y + 26, 50, -1);
    x.font = K(800, 44, 1); const hwid = x.measureText(head).width; trophy(x, RC - hwid / 2 - 14, y + 26, 24); x.fillStyle = '#fff'; fit(x, head, 800, 44, 330, 1); x.fillText(head, RC + 24, y + 47);
    y += 78;
    // list
    const boxTop = y;
    x.save(); x.shadowColor = 'rgba(0,40,90,.18)'; x.shadowBlur = 14; rr(x, LX - 14, boxTop, LW + 28, listH, 26); x.fillStyle = 'rgba(255,255,255,.85)'; x.fill(); x.restore();
    x.strokeStyle = 'rgba(80,150,220,.5)'; x.lineWidth = 2; rr(x, LX - 14, boxTop, LW + 28, listH, 26); x.stroke();
    const cw = (LW + 4) / cols, fs = Math.min(cols > 1 ? 27 : 34, rh * .56);
    x.font = K(800, fs, 1); const kw = x.measureText('เหรียญทองแดง :').width;
    const UF = uniformList(x, rows, fs, cols > 1 ? cw - 96 : cw - 96 - kw, cols > 1 ? 700 : 500);
    rows.forEach((r, i) => {
      const col = Math.floor(i / per), ry = boxTop + 10 + (i % per) * rh, x0 = LX - 2 + col * cw, mr = Math.min(rh * .34, 22);
      g = x.createLinearGradient(x0, 0, x0 + cw, 0); g.addColorStop(0, 'rgba(225,240,255,.95)'); g.addColorStop(1, 'rgba(255,255,255,.4)'); rr(x, x0 + 8, ry + 4, cw - 16, rh - 8, (rh - 8) / 2); x.fillStyle = g; x.fill();
      if (r.lv != null) disc(x, x0 + 20 + mr, ry + rh / 2, mr * 1.08, r.lv);
      else { x.beginPath(); x.arc(x0 + 20 + mr, ry + rh / 2, mr, 0, 7); x.fillStyle = '#1f63c6'; x.fill(); x.fillStyle = '#fff'; x.font = K(700, mr * 1.1); swimmer(x, x0 + 20 + mr, ry + rh / 2 + mr * .1, mr * .62, '#fff') }
      x.textAlign = 'left'; const tx = x0 + 34 + mr * 2; let vx = tx;
      if (cols === 1 && r.lv != null) { x.fillStyle = r.lv === 0 ? '#9a6a00' : r.lv === 1 ? '#3a4f6b' : r.lv === 2 ? '#8a4a1d' : NAVY; x.font = K(800, fs, 1); x.fillText(r.k + ' :', tx, ry + rh / 2 + fs * .36); vx = tx + kw + 18 }
      const tagW = 0;
      x.fillStyle = '#10233f'; x.font = K(cols > 1 ? 700 : 500, UF); x.fillText(r.v, vx, ry + rh / 2 + UF * .36); x.textAlign = 'center';
    });

    }
    // footer: text on the plate's wave band
    g = x.createLinearGradient(0, footY + 10, 0, H); g.addColorStop(0, 'rgba(10,80,160,0)'); g.addColorStop(.45, 'rgba(10,80,160,.35)'); g.addColorStop(1, 'rgba(8,60,130,.55)'); x.fillStyle = g; x.fillRect(0, footY + 10, W, H - footY);
    await footer(x, W, footY + 80, '#ffffff', '#e6f6ff', 'rgba(0,30,80,.6)', 46, 22);
    return c;
  }

  function caption(i) {
    const nm = `${i.g === 'F' ? 'ด.ญ.' : 'ด.ช.'}${i.disp}`, cnt = [0, 0, 0]; i.medals.forEach(m => cnt[m.lv]++);
    const lines = [`🎉 ขอแสดงความยินดีกับ ${nm}${i.cls ? ' ชั้น ' + i.cls : ''} ${i.catL}`, '', PM().cap, PM().capd, ''];
    if (i.medals.length) { lines.push(`🏅 รางวัลที่ได้ ${['🥇', '🥈', '🥉'].map((e, k) => cnt[k] ? `${e}${cnt[k]}` : '').filter(Boolean).join(' ')}`); i.medals.forEach(m => lines.push(`${['🥇', '🥈', '🥉'][m.lv]} ${LV[m.lv]} ${m.ev}`)) }
    if (i.part.length) { lines.push('', '🏊 รายการที่เข้าร่วมแข่งขัน'); i.part.forEach(d => lines.push(`• ${d.ev}`)) }
    if (i.rk && i.rk <= TZ()) lines.push(`🏆 ถ้วยนักกีฬายอดเยี่ยมประเภทบุคคล อันดับที่ ${i.rk} ${i.catL}`);
    lines.push('', 'ชมรมว่ายน้ำโรงเรียนศรีอรุโณทัย (SSC) · by ' + COACH.name, '#SSC #ศรีอรุโณทัย #ว่ายน้ำ');
    return lines.join('\n');
  }

  // ---------- photo input ----------
  function pickFile() {
    return new Promise(res => { const i = document.createElement('input'); i.type = 'file'; i.accept = 'image/*'; i.style.cssText = 'position:fixed;left:-9999px;top:0;opacity:0'; document.body.appendChild(i);
      const done = f => { i.remove(); res(f) }; i.addEventListener('change', () => done(i.files && i.files[0]), { once: true }); i.addEventListener('cancel', () => done(null), { once: true }); i.click() });
  }
  function hasAlpha(im) {
    const s = 64, c = document.createElement('canvas'); c.width = c.height = s; const x = c.getContext('2d'); x.drawImage(im, 0, 0, s, s);
    const d = x.getImageData(0, 0, s, s).data; let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i] < 200) n++; return n > s * s * .04;
  }
  function trimAlpha(im) { // crop transparent margins
    const c = document.createElement('canvas'); c.width = im.width; c.height = im.height; const x = c.getContext('2d'); x.drawImage(im, 0, 0);
    const d = x.getImageData(0, 0, c.width, c.height).data; let x0 = c.width, y0 = c.height, x1 = 0, y1 = 0;
    for (let y = 0; y < c.height; y += 2) for (let xx = 0; xx < c.width; xx += 2) if (d[(y * c.width + xx) * 4 + 3] > 20) { if (xx < x0) x0 = xx; if (xx > x1) x1 = xx; if (y < y0) y0 = y; if (y > y1) y1 = y }
    if (x1 <= x0 || y1 <= y0) return c; const o = document.createElement('canvas'); o.width = x1 - x0 + 2; o.height = y1 - y0 + 2; o.getContext('2d').drawImage(c, x0, y0, o.width, o.height, 0, 0, o.width, o.height); return o;
  }
  async function prepPhoto(f) {
    const u = URL.createObjectURL(f); let im; try { im = await loadImg(u) } finally { URL.revokeObjectURL(u) }
    const a = hasAlpha(im); let src = a ? trimAlpha(im) : im;
    const maxH = a ? 1100 : 1000, s = Math.min(1, maxH / src.height, 800 / src.width), c = document.createElement('canvas');
    c.width = Math.round(src.width * s); c.height = Math.round(src.height * s); c.getContext('2d').drawImage(src, 0, 0, c.width, c.height);
    let url = a ? c.toDataURL('image/png') : c.toDataURL('image/jpeg', .88);
    if (a && url.length > 2800000) { const k = Math.sqrt(2600000 / url.length), c2 = document.createElement('canvas'); c2.width = Math.round(c.width * k); c2.height = Math.round(c.height * k); c2.getContext('2d').drawImage(c, 0, 0, c2.width, c2.height); url = c2.toDataURL('image/png') }
    return url;
  }
  async function photoObj(url) { if (!url) return null; try { const im = await loadImg(url); return { im, alpha: /^data:image\/png/.test(url) && hasAlpha(im) } } catch (e) { return null } }

  // ---------- UI ----------
  const css = `.pf-ov{position:fixed;inset:0;z-index:400;isolation:isolate;transform:translateZ(0);background:#081a2b;overflow-y:auto;-webkit-overflow-scrolling:touch;color:#fff;font-family:'IBM Plex Sans Thai',system-ui,sans-serif}
  .pf-in{max-width:460px;margin:0 auto;padding:22px 18px 40px;display:flex;flex-direction:column;gap:14px}
  .pf-in h3{margin:0;font-family:'Prompt',sans-serif;font-size:19px}
  .pf-in label{font-size:13.5px;opacity:.85;display:block;margin-bottom:6px}
  .pf-in input[type=text]{width:100%;box-sizing:border-box;border:0;border-radius:12px;padding:12px 14px;font:600 17px 'IBM Plex Sans Thai',sans-serif;background:#fff;color:#0d2236}
  .pf-ph{display:flex;gap:14px;align-items:center}
  .pf-th{width:96px;height:128px;border-radius:14px;background:repeating-conic-gradient(#2a3d52 0 25%,#1d2f42 0 50%) 0 0/16px 16px;display:grid;place-items:center;overflow:hidden;flex:0 0 auto;font-size:30px}
  .pf-th img{max-width:100%;max-height:100%}
  .pf-b{border:0;border-radius:12px;padding:12px 14px;font:700 15px 'IBM Plex Sans Thai',sans-serif;cursor:pointer;background:rgba(255,255,255,.14);color:#fff}
  .pf-b.ok{background:#14b8c4;color:#062033}.pf-b.gold{background:#ffd23f;color:#3a2a00}.pf-b.del{background:none;color:#ffb4b4;text-decoration:underline;padding:6px 0}
  .pf-row{display:flex;gap:10px}.pf-row>*{flex:1}
  .pf-hint{font-size:12.5px;line-height:1.55;opacity:.78;background:rgba(255,255,255,.06);border-radius:12px;padding:10px 12px}
  .pf-img{width:100%;border-radius:14px;box-shadow:0 10px 40px rgba(0,0,0,.5);display:block}
  .pf-cap{width:100%;box-sizing:border-box;min-height:150px;border-radius:12px;border:0;padding:10px 12px;font:14px 'IBM Plex Sans Thai',sans-serif;background:#0f2a40;color:#e8eef5}
  .pf-spin{display:inline-block;width:16px;height:16px;border-radius:50%;border:2px solid rgba(255,255,255,.3);border-top-color:#fff;animation:pfspin .8s linear infinite;vertical-align:middle;margin-right:6px}
  @keyframes pfspin{to{transform:rotate(1turn)}}
  .pf-seg{display:flex;background:rgba(255,255,255,.08);border-radius:12px;padding:4px;gap:4px}
  .pf-seg button{flex:1;border:0;border-radius:9px;padding:10px 6px;font:600 14.5px 'IBM Plex Sans Thai',sans-serif;background:none;color:#cfe0ef;cursor:pointer}
  .pf-seg button.on{background:#fff;color:#0b3d91;box-shadow:0 2px 6px rgba(0,0,0,.25)}
  .pf-seg button:disabled{opacity:.35;cursor:not-allowed}
  .pf-stage{position:relative;min-height:200px;display:grid;place-items:center}
  .pf-stage.busy .pf-img{opacity:.45;transition:opacity .15s}
  .pf-ld{opacity:.85}
  .pf-stage.adj .pf-cv{touch-action:none;cursor:grab;outline:3px dashed #ffd23f;outline-offset:3px;width:min(100%,38vh);margin:0 auto}
  .pf-stage.adj .pf-cv.land{width:100%}
  .pf-adj{display:flex;flex-direction:column;gap:10px;background:rgba(255,210,63,.08);border:1px solid rgba(255,210,63,.35);border-radius:14px;padding:12px}
  .pf-adj-h{font-size:13.5px;line-height:1.5}.pf-adj-h small{opacity:.7}
  .pf-zoom{display:flex;align-items:center;gap:10px;font-size:20px}.pf-zoom input{flex:1;accent-color:#ffd23f}`;
  const st = document.createElement('style'); st.textContent = css; document.head.appendChild(st);
  function toast(t) { const d = document.createElement('div'); d.textContent = t; d.style.cssText = 'position:fixed;left:50%;bottom:24px;transform:translateX(-50%);background:#0d2236;color:#fff;padding:10px 16px;border-radius:12px;z-index:500;font:600 14px IBM Plex Sans Thai,sans-serif;box-shadow:0 6px 20px rgba(0,0,0,.3);max-width:90vw;text-align:center'; document.body.appendChild(d); setTimeout(() => d.remove(), 2800) }

  function shell() {
    const ov = document.createElement('div'); ov.className = 'pf-ov'; document.body.appendChild(ov); document.body.style.overflow = 'hidden';
    const close = () => { ov.remove(); document.body.style.overflow = ''; listeners.forEach(f => f()) };
    return [ov, close];
  }
  const listeners = [];
  const prefix = i => (i.g === 'F' ? 'ด.ญ.' : 'ด.ช.') + i.disp;

  // ---- profile information (class, profile photo, poster photo) with explicit save ----
  async function editProfile(name, after) {
    fonts();
    const [ov, close] = shell();
    ov.innerHTML = `<div class="pf-in"><h3>👤 ข้อมูลโปรไฟล์</h3><div><span class="pf-spin"></span>กำลังโหลด…</div><button class="pf-b x">ปิด</button></div>`;
    ov.querySelector('.x').onclick = close;
    await ready;
    const info0 = gather(name), saved = await postOf(name);
    let cls = clsOf(name), post = saved, dirty = false;
    const prof = () => (window.Photos && Photos.get && Photos.get(name)) || null;
    const draw = () => {
      const pp = prof();
      ov.innerHTML = `<div class="pf-in"><h3>👤 ข้อมูลโปรไฟล์<br><span style="font-size:15px;opacity:.85">${esc(prefix(info0))} · ${esc(info0.catL)}</span></h3>
        <div><label>① รูปโปรไฟล์ในแอป <small style="opacity:.7">(รูปหน้าตรง แสดงข้างชื่อทั่วแอป)</small></label><div class="pf-ph"><div class="pf-th" style="width:96px;height:96px;border-radius:50%">${pp ? `<img src="${pp}" alt="" style="width:100%;height:100%;object-fit:cover">` : '🙂'}</div>
          <div style="flex:1"><button class="pf-b gold" id="pf-prof" style="width:100%">${pp ? 'เปลี่ยนรูปโปรไฟล์' : 'เพิ่มรูปโปรไฟล์'}</button></div></div></div>
        <div><label>ชั้นเรียน (เว้นว่างได้ ถ้าไม่ต้องการแสดง)</label><input type="text" id="pf-cls" maxlength="16" placeholder="เช่น ป.5/1" value="${esc(cls)}"></div>
        <div><label>② รูปสำหรับโพสต์/ใบประกาศ <small style="opacity:.7">(แยกจากรูปโปรไฟล์ ใช้ได้ทั้งแบบเต็มตัวและวงกลม)</small></label><div class="pf-ph"><div class="pf-th">${post ? `<img src="${post}" alt="">` : '🧒'}</div>
          <div style="display:flex;flex-direction:column;gap:6px;flex:1"><button class="pf-b gold" id="pf-pick">${post ? 'เปลี่ยนรูป' : 'เลือกรูป'}</button>${pp && post !== pp ? '<button class="pf-b" id="pf-use" style="background:#1e3a5f;color:#fff">↑ ใช้รูปโปรไฟล์ข้างบน</button>' : ''}${post ? '<button class="pf-b del" id="pf-del">ลบรูปนี้</button>' : ''}</div></div></div>
        <div class="pf-hint">✨ <b>สวยที่สุด:</b> รูปตัดพื้นหลังแล้ว (PNG พื้นใส)<br>iPhone: เปิดรูปในแอปรูปภาพ → กดค้างที่ตัวน้องจนมีขอบเรืองแสง → <b>แชร์ → บันทึกภาพ</b> แล้วกลับมาเลือกรูปนั้น<br>รูปธรรมดาก็ใช้ได้ · ถ้ายังไม่มีรูปข้อ ② โพสต์จะใช้รูปโปรไฟล์ในแอปไปก่อน<br>ข้อมูลเป็นของชมรม ใครก็แก้ให้กันได้ · บันทึกแล้วทุกเครื่องเห็น</div>
        <div class="pf-row"><button class="pf-b x">ยกเลิก</button><button class="pf-b ok" id="pf-save">💾 บันทึก</button></div></div>`;
      const ci = ov.querySelector('#pf-cls'); ci.oninput = () => { cls = ci.value; dirty = true };
      ov.querySelector('.x').onclick = () => { if (dirty && !confirmLeave()) return; close() };
      ov.querySelector('#pf-prof').onclick = () => { cls = ci.value; if (window.Photos) Photos.editPhoto(name) };
      ov.querySelector('#pf-pick').onclick = async () => { cls = ci.value; const f = await pickFile(); if (!f) return; const b = ov.querySelector('#pf-pick'); b.disabled = true; b.innerHTML = '<span class="pf-spin"></span>กำลังเตรียมรูป';
        try { post = await prepPhoto(f); dirty = true } catch (e) { toast('เปิดรูปนี้ไม่ได้ ลองรูปอื่น (JPG/PNG)') } draw() };
      const u = ov.querySelector('#pf-use'); if (u) u.onclick = () => { cls = ci.value; post = prof(); dirty = true; draw() };
      const d = ov.querySelector('#pf-del'); if (d) d.onclick = () => { cls = ci.value; post = null; dirty = true; draw() };
      ov.querySelector('#pf-save').onclick = async () => {
        cls = ci.value; const b = ov.querySelector('#pf-save'); b.disabled = true; b.innerHTML = '<span class="pf-spin"></span>กำลังบันทึก';
        let okAll = true;
        okAll = (await saveCls(name, cls)) && okAll;
        if (post !== saved) okAll = (await savePost(name, post)) && okAll;
        toast(okAll || !cloud ? '✓ บันทึกข้อมูลโปรไฟล์แล้ว' : '⚠️ บันทึกไว้ในเครื่องนี้ ยังไม่ขึ้นระบบ ลองใหม่ภายหลัง');
        close(); if (after) after();
      };
    };
    const confirmLeave = () => confirm('ยังไม่ได้บันทึก ต้องการปิดหรือไม่?');
    // refresh the profile-photo thumbnail after the crop dialog saves
    if (window.Photos) Photos.onChange(() => { if (document.body.contains(ov)) draw() });
    draw();
  }

  // ---- poster: rendered straight away, like the old certificate ----
  async function showPost(name, want) {
    fonts();
    const [ov, close] = shell();
    ov.innerHTML = `<div class="pf-in"><h3>🎉 แชร์ความยินดี</h3><div><span class="pf-spin"></span>กำลังสร้างภาพ…</div><button class="pf-b x">ปิด</button></div>`;
    let closed = false; ov.querySelector('.x').onclick = () => { closed = true; close() };
    await ready;
    const info = gather(name), ph = await photoObj(await postOf(name)), cap0 = { v: null };
    const hasFull = !!ph, hasMed = info.medals.length > 0, hasPart = info.part.length > 0;
    const o = Object.assign(optsOf(name), want ? { style: want } : {});
    let layout = hasFull ? (o.layout === 'center' ? 'center' : 'full') : 'center';
    let only = hasMed && hasPart && o.only === 'medal' ? 'medal' : 'all', style = ['B', 'C'].includes(o.style) ? o.style : 'A';
    const crops = Object.assign({}, o.c || {});
    const vkey = () => style + (layout === 'full' && hasFull ? 'f' : 'c');
    const hasImg = () => hasFull || !!(window.Photos && Photos.get && Photos.get(name));
    const cur = () => crops[vkey()] || [1, 0, 0];
    const persist = () => saveOpts(name, { layout, only, style, c: crops });
    let url = null, file = null, adjusting = false, busy = false, pending = false, blobT = null, saveT = null, slot = null;
    const seg = (id, items, cv) => `<div class="pf-seg" id="${id}">${items.map(([v, l, dis]) => `<button data-v="${v}" class="${v === cv ? 'on' : ''}" ${dis ? 'disabled' : ''}>${l}</button>`).join('')}</div>`;
    const miss = [!info.cls && 'ชั้นเรียน', !hasFull && 'รูปสำหรับโพสต์'].filter(Boolean);
    ov.innerHTML = `<div class="pf-in"><h3>📣 ${esc(prefix(info))}</h3>
      ${seg('pf-sty', [['A', 'A · สดใส'], ['B', 'B · เข้ม'], ['C', 'C · ใบประกาศ']], style)}
      ${seg('pf-lay', [['full', '🧍 รูปเต็มตัว', !hasFull], ['center', '⭕ รูปวงกลม']], layout)}
      ${hasMed && hasPart ? seg('pf-only', [['all', 'ทุกรายการ'], ['medal', 'เฉพาะที่ได้เหรียญ']], only) : ''}
      <div class="pf-stage"><canvas class="pf-img pf-cv" width="1080" height="1350"></canvas><img class="pf-img pf-pic" alt="" style="display:none"><div class="pf-ld" style="position:absolute"><span class="pf-spin"></span>กำลังสร้างภาพ…</div></div>
      <div class="pf-adj" style="display:none"><div class="pf-adj-h">✋ ลากรูปเพื่อเลื่อน · ปรับขนาดด้วยแถบด้านล่าง<br><small>ค่าที่ปรับจะจำแยกตามแบบโพสต์</small></div>
        <div class="pf-zoom"><span>－</span><input type="range" id="pf-z" min="0.5" max="3" step="0.01"><span>＋</span></div>
        <div class="pf-row"><button class="pf-b" id="pf-reset">↺ รีเซ็ต</button><button class="pf-b ok" id="pf-done">✓ เสร็จ</button></div></div>
      <button class="pf-b" id="pf-adjbtn">✂️ ปรับตำแหน่ง/ขนาดรูปในแบบนี้</button>
      ${miss.length ? `<div class="pf-hint">💡 ยังไม่มี${miss.join('และ')} · เพิ่มได้ที่ <b>👤 ข้อมูลโปรไฟล์</b>${!hasFull ? ' (ตอนนี้ใช้รูปโปรไฟล์ในแอปแทน)' : ''}</div>` : ''}
      <div class="pf-row" id="pf-act"></div>
      <div><label>ข้อความสำหรับโพสต์</label><textarea class="pf-cap" id="pf-cap"></textarea></div>
      <button class="pf-b" id="pf-copy">📋 คัดลอกข้อความ</button>
      <div class="pf-hint">ขั้นตอนโพสต์: คัดลอกข้อความ → แชร์รูปเข้า Facebook → วางข้อความ</div>
      <div class="pf-row"><button class="pf-b" id="pf-edit">👤 ข้อมูลโปรไฟล์</button><button class="pf-b x">ปิด</button></div></div>`;
    const stage = ov.querySelector('.pf-stage'), cv = ov.querySelector('.pf-cv'), pic = ov.querySelector('.pf-pic'), act = ov.querySelector('#pf-act'), capEl = ov.querySelector('#pf-cap');
    const adjBox = ov.querySelector('.pf-adj'), adjBtn = ov.querySelector('#pf-adjbtn'), zEl = ov.querySelector('#pf-z');
    function showPic(on) { pic.style.display = on ? '' : 'none'; cv.style.display = on ? 'none' : '' }
    async function makeBlob(c) {
      const blob = await new Promise(r => c.toBlob(r, 'image/jpeg', .92)); if (closed) return;
      if (url) URL.revokeObjectURL(url); url = URL.createObjectURL(blob);
      file = new File([blob], `SSC-${style === 'C' ? 'ใบประกาศ' : 'ยินดี'}-${info.disp.split(' ')[0]}.jpg`, { type: 'image/jpeg' });
      pic.src = url; if (!adjusting) showPic(true);
      const canShare = !!(navigator.canShare && navigator.canShare({ files: [file] }));
      act.innerHTML = `${canShare ? '<button class="pf-b ok" id="pf-sh">แชร์รูป</button>' : ''}<a class="pf-b ${canShare ? '' : 'ok'}" style="text-align:center;text-decoration:none" href="${url}" download="${file.name}">ดาวน์โหลด</a>`;
      const sh = act.querySelector('#pf-sh'); if (sh) sh.onclick = async () => { try { await navigator.clipboard.writeText(capEl.value) } catch (e) { } navigator.share({ files: [file] }).catch(() => { }) };
    }
    async function draw() {
      if (busy) { pending = true; return } busy = true;
      try {
        do {
          pending = false;
          const inf = only === 'medal' ? Object.assign({}, info, { part: [] }) : info;
          const c = await ({ A: render, B: renderB, C: renderC }[style])(info, ph, { layout, only, crop: cur() });
          if (cv.width !== c.width || cv.height !== c.height) { cv.width = c.width; cv.height = c.height } cv.classList.toggle('land', c.width > c.height);
          slot = SLOT; if (closed) return;
          cv.getContext('2d').drawImage(c, 0, 0); const ld = stage.querySelector('.pf-ld'); if (ld) ld.remove();
          if (!adjusting) showPic(false);
          clearTimeout(blobT); blobT = setTimeout(() => makeBlob(c), adjusting ? 500 : 0);
          if (cap0.v === null || capEl.value === cap0.v) { cap0.v = caption(inf); capEl.value = cap0.v }
        } while (pending && !closed);
      } finally { busy = false }
      adjBtn.style.display = hasImg() && !adjusting ? '' : 'none';
    }
    const changed = () => { draw(); clearTimeout(saveT); saveT = setTimeout(persist, 700) };
    const setCrop = (z, dx, dy) => { crops[vkey()] = [Math.round(z * 100) / 100, Math.round(dx * 1000) / 1000, Math.round(dy * 1000) / 1000]; changed() };
    // adjust mode
    function setAdjust(on) { adjusting = on; adjBox.style.display = on ? '' : 'none'; adjBtn.style.display = on || !hasImg() ? 'none' : ''; stage.classList.toggle('adj', on); showPic(!on && !!url); zEl.value = cur()[0]; if (on) setTimeout(() => stage.scrollIntoView({ behavior: 'smooth', block: 'start' }), 30) }
    adjBtn.onclick = () => setAdjust(true);
    ov.querySelector('#pf-done').onclick = () => { setAdjust(false); clearTimeout(saveT); persist(); draw() };
    ov.querySelector('#pf-reset').onclick = () => { delete crops[vkey()]; zEl.value = 1; changed() };
    zEl.oninput = () => { const [, dx, dy] = cur(); setCrop(+zEl.value, dx, dy) };
    const pts = new Map(); let pinch = null;
    cv.addEventListener('pointerdown', e => { if (!adjusting) return; cv.setPointerCapture(e.pointerId); pts.set(e.pointerId, { x: e.clientX, y: e.clientY }) });
    cv.addEventListener('pointermove', e => {
      if (!adjusting || !pts.has(e.pointerId) || !slot) return;
      const p0 = pts.get(e.pointerId), k = cv.width / cv.getBoundingClientRect().width; pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pts.size === 2) { const [a, b] = [...pts.values()], d = Math.hypot(a.x - b.x, a.y - b.y); if (pinch) { const [, dx, dy] = cur(); const z = Math.max(.5, Math.min(3, pinch.z * d / pinch.d)); zEl.value = z; setCrop(z, dx, dy) } else pinch = { d, z: cur()[0] }; return }
      const [z, dx, dy] = cur(); setCrop(z, dx + (e.clientX - p0.x) * k / slot.w, dy + (e.clientY - p0.y) * k / slot.h);
    });
    const up = e => { pts.delete(e.pointerId); if (pts.size < 2) pinch = null };
    cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
    const bindSeg = (id, set) => { const el = ov.querySelector('#' + id); if (!el) return; el.querySelectorAll('button').forEach(b => b.onclick = () => {
      if (b.disabled || b.classList.contains('on')) return; el.querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b)); set(b.dataset.v); zEl.value = cur()[0]; persist(); draw() }) };
    bindSeg('pf-sty', v => style = v); bindSeg('pf-lay', v => layout = v); bindSeg('pf-only', v => only = v);
    const done = () => { closed = true; clearTimeout(saveT); if (url) URL.revokeObjectURL(url); close() };
    ov.querySelectorAll('.x').forEach(b => b.onclick = () => { if (saveT) persist(); done() });
    ov.querySelector('#pf-edit').onclick = () => { done(); editProfile(name, () => showPost(name)) };
    ov.querySelector('#pf-copy').onclick = async () => { try { await navigator.clipboard.writeText(capEl.value); toast('✓ คัดลอกข้อความแล้ว') } catch (e) { capEl.select(); document.execCommand('copy'); toast('✓ คัดลอกแล้ว') } };
    draw();
  }

  document.addEventListener('click', e => {
    const b = e.target.closest('[data-post]'), p = e.target.closest('[data-profile]'); if (!b && !p) return;
    e.preventDefault(); e.stopPropagation(); b ? showPost(b.dataset.post) : editProfile(p.dataset.profile);
  }, true);

  // ---- certificate info (same on every page) + one "share" button that opens a small menu ----
  function certInfo(n) {
    const EV = DATA.events, R = DATA.races, P = DATA.meet.poster || {}, RU = DATA.rules || {};
    const ind = R.filter(r => r.name === n && !EV[r.ev].relay);
    const e0 = EV[(ind.find(r => !/ขึ้นไป/.test(EV[r.ev].age)) || ind[0]).ev], g = e0.g, cat = g + '|' + e0.age;
    const sc = (DATA.stand || {})[cat] || {}, me = (sc.our || {})[nrm(n)] || {};
    const med = [0, 0, 0]; ind.forEach(r => { if (r.res && r.res.lv != null) med[r.res.lv]++ });
    const MEDE = ['🥇', '🥈', '🥉'], catL = `${G[g]} ${ageL(e0.age)}`;
    const best = ind.filter(r => r.res && r.res.pl).sort((x, y) => (x.res.lv ?? 9) - (y.res.lv ?? 9) || x.res.pl / x.res.nfin - y.res.pl / y.res.nfin);
    return { name: n, g, catL, catShort: ageL(e0.age), meet: DATA.meet.name, dates: P.dates || '', med, pts: me.p || 0, rk: me.rk, tz: RU.tz || 6,
      prov: !!(sc.nev && sc.done < sc.nev), logo: 'logo.png', cert: DATA.meet.cert || {},
      results: best.slice(0, 6).map(r => { const e = EV[r.ev]; return { ev: `${e.dist}ม. ${e.stroke}`, time: r.res.f, place: `ที่ ${r.res.pl}/${r.res.nfin}`, medal: r.res.lv != null ? MEDE[r.res.lv] : '' } }) };
  }
  function shareMenu(name, style) { return showPost(name, style) }
  document.addEventListener('click', e => { const b = e.target.closest('[data-share]'); if (!b) return; e.preventDefault(); e.stopPropagation(); shareMenu(b.dataset.share) }, true);
  window.Post = { fonts, certInfo, shareMenu, postOf, renderB, renderC, open: showPost, showPost, editProfile, render, gather, caption, cls: clsOf, ready, onChange: f => listeners.push(f), _photo: photoObj };
})();
