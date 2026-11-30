(function () {
  var N = window.OBONav, P = N.projects, G = N.groups;
  var q = new URLSearchParams(location.search).get('lang');
  var lang = q ? (q.indexOf('en') === 0 ? 'en' : 'zh') : (localStorage.getItem('obo_nav_lang') || (/^zh/i.test(navigator.language) ? 'zh' : 'en'));
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function withLang(u) { var x = new URL(u); x.searchParams.set('lang', lang); return x.href; }
  function render() {
    document.documentElement.lang = lang === 'en' ? 'en' : 'zh-CN';
    document.title = lang === 'en' ? "Big Orange's Projects · @0xVeryBigOrange" : '大橙子的项目 · @0xVeryBigOrange';
    document.querySelectorAll('[data-zh]').forEach(function (e) { e.textContent = e.getAttribute('data-' + lang); });
    document.querySelectorAll('.lg button').forEach(function (b) { b.classList.toggle('on', b.dataset.l === lang); });
    var live = G.filter(function (g) { return P.some(function (p) { return p.g === g.id; }); });
    document.getElementById('stats').innerHTML = lang === 'en'
      ? '<span><b>' + P.length + '</b> live projects</span><span><b>' + live.length + '</b> categories</span><span>中文 / English</span><span>📱 mobile-ready</span>'
      : '<span><b>' + P.length + '</b> 个在线项目</span><span><b>' + live.length + '</b> 个分类</span><span>中文 / English</span><span>📱 手机可用</span>';
    document.getElementById('chips').innerHTML = live.map(function (g) { return '<a href="#g-' + g.id + '">' + esc(g[lang]) + '</a>'; }).join('');
    document.getElementById('groups').innerHTML = live.map(function (g) {
      return '<section class="grp" id="g-' + g.id + '"><h2>' + esc(g[lang]) + '</h2><div class="grid">' + P.filter(function (p) { return p.g === g.id; }).map(function (p) {
        var s = p[lang];
        return '<a class="card" href="' + esc(withLang(p.url)) + '"><div class="th"><img src="img/' + p.id + '.jpg" alt="" loading="lazy" onerror="this.remove()"><span class="em">' + p.icon + '</span></div>' +
          '<div class="bd"><span class="ic">' + p.icon + '</span><div><div class="nm">' + esc(s[0]) + '</div><div class="ds">' + esc(s[1]) + '</div>' +
          (p.slow ? '<span class="tg">' + (lang === 'en' ? 'Render · may take ~30s to wake' : 'Render 免费实例 · 首次打开约需 30 秒') + '</span>' : '') + '</div></div></a>';
      }).join('') + '</div></section>';
    }).join('');
  }
  document.querySelectorAll('.lg button').forEach(function (b) { b.onclick = function () { lang = b.dataset.l; try { localStorage.setItem('obo_nav_lang', lang); } catch (e) {} var u = new URL(location.href); u.searchParams.set('lang', lang); history.replaceState(null, '', u); render(); }; });
  render();
})();
