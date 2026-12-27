/*! 0xVeryBigOrange cross-project nav · https://0xverybigorange.github.io/
 * One registry for every project site. To add a project: append one entry to PROJECTS below, push this repo.
 * Usage on any site: <script src="https://0xverybigorange.github.io/nav.js" defer></script>
 * Optional attributes on the script tag:
 *   data-pos="br|bl|tr|tl"   corner for the floating button (default br)
 *   data-x="16" data-y="16"  offsets in px from that corner (desktop)
 *   data-mx / data-my         offsets on phones (<=640px wide, or touch landscape <=500px tall); default = data-x / data-y
 *   data-mpos="br|bl|tr|tl"  corner on phones (default = data-pos)
 *   data-compact="1"          icon-only button; data-mcompact="1|0" overrides on phones
 *   data-nobutton="1"         no floating button (hub page / site has its own trigger: call OBONav.open())
 */
(function () {
  'use strict';
  if (window.OBONav) return;
  var HUB = 'https://0xverybigorange.github.io/';
  var X_URL = 'https://x.com/0xVeryBigOrange';
  var GROUPS = [
    { id: 'trade', zh: '交易与策略', en: 'Trading & Strategy' },
    { id: 'track', zh: '数据追踪', en: 'Trackers' },
    { id: 'fun', zh: '游戏与娱乐', en: 'Games & Fun' },
    { id: 'life', zh: '健康生活', en: 'Health & Life' }
  ];
  var PROJECTS = [
    { id: 'aoying-strategy', g: 'trade', icon: '🦅', url: HUB + 'aoying-strategy/',
      zh: ['熬鹰策略拆解', '币安带单实盘复盘：指标、推文与利润来源'],
      en: ['Aoying Strategy', 'Deep dive into a Binance copy-trader: signals, posts, PnL'] },
    { id: 'cta-factors', g: 'trade', icon: '📊', url: HUB + 'cta-factors/',
      zh: ['CTA 多因子看板', '加密 + 美股多周期因子多空信号'],
      en: ['CTA Factor Board', 'Multi-timeframe factor signals for crypto & US stocks'] },
    { id: 'us-option-strategy', g: 'trade', icon: '🎯', url: HUB + 'us-option-strategy/',
      zh: ['美股 Sell Put 策略', 'Sell Put 抄底排行榜，每小时更新'],
      en: ['US Sell Put Picks', 'Hourly-ranked cash-secured put ideas'] },
    { id: 'earn-rates', g: 'trade', icon: '💰', url: HUB + 'earn-rates/',
      zh: ['活期理财对比', '各大交易所活期收益实时对比'],
      en: ['Exchange Earn Rates', 'Flexible savings APY across exchanges'] },
    { id: 'btc-battle', g: 'track', icon: '⚔️', url: HUB + 'btc-battle/',
      zh: ['Crypto War 多空战场', '实时盘口多空对决动画'],
      en: ['Crypto War', 'Live order-flow battle: bulls vs bears'] },
    { id: 'btc-crashes', g: 'track', icon: '💥', url: HUB + 'btc-crashes/',
      zh: ['比特币崩盘史', '完整记录BTC每次重大崩盘：数据与复盘'],
      en: ['Bitcoin Crash History', 'Complete record of every major BTC crash with data & analysis'] },
    { id: 'tesla-spacex-merger', g: 'track', icon: '🚀', url: HUB + 'tesla-spacex-merger/',
      zh: ['Tesla × SpaceX 合并追踪', '新闻进展、马斯克发言、TSLA 影响'],
      en: ['Tesla × SpaceX Merger', 'News, Musk posts and TSLA impact'] },
    { id: 'gta6-web', g: 'fun', icon: '🎮', url: HUB + 'gta6-web/',
      zh: ['Vice Chain 3D', 'GTA6 风格浏览器 3D 开放世界'],
      en: ['Vice Chain 3D', 'GTA6-style 3D open world in the browser'] },
    { id: 'crypto-temple', g: 'fun', icon: '🛕', url: 'https://crypto-temple-jaem.onrender.com/', slow: 1,
      zh: ['币圈祈福寺', '多人在线 3D 寺庙：上香、供奉仓位牌'],
      en: ['Crypto Temple', 'Multiplayer 3D temple: incense & position vows'] },
    { id: 'orange-omens', g: 'fun', icon: '🔮', url: 'https://keymint-1106.onrender.com/', slow: 1,
      zh: ['橙签 OrangeOmens', '今日运势、塔罗、求签与解梦'],
      en: ['OrangeOmens', 'Daily fortune, tarot, sticks & dreams'] },
    { id: 'orange-daily', g: 'life', icon: '🍊', url: HUB + 'orange-daily/',
      zh: ['橙日课', '把健康变成每天能完成的小事'],
      en: ['Orange Daily', 'Small daily habits for better health'] },
    { id: 'konglv', g: 'life', icon: '🧘', url: HUB + 'konglv/',
      zh: ['控律', '盆底肌节律自我训练（PWA）'],
      en: ['Konglv', 'Pelvic-floor rhythm training (PWA)'] },
    { id: 'whoop-daily', g: 'life', icon: '💚', url: HUB + 'whoop-daily/',
      zh: ['Whoop 身体数据实验室', '恢复、睡眠与运动分析，支持导入数据 PK'],
      en: ['Whoop Body Data Lab', 'Recovery, sleep & workout analysis; import your Whoop data to compete'] },
  ];

  var me = document.currentScript || document.querySelector('script[src*="0xverybigorange.github.io/nav.js"],script[src$="/nav.js"]');
  var cfg = function (k, d) { var v = me && me.getAttribute('data-' + k); return v == null || v === '' ? d : v; };
  var api = { projects: PROJECTS, groups: GROUPS, hub: HUB, x: X_URL, open: function () {}, close: function () {}, lang: function () { return lang(); } };
  window.OBONav = api;
  window.OBO_PROJECTS = PROJECTS;

  var qs = new URLSearchParams(location.search);
  if (window.top !== window.self || qs.get('preview') === '1' || qs.get('embed') === '1') return;

  var LS = 'obo_nav_lang', override = null;
  try { override = localStorage.getItem(LS); } catch (e) {}
  function pageLang() {
    var q = (qs.get('lang') || '').toLowerCase();
    if (q.indexOf('en') === 0) return 'en';
    if (q.indexOf('zh') === 0 || q === 'cn') return 'zh';
    var h = (document.documentElement.getAttribute('lang') || '').toLowerCase();
    if (h.indexOf('en') === 0) return 'en';
    if (h.indexOf('zh') === 0) return 'zh';
    return /^zh/i.test(navigator.language || '') ? 'zh' : 'en';
  }
  function lang() { return override || pageLang(); }

  function norm(u) { try { var x = new URL(u, location.href); return (x.origin + x.pathname).replace(/index\.html?$/, '').replace(/\/?$/, '/'); } catch (e) { return u; } }
  var here = norm(location.href);
  var current = null;
  PROJECTS.forEach(function (p) { var b = norm(p.url); if (here.indexOf(b) === 0 && (!current || b.length > norm(current.url).length)) current = p; });

  var MQ = '(max-width:640px), (pointer:coarse) and (max-height:500px)';
  var CSS = [
    ':host{all:initial}',
    '*{box-sizing:border-box;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI","PingFang SC","Hiragino Sans GB","Microsoft YaHei",Roboto,sans-serif}',
    '.btn{position:fixed;z-index:2147483000;display:flex;align-items:center;gap:6px;height:36px;padding:0 13px 0 10px;border-radius:18px;border:1px solid rgba(255,255,255,.16);background:rgba(17,19,24,.82);color:#f4f4f5;font-size:13px;font-weight:600;line-height:1;cursor:pointer;-webkit-backdrop-filter:blur(10px);backdrop-filter:blur(10px);box-shadow:0 6px 20px rgba(0,0,0,.35);transition:transform .15s,background .15s;-webkit-tap-highlight-color:transparent}',
    '.btn.hid{opacity:0;transform:translateY(14px);pointer-events:none}',
    '.btn{transition:transform .2s,opacity .2s,background .15s}',
    '.btn:hover{background:rgba(30,33,40,.92);transform:translateY(-1px)}',
    '.btn:focus-visible,.x:focus-visible,a:focus-visible,.lg button:focus-visible{outline:2px solid #fb923c;outline-offset:2px}',
    '.btn .o{font-size:16px}.btn.c{width:38px;height:38px;padding:0;justify-content:center;border-radius:19px}.btn.c .t{display:none}',
    '.bd{position:fixed;inset:0;z-index:2147483001;background:rgba(0,0,0,.45);opacity:0;pointer-events:none;transition:opacity .18s}',
    '.bd.on{opacity:1;pointer-events:auto}',
    '.pn{position:fixed;z-index:2147483002;width:380px;max-width:calc(100vw - 24px);max-height:min(640px,calc(100vh - 90px));display:flex;flex-direction:column;border-radius:16px;border:1px solid rgba(255,255,255,.12);background:#14161c;color:#e4e4e7;box-shadow:0 24px 60px rgba(0,0,0,.55);opacity:0;transform:translateY(8px) scale(.98);pointer-events:none;transition:opacity .18s,transform .18s;overflow:hidden}',
    '.pn.on{opacity:1;transform:none;pointer-events:auto}',
    '.hd{display:flex;align-items:center;gap:8px;padding:14px 14px 10px 16px;border-bottom:1px solid rgba(255,255,255,.07)}',
    '.hd b{flex:1;font-size:15px;color:#fff;font-weight:700;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
    '.hd b i{font-style:normal;margin-right:6px}',
    '.lg{display:flex;border:1px solid rgba(255,255,255,.14);border-radius:8px;overflow:hidden}',
    '.lg button{all:unset;cursor:pointer;font-size:12px;padding:4px 8px;color:#a1a1aa}.lg button.on{background:#fb923c;color:#111;font-weight:700}',
    '.x{all:unset;cursor:pointer;width:28px;height:28px;display:grid;place-items:center;border-radius:8px;color:#a1a1aa;font-size:20px;line-height:1}.x:hover{background:rgba(255,255,255,.08);color:#fff}',
    '.ls{overflow-y:auto;overscroll-behavior:contain;padding:6px 8px 8px;-webkit-overflow-scrolling:touch}',
    '.gt{font-size:11px;letter-spacing:.06em;text-transform:uppercase;color:#71717a;padding:10px 8px 4px;font-weight:600}',
    'a{text-decoration:none;color:inherit}',
    '.it{display:flex;align-items:center;gap:11px;padding:8px;border-radius:10px;transition:background .12s}',
    '.it:hover{background:rgba(255,255,255,.06)}',
    '.it.cur{background:rgba(251,146,60,.12);box-shadow:inset 0 0 0 1px rgba(251,146,60,.35)}',
    '.ic{flex:none;width:36px;height:36px;border-radius:10px;display:grid;place-items:center;font-size:19px;background:rgba(255,255,255,.06)}',
    '.tx{min-width:0;flex:1}',
    '.nm{display:flex;align-items:center;gap:6px;font-size:14px;font-weight:600;color:#fafafa}',
    '.nm span{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
    '.ds{font-size:12px;color:#a1a1aa;margin-top:2px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
    '.bg{font-style:normal;flex:none;font-size:10px;font-weight:700;padding:2px 6px;border-radius:6px;background:#fb923c;color:#111}',
    '.bg.s{background:rgba(255,255,255,.1);color:#a1a1aa;font-weight:600}',
    '.ft{display:flex;gap:8px;padding:10px 12px calc(12px + env(safe-area-inset-bottom,0px));border-top:1px solid rgba(255,255,255,.07)}',
    '.ft a{flex:1;display:flex;align-items:center;justify-content:center;gap:6px;height:38px;border-radius:10px;font-size:13px;font-weight:600;background:rgba(255,255,255,.07);color:#fafafa;white-space:nowrap}',
    '.ft a:hover{background:rgba(255,255,255,.12)}.ft a.h{background:#fb923c;color:#111}',
    '.ft svg{width:14px;height:14px;fill:currentColor}',
    '@media ' + MQ + '{',
    ' .pn{left:0!important;right:0!important;top:auto!important;bottom:0!important;width:100%;max-width:100%;max-height:82vh;max-height:82dvh;border-radius:18px 18px 0 0;border-left:0;border-right:0;border-bottom:0;transform:translateY(100%)}',
    ' .pn.on{transform:none}',
    ' .hd:before{content:"";position:absolute;left:50%;top:6px;width:36px;height:4px;margin-left:-18px;border-radius:2px;background:rgba(255,255,255,.2)}',
    ' .hd{position:relative;padding-top:18px}',
    ' .it{padding:9px 8px;min-height:58px}',
    ' .btn{height:44px;border-radius:22px;padding:0 15px 0 12px;font-size:14px}.btn.c{width:44px;height:44px;border-radius:22px}',
    ' .hd b{font-size:14px}',
    ' .x{width:44px;height:44px;font-size:24px;margin-right:-6px}',
    ' .lg button{min-width:44px;height:40px;display:grid;place-items:center;font-size:13px;padding:0 6px}',
    ' .ft a{height:46px;font-size:14px}',
    ' .ls{padding-left:max(8px,env(safe-area-inset-left,0px));padding-right:max(8px,env(safe-area-inset-right,0px))}',
    '}',
    '@media (prefers-reduced-motion:reduce){.btn,.pn,.bd{transition:none}}'
  ].join('\n');

  var T = {
    zh: { btn: '项目', title: '大橙子的项目', hub: '全部项目', cur: '当前', slow: '首次打开约需 30 秒', close: '关闭' },
    en: { btn: 'Projects', title: "Big Orange's Projects", hub: 'All projects', cur: 'Here', slow: 'may take ~30s to wake', close: 'Close' }
  };
  var XSVG = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M18.9 2H22l-6.8 7.8L23.2 22h-6.3l-4.9-6.4L6.4 22H3.3l7.3-8.3L2.9 2h6.4l4.4 5.9L18.9 2zm-1.1 18h1.7L8.3 3.9H6.5L17.8 20z"/></svg>';
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function withLang(u, l) { try { var x = new URL(u); x.searchParams.set('lang', l); return x.href; } catch (e) { return u; } }

  function mount() {
    if (document.getElementById('obo-nav')) return;
    var host = document.createElement('div');
    host.id = 'obo-nav';
    host.setAttribute('data-nosnippet', '');
    var root = host.attachShadow ? host.attachShadow({ mode: 'open' }) : host;
    var styled = false;
    try { if (root.adoptedStyleSheets !== undefined && window.CSSStyleSheet) { var sh = new CSSStyleSheet(); sh.replaceSync(CSS); root.adoptedStyleSheets = [sh]; styled = true; } } catch (e) {}
    if (!styled) { var st = document.createElement('style'); st.textContent = CSS; root.appendChild(st); }

    var nobtn = cfg('nobutton', '') === '1', pos = 'br';
    var btn = document.createElement('button');
    btn.className = 'btn';
    btn.type = 'button';
    btn.setAttribute('aria-haspopup', 'dialog');
    btn.setAttribute('aria-expanded', 'false');
    btn.innerHTML = '<span class="o" aria-hidden="true">🍊</span><span class="t"></span>';
    var bd = document.createElement('div'); bd.className = 'bd';
    var pn = document.createElement('div'); pn.className = 'pn'; pn.setAttribute('role', 'dialog'); pn.setAttribute('aria-modal', 'true');
    root.appendChild(bd); root.appendChild(pn); if (!nobtn) root.appendChild(btn);

    function place() {
      var mob = window.matchMedia(MQ).matches;
      pos = mob ? cfg('mpos', cfg('pos', 'br')) : cfg('pos', 'br');
      btn.classList.toggle('c', (mob ? cfg('mcompact', cfg('compact', '')) : cfg('compact', '')) === '1');
      var ox = +(mob ? cfg('mx', cfg('x', 16)) : cfg('x', 16)), oy = +(mob ? cfg('my', cfg('y', 16)) : cfg('y', 16));
      var v = pos.charAt(0) === 't' ? 'top' : 'bottom', h = pos.charAt(1) === 'l' ? 'left' : 'right';
      var sa = function (side, px) { return 'calc(' + px + 'px + env(safe-area-inset-' + side + ',0px))'; };
      ['top', 'bottom', 'left', 'right'].forEach(function (k) { btn.style[k] = 'auto'; pn.style[k] = 'auto'; });
      btn.style[v] = sa(v, oy); btn.style[h] = sa(h, ox);
      if (!mob) { pn.style[v] = sa(v, oy + (nobtn ? 0 : 46)); pn.style[h] = sa(h, ox); }
    }

    function render() {
      var l = lang(), t = T[l];
      btn.querySelector('.t').textContent = t.btn;
      btn.setAttribute('aria-label', t.title);
      btn.title = t.title;
      pn.setAttribute('aria-label', t.title);
      var h = '<div class="hd"><b><i aria-hidden="true">🍊</i>' + esc(t.title) + '</b>' +
        '<div class="lg" role="group" aria-label="Language"><button type="button" data-l="zh" class="' + (l === 'zh' ? 'on' : '') + '">中</button><button type="button" data-l="en" class="' + (l === 'en' ? 'on' : '') + '">EN</button></div>' +
        '<button type="button" class="x" aria-label="' + esc(t.close) + '">×</button></div><div class="ls">';
      GROUPS.forEach(function (g) {
        var ps = PROJECTS.filter(function (p) { return p.g === g.id; });
        if (!ps.length) return;
        h += '<div class="gt">' + esc(g[l]) + '</div>';
        ps.forEach(function (p) {
          var cur = current && current.id === p.id, s = p[l];
          h += '<a class="it' + (cur ? ' cur' : '') + '" href="' + esc(withLang(p.url, l)) + '"' + (cur ? ' aria-current="page"' : '') + (p.slow ? ' title="' + esc(t.slow) + '"' : '') + '>' +
            '<span class="ic" aria-hidden="true">' + p.icon + '</span><span class="tx"><span class="nm"><span>' + esc(s[0]) + '</span>' +
            (cur ? '<em class="bg">' + esc(t.cur) + '</em>' : '') + '</span><span class="ds">' + esc(s[1]) + '</span></span></a>';
        });
      });
      h += '</div><div class="ft"><a class="h" href="' + esc(withLang(HUB, l)) + '">' + esc(t.hub) + ' →</a><a href="' + X_URL + '" target="_blank" rel="noopener">' + XSVG + '@0xVeryBigOrange</a></div>';
      pn.innerHTML = h;
      pn.querySelector('.x').onclick = close;
      Array.prototype.forEach.call(pn.querySelectorAll('.lg button'), function (b) {
        b.onclick = function () { override = b.getAttribute('data-l'); try { localStorage.setItem(LS, override); } catch (e) {} render(); };
      });
    }

    var isOpen = false;
    function open() { if (isOpen) return; isOpen = true; render(); place(); pn.classList.add('on'); bd.classList.add('on'); btn.setAttribute('aria-expanded', 'true'); var c = pn.querySelector('.cur') || pn.querySelector('.it'); if (c) { c.scrollIntoView({ block: 'nearest' }); try { c.focus({ preventScroll: true }); } catch (e) {} } }
    function close() { if (!isOpen) return; isOpen = false; pn.classList.remove('on'); bd.classList.remove('on'); btn.setAttribute('aria-expanded', 'false'); }
    btn.onclick = function (e) { e.stopPropagation(); isOpen ? close() : open(); };
    bd.onclick = close;
    ['keydown', 'keyup', 'keypress', 'pointerdown', 'mousedown', 'touchstart', 'wheel'].forEach(function (ev) { host.addEventListener(ev, function (e) { if (ev === 'keydown' && e.key === 'Escape') close(); e.stopPropagation(); }, ev === 'touchstart' || ev === 'wheel' ? { passive: true } : false); });
    document.addEventListener('keydown', function (e) { if (isOpen && e.key === 'Escape') close(); });
    window.addEventListener('resize', place);
    var lastY = window.scrollY || 0, hideT = 0;
    window.addEventListener('scroll', function () {
      var y = window.scrollY || 0;
      if (!isOpen && y > lastY + 6 && y > 80) btn.classList.add('hid');
      else if (y < lastY - 6) btn.classList.remove('hid');
      lastY = y; clearTimeout(hideT); hideT = setTimeout(function () { btn.classList.remove('hid'); }, 900);
    }, { passive: true });
    api.open = open; api.close = close;

    new MutationObserver(function () { if (override && override !== pageLang()) { override = null; try { localStorage.removeItem(LS); } catch (e) {} } render(); }).observe(document.documentElement, { attributes: true, attributeFilter: ['lang'] });
    render(); place();
    (document.body || document.documentElement).appendChild(host);
  }
  if (document.body) mount(); else document.addEventListener('DOMContentLoaded', mount);
})();
