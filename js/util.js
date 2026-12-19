// Small helpers shared by every file. Values from the sheet are always set as text, never as HTML.
(function () {
  const FM = (window.FM = window.FM || {});

  // h('div', {class: 'x', onclick: fn}, child, 'text', [more]) builds DOM safely.
  FM.h = function h(tag, attrs, ...kids) {
    const isSvg = tag === 'svg' || tag === 'path' || tag === 'circle' || tag === 'rect';
    const el = isSvg ? document.createElementNS('http://www.w3.org/2000/svg', tag) : document.createElement(tag);
    if (attrs) {
      for (const [k, v] of Object.entries(attrs)) {
        if (v == null || v === false) continue;
        if (k === 'class') el.setAttribute('class', v);
        else if (k === 'text') el.textContent = v;
        else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
        else if (k === 'style') for (const [sk, sv] of Object.entries(v)) el.style.setProperty(sk, sv);
        else if (k === 'dataset') Object.assign(el.dataset, v);
        else if (k === 'value' && !isSvg) el.value = v;
        else if (v === true) el.setAttribute(k, '');
        else el.setAttribute(k, String(v));
      }
    }
    for (const kid of kids.flat(Infinity)) {
      if (kid == null || kid === false) continue;
      el.append(kid instanceof Node ? kid : document.createTextNode(String(kid)));
    }
    return el;
  };

  const usd2 = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });
  const usd0 = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0, minimumFractionDigits: 0 });
  const clean = (n) => (Number.isFinite(n) ? n : 0) || 0; // also turns -0 into 0

  FM.money = (n) => usd2.format(clean(Math.round(clean(n) * 100) / 100));
  // Whole dollars for tiles and totals; millions get two decimals.
  FM.money0 = (n) => {
    n = clean(n);
    const a = Math.abs(n);
    if (a >= 1e6) return (n < 0 ? '-' : '') + '$' + (a / 1e6).toFixed(2) + 'M';
    return usd0.format(clean(Math.round(n)));
  };
  // Signed amount for transactions: income shows a plus.
  FM.moneySigned = (n) => (clean(n) > 0 ? '+' : '') + FM.money(n);

  FM.num = (v) => {
    if (typeof v === 'number') return Number.isFinite(v) ? v : 0;
    if (v == null || v === '') return 0;
    let s = String(v).trim();
    let neg = false;
    if (/^\(.*\)$/.test(s)) { neg = true; s = s.slice(1, -1); }
    const n = parseFloat(s.replace(/[$,\s]/g, ''));
    if (!Number.isFinite(n)) return 0;
    return neg ? -n : n;
  };
  FM.numOrNull = (v) => (v == null || v === '' ? null : FM.num(v));

  // Google Sheets date serials count days from 1899-12-30.
  FM.serialToDate = (s) => {
    const d = new Date(Math.round((s - 25569) * 86400000));
    return new Date(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
  };
  FM.dateToSerial = (d) => Math.round((Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86400000) + 25569);
  FM.toDate = (v) => {
    if (v == null || v === '') return null;
    if (typeof v === 'number') return v > 1000 ? FM.serialToDate(v) : null;
    const s = String(v).trim();
    let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
    if (m) return new Date(+m[1], +m[2] - 1, +m[3]);
    m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2,4})/);
    if (m) { let y = +m[3]; if (y < 100) y += 2000; return new Date(y, +m[1] - 1, +m[2]); }
    m = s.match(/^([A-Za-z]{3})[a-z]*\.?\s+(\d{4})$/); // "Dec 2026"
    if (m) { const i = 'janfebmaraprmayjunjulaugsepoctnovdec'.indexOf(m[1].toLowerCase()); if (i >= 0) return new Date(+m[2], i / 3, 1); }
    const d = new Date(s);
    return isNaN(d) ? null : new Date(d.getFullYear(), d.getMonth(), d.getDate());
  };
  FM.pad = (n) => String(n).padStart(2, '0');
  FM.dayKey = (d) => d.getFullYear() + '-' + FM.pad(d.getMonth() + 1) + '-' + FM.pad(d.getDate());
  FM.monthKey = (d) => d.getFullYear() + '-' + FM.pad(d.getMonth() + 1);
  FM.monthStart = (key) => { const [y, m] = key.split('-').map(Number); return new Date(y, m - 1, 1); };
  FM.addMonths = (key, n) => { const d = FM.monthStart(key); return FM.monthKey(new Date(d.getFullYear(), d.getMonth() + n, 1)); };
  FM.daysInMonth = (key) => { const d = FM.monthStart(key); return new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate(); };
  FM.monthLabel = (key) => FM.monthStart(key).toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
  FM.monthName = (key) => FM.monthStart(key).toLocaleDateString('en-US', { month: 'long' });
  FM.monthShort = (key) => FM.monthStart(key).toLocaleDateString('en-US', { month: 'short' });
  FM.shortDate = (d) => (d ? d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) : '');
  FM.dayHeading = (d, today) => {
    const diff = Math.round((new Date(today.getFullYear(), today.getMonth(), today.getDate()) - d) / 86400000);
    if (diff === 0) return 'Today';
    if (diff === 1) return 'Yesterday';
    return d.toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric' });
  };
  FM.ago = (ms) => {
    const s = Math.max(0, Math.round((Date.now() - ms) / 1000));
    if (s < 60) return 'just now';
    const m = Math.round(s / 60);
    if (m < 60) return m + ' min ago';
    const h = Math.round(m / 60);
    if (h < 24) return h + (h === 1 ? ' hour ago' : ' hours ago');
    const d = Math.round(h / 24);
    return d + (d === 1 ? ' day ago' : ' days ago');
  };

  // 0 -> A, 25 -> Z, 26 -> AA
  FM.colLetter = (i) => {
    let n = i + 1, s = '';
    while (n > 0) { const r = (n - 1) % 26; s = String.fromCharCode(65 + r) + s; n = Math.floor((n - 1) / 26); }
    return s;
  };

  // Reads a header row into {col(name) -> index}. Matching ignores case and extra spaces.
  FM.table = (rows) => {
    const hdr = (rows && rows[0]) || [];
    const map = {};
    hdr.forEach((v, i) => { const k = String(v || '').trim().toLowerCase(); if (k && !(k in map)) map[k] = i; });
    return {
      rows: (rows || []).slice(1),
      has: (name) => name.toLowerCase() in map,
      idx: (name) => (name.toLowerCase() in map ? map[name.toLowerCase()] : -1),
      get: (row, name) => { const i = map[name.toLowerCase()]; return i == null ? '' : (row[i] == null ? '' : row[i]); }
    };
  };

  FM.store = {
    get(key, fallback) { try { const v = localStorage.getItem(key); return v == null ? fallback : JSON.parse(v); } catch (e) { return fallback; } },
    set(key, value) { try { localStorage.setItem(key, JSON.stringify(value)); return true; } catch (e) { return false; } },
    del(key) { try { localStorage.removeItem(key); } catch (e) { /* ignore */ } }
  };

  let toastTimer = null;
  FM.toast = (msg, opts) => {
    const el = document.getElementById('toast');
    if (!el) return;
    el.textContent = msg;
    el.classList.toggle('is-error', !!(opts && opts.error));
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('show'), (opts && opts.ms) || 2600);
  };

  FM.randomString = (len) => {
    const a = new Uint8Array(len || 24);
    crypto.getRandomValues(a);
    return Array.from(a, (b) => b.toString(16).padStart(2, '0')).join('');
  };
})();
