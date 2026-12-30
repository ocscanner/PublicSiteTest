/* ============================================================
   OC SCANNER — breaking news banner (every page)

   Staff put the banner and extra ticker lines up in the Command
   Center (Breaking news). This reads them from /breaking.json,
   shows the banner under the nav, and hands the lines to ticker.js
   through window.OCSBreaking. Checks again every minute while the
   page is open, and as soon as a visitor returns to the tab.

   Notices and warnings can be closed; they come back if staff change
   them. Emergencies can't be closed. If a check fails, the page keeps
   what it shows for up to 10 minutes, then takes it down.
   ============================================================ */
(function () {
  "use strict";
  if (!window.fetch || !window.Promise) return;

  var CHECK_MS = 60 * 1000, KEEP_MS = 10 * 60 * 1000;
  var LABELS = { EMERGENCY: 'Emergency', WARNING: 'Warning', INFO: 'Notice' };
  var CLOSED_KEY = 'ocs_banner_closed';
  var bar = document.querySelector('header.bar');
  var box = null, shown = '', goodAt = 0, checkedAt = 0, busy = false, listeners = [], closedNow = '';
  var current = { banner: null, ticker: [] };

  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }
  function closedId() {
    try { return localStorage.getItem(CLOSED_KEY) || closedNow; } catch (e) { return closedNow; }
  }
  function idOf(b) { return b.level + '|' + b.updatedAt + '|' + b.headline; }

  function drawBanner() {
    var b = current.banner;
    var canClose = !!b && b.level !== 'EMERGENCY';
    if (!bar || (b && canClose && closedId() === idOf(b))) b = null;
    var sig = b ? JSON.stringify(b) : '';
    if (sig === shown) return;
    shown = sig;
    if (box) { box.parentNode.removeChild(box); box = null; }
    if (!b) return;

    box = el('section', 'bnr bnr-' + b.level.toLowerCase());
    box.setAttribute('aria-label', LABELS[b.level] || 'Notice');
    var inner = el('div', 'wrap bnr-inner');
    // the live region is filled after it is on the page, so screen readers announce it
    var msg = el('div', 'bnr-msg');
    msg.setAttribute('role', b.level === 'EMERGENCY' ? 'alert' : 'status');
    inner.appendChild(msg);
    if (canClose) {
      var x = el('button', 'bnr-close', '\u00d7');
      x.type = 'button';
      x.setAttribute('aria-label', 'Close this notice');
      x.addEventListener('click', function () {
        closedNow = idOf(b);
        try { localStorage.setItem(CLOSED_KEY, closedNow); } catch (e) {}
        drawBanner();
      });
      inner.appendChild(x);
    }
    box.appendChild(inner);
    bar.parentNode.insertBefore(box, bar.nextSibling);

    msg.appendChild(el('span', 'bnr-tag', LABELS[b.level] || 'Notice'));
    msg.appendChild(el('strong', 'bnr-head', b.headline));
    if (b.body) msg.appendChild(el('p', 'bnr-body', b.body));
    if (b.url) {
      var a = el('a', 'bnr-link', 'Read more');
      a.href = b.url;
      if (/^https:/i.test(b.url)) { a.target = '_blank'; a.rel = 'noopener'; }
      msg.appendChild(a);
    }
  }

  function apply(data) {
    current = data;
    drawBanner();
    listeners.forEach(function (fn) { fn(current.ticker); });
  }

  function check() {
    if (busy) return;
    busy = true;
    checkedAt = Date.now();
    var ctl = window.AbortController ? new AbortController() : null;
    var timer = setTimeout(function () { if (ctl) ctl.abort(); }, 9000);
    fetch('/breaking.json', ctl ? { signal: ctl.signal } : {}).then(function (r) {
      if (!r.ok) throw new Error('breaking ' + r.status);
      return r.json();
    }).then(function (d) {
      if (!d || !('banner' in d) || !Array.isArray(d.ticker)) throw new Error('breaking: unexpected answer');
      goodAt = Date.now();
      // Keep optional correctionNote and correctedAt on the original line so both
      // new and old API answers work without creating a separate ticker item.
      apply({ banner: d.banner, ticker: d.ticker });
    }).catch(function () {
      if (goodAt && Date.now() - goodAt > KEEP_MS) { goodAt = 0; apply({ banner: null, ticker: [] }); }
    }).then(function () { clearTimeout(timer); busy = false; });
  }

  window.OCSBreaking = {
    lines: function () { return current.ticker; },
    onChange: function (fn) { listeners.push(fn); }
  };

  check();
  setInterval(function () { if (!document.hidden) check(); }, CHECK_MS);
  document.addEventListener('visibilitychange', function () {
    if (!document.hidden && Date.now() - checkedAt > 15000) check();
  });
})();
