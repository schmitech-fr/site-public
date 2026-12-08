// Static krow demo: serve htmx fragments from the snapshot, keep everything read-only.
(function () {
  var D = window.KROW_DEMO || { pages: {}, fragments: {} };
  var me = document.currentScript && document.currentScript.src;
  var root = me ? me.replace(/_demo\/shim\.js.*$/, '') : './';

  function badge(flash) {
    var b = document.getElementById('krow-demo-badge');
    if (!b) {
      b = document.createElement('div');
      b.id = 'krow-demo-badge';
      b.textContent = document.documentElement.lang === 'fr' ? 'Démo · lecture seule' : 'Demo · read-only';
      b.style.cssText = 'position:fixed;right:14px;bottom:14px;z-index:99999;font:600 12px/1 system-ui,sans-serif;padding:8px 12px;border-radius:999px;background:#1a1c22;color:#fff;opacity:.85;transition:transform .15s';
      (document.body || document.documentElement).appendChild(b);
    }
    if (flash) { b.style.transform = 'scale(1.15)'; setTimeout(function () { b.style.transform = ''; }, 180); }
  }
  document.addEventListener('DOMContentLoaded', function () { badge(false); });

  function key(path, params) {
    var q = new URLSearchParams();
    if (params) Object.keys(params).forEach(function (k) { [].concat(params[k]).forEach(function (v) { q.append(k, v); }); });
    var u = new URL(path, 'http://x');
    q.forEach(function (v, k) { if (!u.searchParams.has(k)) u.searchParams.append(k, v); });
    var s = u.searchParams.toString();
    return u.pathname + (s ? '?' + s : '');
  }

  document.addEventListener('htmx:configRequest', function (e) {
    var d = e.detail;
    if ((d.verb || 'get').toLowerCase() !== 'get') { e.preventDefault(); badge(true); return; }
    var k = key(d.path, d.parameters);
    var f = D.fragments[k] || D.fragments[new URL(d.path, 'http://x').pathname + new URL(d.path, 'http://x').search] || D.fragments[new URL(d.path, 'http://x').pathname];
    if (!f) { e.preventDefault(); return; }
    d.path = root + f;
    d.parameters = {};
    if (d.headers) d.headers = {};
  });
  document.addEventListener('htmx:beforeHistoryUpdate', function (e) { e.preventDefault && e.preventDefault(); });

  document.addEventListener('click', function (e) {
    var a = e.target.closest && e.target.closest('a[href="#"]');
    if (a && !a.hasAttribute('hx-get')) { e.preventDefault(); badge(true); }
  }, true);

  document.addEventListener('submit', function (e) {
    var f = e.target;
    if ([].some.call(f.attributes, function (a) { return a.name.indexOf('hx-') === 0; })) return;
    e.preventDefault();
    if ((f.method || 'get').toLowerCase() === 'get') {
      var u = new URL(f.getAttribute('action') || location.pathname, 'http://x');
      var k = key(u.pathname, Object.fromEntries(new FormData(f)));
      if (D.pages[k]) { location.href = root + D.pages[k]; return; }
    }
    badge(true);
  }, true);

  var realFetch = window.fetch;
  window.fetch = function (input, init) {
    var m = ((init && init.method) || (input && input.method) || 'GET').toUpperCase();
    if (m !== 'GET') { badge(true); return Promise.reject(new Error('read-only demo')); }
    return realFetch.apply(this, arguments);
  };
  window.EventSource = function () { this.readyState = 2; };
  window.EventSource.prototype = { close: function () {}, addEventListener: function () {}, removeEventListener: function () {} };
})();
