/* Round-2 sections: reference ladder, overlays, indicators, category nav. */
(function () {
  const charts = {};
  let navReady = false;
  const palette = ['#f9a8d4', '#38bdf8', '#c4b5fd', '#4ade80', '#fb923c'];

  function zh() { return currentLang === 'zh'; }
  function money(n) {
    if (n == null || !isFinite(n)) return '—';
    return '$' + Math.round(n).toLocaleString('en-US');
  }
  function mount(id, config) {
    const el = document.getElementById(id);
    if (!el || !window.Chart) return;
    if (charts[id]) charts[id].destroy();
    charts[id] = new Chart(el, config);
  }
  function axisColor() {
    return { ticks: { color: '#c4c4cc', font: { size: 13 } }, grid: { color: 'rgba(255,255,255,.05)' } };
  }

  function renderZones() {
    const ref = btcData.reference_inputs;
    const box = document.getElementById('zonesLadder');
    if (!ref || !box) return;
    const ath = ref.ath.close;
    const live = livePrice && Number.isFinite(livePrice.price) ? livePrice.price : null;
    const bears = ref.major_bears || [];
    const levels = [];
    function add(price, nameZh, nameEn, methodZh, methodEn, kind) {
      if (price == null || !isFinite(price)) return;
      levels.push({
        price: price,
        nameZh: nameZh,
        nameEn: nameEn,
        methodZh: methodZh,
        methodEn: methodEn,
        kind: kind,
        fromAth: (price / ath - 1) * 100
      });
    }
    add(ath, '2025-10-06 收盘高点', '6 Oct 2025 closing high', 'CoinMetrics PriceUSD 收盘', 'CoinMetrics PriceUSD close', 'ath');
    add(ref.ma_200w.price, '200 周均线', '200-week average', '最近 1400 个日收盘的简单平均（200 周），截至 ' + ref.ma_200w.date, 'Simple average of the last 1400 daily closes (200 weeks), as of ' + ref.ma_200w.date, 'ref');
    add(ref.prev_cycle_intraday_high.price, '上一轮盘中高点 $69,000', 'Prior intraday high $69,000', 'Binance BTCUSDT 在 ' + ref.prev_cycle_intraday_high.date + ' 的日线最高价（K 线最高价 = 69000）', 'Binance BTCUSDT 1d high on ' + ref.prev_cycle_intraday_high.date + ' (kline high = 69000)', 'ref');
    add(ref.prev_cycle_close_ath.price, '上一轮收盘高点', 'Prior closing high', ref.prev_cycle_close_ath.date + ' CoinMetrics PriceUSD 收盘', ref.prev_cycle_close_ath.date + ' CoinMetrics PriceUSD close', 'ref');
    if (ref.realized_price) {
      add(ref.realized_price.price, '已实现价格', 'Realized price', '截至 ' + ref.realized_price.date + '。用 CoinMetrics 市值 ÷ MVRV ÷ 流通量（CapMrktCurUSD / CapMVRVCur / SplyCur）。序列在这一天结束，没有往后补。', 'As of ' + ref.realized_price.date + '. CoinMetrics CapMrktCurUSD / CapMVRVCur / SplyCur. Series ends on this date; not extended.', 'ref');
    }
    if (live) {
      const venue = (livePrice.exchange || '') + ' ' + (livePrice.pair || '');
      add(live, '最新成交', 'Last trade', venue + '。滚动行情，不是日线收盘，也没有写入历史序列。', venue + '. A rolling quote, not a daily close, and not written into the history.', 'live');
      if (livePrice.low_24h) {
        add(livePrice.low_24h, '滚动 24 小时最低', 'Rolling 24h low', '过去 24 小时里的最低成交，不是某一天的日线低点，没有写入历史。', 'Lowest trade in the past 24 hours. Not a daily-close low, and not stored in the history.', 'low');
      }
    }
    const ex = ref.extrapolation;
    if (ex) {
      add(ath * (1 + ex.next_drawdown_pct / 100),
        '四次大熊直线外推 ' + ex.next_drawdown_pct.toFixed(1) + '%',
        'Four-bear line ' + ex.next_drawdown_pct.toFixed(1) + '%',
        ex.note_zh + ' R²=' + ex.r_squared.toFixed(2),
        ex.note_en + ' R²=' + ex.r_squared.toFixed(2),
        'depth');
    }
    const last = bears[bears.length - 1];
    const prior = bears[bears.length - 2];
    const oldest = bears[0];
    if (last) add(ath * (1 + last.drawdown_pct / 100), '上一轮深度 ' + last.drawdown_pct.toFixed(1) + '%', 'Last bear ' + last.drawdown_pct.toFixed(1) + '%', last.label.zh + ' ' + last.peak_date + ' → ' + last.trough_date, last.label.en + ' ' + last.peak_date + ' → ' + last.trough_date, 'depth');
    add(ath * (1 + ref.median_drawdown_pct / 100), '四次中位数 ' + ref.median_drawdown_pct.toFixed(1) + '%', 'Median of four ' + ref.median_drawdown_pct.toFixed(1) + '%', '2011、2013–15、2017–18、2021–22 跌幅的中位数', 'Median of those four depths', 'depth');
    if (prior) add(ath * (1 + prior.drawdown_pct / 100), '再上一轮 ' + prior.drawdown_pct.toFixed(1) + '%', 'Bear before that ' + prior.drawdown_pct.toFixed(1) + '%', prior.label.zh + ' ' + prior.trough_date, prior.label.en + ' ' + prior.trough_date, 'depth');
    add(ath * (1 + ref.mean_drawdown_pct / 100), '四次平均 ' + ref.mean_drawdown_pct.toFixed(1) + '%', 'Mean of four ' + ref.mean_drawdown_pct.toFixed(1) + '%', '同上四次跌幅的算术平均', 'Arithmetic mean of those four depths', 'depth');
    if (oldest) add(ath * (1 + oldest.drawdown_pct / 100), '2011 年深度 ' + oldest.drawdown_pct.toFixed(1) + '%', '2011 depth ' + oldest.drawdown_pct.toFixed(1) + '%', oldest.peak_date + ' → ' + oldest.trough_date, oldest.peak_date + ' → ' + oldest.trough_date, 'depth');

    levels.sort(function (a, b) { return b.price - a.price; });
    box.innerHTML = levels.map(function (lv) {
      const vs = live ? (lv.price / live - 1) * 100 : null;
      const vsText = !live ? ''
        : lv.kind === 'live'
        ? (zh() ? '这就是最新成交' : 'This is the last trade')
        : (zh()
          ? (vs >= 0 ? '高于最新成交 ' + vs.toFixed(1) + '%' : '低于最新成交 ' + Math.abs(vs).toFixed(1) + '%')
          : (vs >= 0 ? vs.toFixed(1) + '% above the last trade' : Math.abs(vs).toFixed(1) + '% below the last trade'));
      let hit = '';
      if (lv.kind === 'depth') {
        const n = bears.filter(function (b) { return b.drawdown_pct <= lv.fromAth + 0.02; }).length;
        hit = zh() ? ' · 四次大熊里 ' + n + ' 次至少跌到这里' : ' · ' + n + ' of 4 major bears reached this depth';
      }
      const passed = live && (lv.kind === 'ref' || lv.kind === 'ath') && lv.price > live * 1.005;
      const cls = 'lv' + (lv.kind === 'live' ? ' live' : '') + (passed ? ' passed' : '');
      const width = Math.max(6, Math.min(100, lv.price / ath * 100));
      return '<div class="' + cls + '"><div><div class="nm">' + (zh() ? lv.nameZh : lv.nameEn) + '</div><div class="meta">' + (zh() ? lv.methodZh : lv.methodEn) + '</div></div><div><div class="bar"><i style="width:' + width + '%"></i></div><div class="meta">' + (zh() ? '距高点 ' : 'From ATH ') + lv.fromAth.toFixed(1) + '% · ' + vsText + hit + '</div></div><div class="px">' + money(lv.price) + '</div></div>';
    }).join('');

    const mark = live || (btcData.hero && btcData.hero.trough_close) || ath;
    const ddLive = (mark / ath - 1) * 100;
    const gauge = document.getElementById('gauge');
    if (gauge) {
      const pos = Math.max(2, Math.min(96, (0 - ddLive) / 95 * 100));
      gauge.innerHTML = '<div class="dot" style="top:' + pos + '%"></div>';
    }
    const read = document.getElementById('gaugeReadout');
    if (read) {
      read.innerHTML = live
        ? (zh()
          ? '最新成交距 2025-10-06 收盘高点 <b>' + ddLive.toFixed(1) + '%</b>。这不是本轮日线收盘回撤。左边从 0%（顶）到 −95%（底）。'
          : 'The last trade is <b>' + ddLive.toFixed(1) + '%</b> from the 6 Oct 2025 close. That is not the cycle’s daily-close drawdown. The bar runs from 0% at the top to −95% at the bottom.')
        : (zh()
          ? '行情暂无。刻度停在本轮收盘低点，距高点 <b>' + ddLive.toFixed(1) + '%</b>。'
          : 'No ticker. The mark sits on this cycle’s closing low, <b>' + ddLive.toFixed(1) + '%</b> from the high.');
    }

    const below = (live ? levels.filter(function (l) { return l.kind === 'depth' && l.price < live * 0.995; }) : [])
      .sort(function (a, b) { return b.price - a.price; });
    const dca = document.getElementById('dca');
    if (!dca) return;
    if (!live) {
      dca.innerHTML = '<div>' + (zh() ? '没有最新成交，这里不做分批示意。' : 'No last trade, so this illustration is left blank.') + '</div>';
      return;
    }
    if (!below.length) {
      dca.innerHTML = '<div>' + (zh() ? '现价已经低于列出的每一档历史深度。' : 'Live price is already under every listed historical depth.') + '</div>';
      return;
    }
    const edges = [live].concat(below.map(function (l) { return l.price; }));
    const slice = Math.round(100 / below.length);
    dca.innerHTML = below.map(function (lv, i) {
      return '<div><b>' + slice + '%</b><div class="meta">' + (zh() ? '示意份额' : 'Illustrative slice') + ' ' + (i + 1) + '/' + below.length + '</div><div>' + money(edges[i]) + ' → ' + money(edges[i + 1]) + '</div><div class="meta">' + (zh() ? lv.nameZh : lv.nameEn) + '</div></div>';
    }).join('');
  }

  const DEFAULT_PEAKS = ['2025-10-06', '2021-11-08', '2017-12-16'];
  let selectedPeaks = null;

  function daySpan(a, b) {
    return Math.round((Date.parse(b + 'T00:00:00Z') - Date.parse(a + 'T00:00:00Z')) / 86400000);
  }
  function seriesDates() {
    return Object.keys(btcData.daily_prices || {}).sort();
  }
  function chosenPeaks() {
    if (!selectedPeaks) {
      const have = new Set((btcData.drawdowns || []).map(function (d) { return d.peak_date; }));
      selectedPeaks = new Set(DEFAULT_PEAKS.filter(function (p) { return have.has(p); }));
    }
    return selectedPeaks;
  }
  function cyclePath(dd) {
    const dates = seriesDates();
    const prices = btcData.daily_prices;
    const endLimit = (!dd.ongoing && dd.recovery_days != null) ? dd.days_to_trough + dd.recovery_days : null;
    const last = dates[dates.length - 1];
    const pts = [];
    dates.forEach(function (date) {
      if (date < dd.peak_date) return;
      const day = daySpan(dd.peak_date, date);
      if (endLimit != null && day > endLimit) return;
      if (day % 7 === 0 || date === dd.peak_date || date === dd.trough_date || date === last) {
        pts.push({ day: day, dd: (prices[date] / dd.peak_price - 1) * 100 });
      }
    });
    return pts;
  }
  function overlayCandidates() {
    return (btcData.drawdowns || []).filter(function (d) {
      return d.ongoing || (d.kind === 'ath_cycle' && d.drawdown_pct <= -50 && d.days_to_trough >= 80);
    });
  }
  function renderCycleToggles() {
    const host = document.getElementById('cycleToggles');
    if (!host) return;
    const picked = chosenPeaks();
    host.innerHTML = overlayCandidates().map(function (d) {
      const id = 'cy-' + d.peak_date;
      const on = picked.has(d.peak_date) ? ' checked' : '';
      const name = d.ongoing ? (zh() ? '本轮' : 'This cycle') : d.peak_date.slice(0, 7);
      return '<label><input type="checkbox" id="' + id + '" data-peak="' + d.peak_date + '"' + on + '> ' + name + ' ' + d.drawdown_pct.toFixed(0) + '%</label>';
    }).join('');
    host.querySelectorAll('input').forEach(function (input) {
      input.addEventListener('change', function () {
        const peak = input.getAttribute('data-peak');
        if (input.checked) chosenPeaks().add(peak);
        else chosenPeaks().delete(peak);
        renderCycle();
      });
    });
  }
  window.compareEvent = function (peak) {
    const current = btcData.hero && btcData.hero.peak_date;
    selectedPeaks = new Set([peak]);
    if (current && current !== peak) selectedPeaks.add(current);
    DEFAULT_PEAKS.forEach(function (p) {
      if (p !== peak && selectedPeaks.size < 3) selectedPeaks.add(p);
    });
    const section = document.getElementById('cycles');
    if (section) section.scrollIntoView({ behavior: 'smooth', block: 'start' });
    renderCycle();
  };

  function renderCycle() {
    renderCycleToggles();
    const picked = chosenPeaks();
    const paths = (btcData.drawdowns || []).filter(function (d) { return picked.has(d.peak_date); }).map(function (d) {
      return {
        label: { zh: d.ongoing ? '本轮' : d.peak_date.slice(0, 7), en: d.ongoing ? 'This cycle' : d.peak_date.slice(0, 7) },
        current: !!d.ongoing,
        points: cyclePath(d)
      };
    });
    mount('cycleChart', {
      type: 'line',
      data: {
        datasets: paths.map(function (p, i) {
          return {
            label: zh() ? p.label.zh : p.label.en,
            data: p.points.map(function (pt) { return { x: pt.day, y: pt.dd }; }),
            borderColor: p.current ? '#fb923c' : palette[i % palette.length],
            borderWidth: p.current ? 3 : 1.5,
            pointRadius: 0,
            tension: 0.12
          };
        })
      },
      options: {
        responsive: true, maintainAspectRatio: false, parsing: false,
        plugins: { legend: { labels: { color: '#d4d4d8', boxWidth: 12 } } },
        scales: {
          x: Object.assign({ type: 'linear', title: { display: true, text: zh() ? '距该轮高点的天数' : 'Days since that high', color: '#c4c4cc' } }, axisColor()),
          y: Object.assign({ title: { display: true, text: zh() ? '相对该轮高点 %' : '% from that high', color: '#c4c4cc' } }, axisColor())
        }
      }
    });
  }

  function renderHalving() {
    if (!btcData.halving_paths && btcData.daily_prices) {
      const dates = seriesDates();
      const prices = btcData.daily_prices;
      const halvings = ['2012-11-28', '2016-07-09', '2020-05-11', '2024-04-20'];
      btcData.halving_paths = halvings.map(function (h, i) {
        const hUse = dates.filter(function (d) { return d >= h; })[0];
        if (!hUse) return null;
        const base = prices[hUse];
        const nxt = halvings[i + 1];
        const pts = [];
        dates.forEach(function (date) {
          if (date < hUse) return;
          if (nxt && date >= nxt) return;
          const day = daySpan(hUse, date);
          if (day % 14 === 0 || date === dates[dates.length - 1]) pts.push({ day: day, multiple: prices[date] / base });
        });
        return {
          halving_date: h,
          current: i === halvings.length - 1,
          label: { zh: '第' + (i + 1) + '次减半', en: 'Halving ' + (i + 1) },
          points: pts
        };
      }).filter(Boolean);
    }
    const paths = btcData.halving_paths || [];
    mount('halvingChart', {
      type: 'line',
      data: {
        datasets: paths.map(function (p, i) {
          return {
            label: (zh() ? p.label.zh : p.label.en) + ' · ' + p.halving_date,
            data: p.points.map(function (pt) { return { x: pt.day, y: pt.multiple }; }),
            borderColor: p.current ? '#fb923c' : palette[i % palette.length],
            borderWidth: p.current ? 3 : 1.5,
            pointRadius: 0,
            tension: 0.12
          };
        })
      },
      options: {
        responsive: true, maintainAspectRatio: false, parsing: false,
        plugins: { legend: { labels: { color: '#d4d4d8', boxWidth: 12 } } },
        scales: {
          x: Object.assign({ type: 'linear', title: { display: true, text: zh() ? '减半后天数' : 'Days after halving', color: '#c4c4cc' } }, axisColor()),
          y: Object.assign({ type: 'logarithmic', title: { display: true, text: zh() ? '相对减半日收盘的倍数' : 'Multiple of halving-day close', color: '#c4c4cc' } }, axisColor())
        }
      }
    });
  }

  function fngRows() {
    if (btcData.fng_history) return btcData.fng_history;
    const ind = window.indicators;
    if (!ind || !ind.fng_dates) return [];
    return ind.fng_dates.map(function (date, i) { return { date: date, value: ind.fng_values[i] }; });
  }

  function renderFng() {
    const rows = fngRows();
    const sampled = rows.filter(function (_, i) { return i % 3 === 0 || i === rows.length - 1; });
    const last = rows[rows.length - 1];
    const note = document.getElementById('fngNote');
    if (note && last) {
      note.textContent = zh()
        ? 'alternative.me。最近一天 ' + last.date + ' 的读数是 ' + last.value + '（0 极端恐慌，100 极端贪婪）。'
        : 'alternative.me. Latest reading ' + last.date + ' is ' + last.value + ' (0 extreme fear, 100 extreme greed).';
    }
    mount('fngChart', {
      type: 'line',
      data: {
        labels: sampled.map(function (r) { return r.date; }),
        datasets: [{
          label: zh() ? '恐慌贪婪' : 'Fear & Greed',
          data: sampled.map(function (r) { return r.value; }),
          borderColor: '#c4b5fd',
          backgroundColor: 'rgba(196,181,253,.15)',
          fill: true, pointRadius: 0, tension: 0.15, borderWidth: 1.5
        }]
      },
      options: {
        responsive: true, maintainAspectRatio: false,
        plugins: { legend: { display: false } },
        scales: {
          x: Object.assign({ ticks: { color: '#c4c4cc', maxTicksLimit: 8, callback: function (v) { const s = this.getLabelForValue(v); return s && s.slice(0, 4); } } }, { grid: { color: 'rgba(255,255,255,.05)' } }),
          y: Object.assign({ min: 0, max: 100 }, axisColor())
        }
      }
    });
  }

  function renderOnchain() {
    const rows = (window.indicators && window.indicators.onchain) || btcData.onchain_weekly || [];
    mount('onchainChart', {
      type: 'line',
      data: {
        labels: rows.map(function (r) { return r.date; }),
        datasets: [
          { label: zh() ? '已实现价格' : 'Realized price', data: rows.map(function (r) { return r.realized_price; }), borderColor: '#7dd3fc', pointRadius: 0, borderWidth: 1.5, yAxisID: 'y', tension: 0.1 },
          { label: 'MVRV', data: rows.map(function (r) { return r.mvrv; }), borderColor: '#fb923c', pointRadius: 0, borderWidth: 1.5, yAxisID: 'y1', tension: 0.1 }
        ]
      },
      options: {
        responsive: true, maintainAspectRatio: false,
        plugins: { legend: { labels: { color: '#d4d4d8', boxWidth: 12 } } },
        scales: {
          x: { ticks: { color: '#c4c4cc', maxTicksLimit: 8, callback: function (v) { const s = this.getLabelForValue(v); return s && s.slice(0, 4); } }, grid: { color: 'rgba(255,255,255,.05)' } },
          y: { type: 'logarithmic', position: 'left', ticks: { color: '#7dd3fc' }, grid: { color: 'rgba(255,255,255,.05)' } },
          y1: { position: 'right', ticks: { color: '#fb923c' }, grid: { drawOnChartArea: false } }
        }
      }
    });
  }

  function monthlyRows() {
    if (btcData.monthly_returns) return btcData.monthly_returns;
    const dates = seriesDates();
    if (!dates.length) return [];
    const prices = btcData.daily_prices;
    const by = {};
    dates.forEach(function (date) { by[date.slice(0, 7)] = prices[date]; });
    const months = Object.keys(by).sort();
    const rows = [];
    for (let i = 1; i < months.length; i++) {
      rows.push({ month: months[i], return_pct: (by[months[i]] - by[months[i - 1]]) / by[months[i - 1]] * 100 });
    }
    return rows;
  }

  function renderHeatmap() {
    const host = document.getElementById('heatmapGrid');
    const rows = monthlyRows();
    if (!host || !rows.length) return;
    const map = {};
    rows.forEach(function (r) { map[r.month] = r.return_pct; });
    const years = [];
    rows.forEach(function (r) {
      const y = r.month.slice(0, 4);
      if (years.indexOf(y) < 0) years.push(y);
    });
    const heads = zh() ? ['年', '1', '2', '3', '4', '5', '6', '7', '8', '9', '10', '11', '12'] : ['Yr', 'J', 'F', 'M', 'A', 'M', 'J', 'J', 'A', 'S', 'O', 'N', 'D'];
    let html = '<div class="hm">' + heads.map(function (h, i) { return '<div class="' + (i ? 'mh' : 'y') + '">' + h + '</div>'; }).join('');
    years.forEach(function (y) {
      html += '<div class="y">' + y + '</div>';
      for (let m = 1; m <= 12; m++) {
        const key = y + '-' + (m < 10 ? '0' + m : m);
        const v = map[key];
        if (v == null) {
          html += '<div class="c" style="background:rgba(255,255,255,.04)"></div>';
        } else {
          const t = Math.max(-40, Math.min(40, v)) / 40;
          const color = t >= 0 ? 'rgba(74,222,128,' + (0.18 + t * 0.75) + ')' : 'rgba(248,113,113,' + (0.18 + (-t) * 0.75) + ')';
          html += '<div class="c" title="' + key + ' ' + (v >= 0 ? '+' : '') + v.toFixed(1) + '%" style="background:' + color + '"></div>';
        }
      }
    });
    host.innerHTML = html + '</div>';
  }

  function dropRows() {
    if (btcData.top_daily_drops) return btcData.top_daily_drops;
    const dates = seriesDates();
    const prices = btcData.daily_prices;
    const rows = [];
    for (let i = 1; i < dates.length; i++) {
      if (daySpan(dates[i - 1], dates[i]) !== 1) continue;
      rows.push({
        date: dates[i],
        prev_close: prices[dates[i - 1]],
        close: prices[dates[i]],
        change_pct: (prices[dates[i]] - prices[dates[i - 1]]) / prices[dates[i - 1]] * 100
      });
    }
    rows.sort(function (a, b) { return a.change_pct - b.change_pct; });
    return rows.slice(0, 15);
  }

  function renderDrops() {
    const host = document.getElementById('dropsTable');
    const rows = dropRows();
    if (!host) return;
    host.innerHTML = '<table><thead><tr><th>#</th><th>' + (zh() ? '日期' : 'Date') + '</th><th>' + (zh() ? '前收' : 'Prior close') + '</th><th>' + (zh() ? '收盘' : 'Close') + '</th><th>' + (zh() ? '跌幅' : 'Change') + '</th></tr></thead><tbody>' +
      rows.map(function (r, i) {
        return '<tr><td>' + (i + 1) + '</td><td>' + r.date + '</td><td>' + money(r.prev_close) + '</td><td>' + money(r.close) + '</td><td style="color:var(--red);font-weight:700">' + r.change_pct.toFixed(2) + '%</td></tr>';
      }).join('') + '</tbody></table>';
  }

  function renderAfter() {
    const host = document.getElementById('afterTable');
    if (!host) return;
    const rows = btcData.drawdowns.filter(function (d) {
      return d.returns_after_trough && (d.kind === 'local' || d.drawdown_pct <= -50);
    });
    function cell(block, key) {
      const r = block[key];
      if (!r || r.return_pct == null) return '—';
      const up = r.return_pct >= 0;
      return '<span style="color:' + (up ? 'var(--green)' : 'var(--red)') + '">' + (up ? '+' : '') + r.return_pct.toFixed(0) + '%</span>';
    }
    const m1 = zh() ? '1个月' : '1m';
    const m3 = zh() ? '3个月' : '3m';
    const m6 = zh() ? '6个月' : '6m';
    const m12 = zh() ? '12个月' : '12m';
    host.innerHTML = '<table><thead><tr><th>' + (zh() ? '高点 → 低点' : 'Peak → trough') + '</th><th>' + (zh() ? '跌幅' : 'Drop') + '</th><th>' + m1 + '</th><th>' + m3 + '</th><th>' + m6 + '</th><th>' + m12 + '</th></tr></thead><tbody>' +
      rows.map(function (d) {
        const b = d.returns_after_trough;
        return '<tr><td>' + d.peak_date + ' → ' + d.trough_date + '</td><td>' + d.drawdown_pct.toFixed(1) + '%</td><td>' + cell(b, 'm1') + '</td><td>' + cell(b, 'm3') + '</td><td>' + cell(b, 'm6') + '</td><td>' + cell(b, 'm12') + '</td></tr>';
      }).join('') + '</tbody></table>';
  }

  function initNav() {
    if (navReady) return;
    navReady = true;
    const hamb = document.getElementById('hamb');
    const panel = document.getElementById('catpanel');
    const scrim = document.getElementById('scrim');
    function close() {
      panel.classList.remove('on');
      scrim.classList.remove('on');
      hamb.setAttribute('aria-expanded', 'false');
    }
    hamb.addEventListener('click', function () {
      const on = panel.classList.toggle('on');
      scrim.classList.toggle('on', on);
      hamb.setAttribute('aria-expanded', on ? 'true' : 'false');
    });
    scrim.addEventListener('click', close);
    panel.querySelectorAll('a').forEach(function (a) { a.addEventListener('click', close); });
    const panelClose = document.getElementById('panelClose');
    if (panelClose) panelClose.addEventListener('click', close);
    const progress = document.getElementById('progress');
    const ids = ['overview', 'zones', 'price', 'underwater', 'cycles', 'halving', 'events', 'table', 'scatter', 'fng', 'onchain', 'heatmap', 'drops', 'after', 'dip', 'method'];
    const groupOf = { overview: 'overview', zones: 'zones', price: 'history', underwater: 'history', cycles: 'history', halving: 'history', events: 'events', table: 'events', scatter: 'events', fng: 'stats', onchain: 'stats', heatmap: 'stats', drops: 'stats', after: 'stats', dip: 'stats', method: 'method' };
    function spy() {
      const max = document.documentElement.scrollHeight - window.innerHeight;
      if (progress) progress.style.width = (max > 0 ? (window.scrollY / max) * 100 : 0) + '%';
      let current = ids[0];
      ids.forEach(function (id) {
        const el = document.getElementById(id);
        if (el && el.getBoundingClientRect().top < 150) current = id;
      });
      const g = groupOf[current];
      document.querySelectorAll('#cattabs [data-group], #catpanel a[data-group]').forEach(function (el) {
        const href = el.getAttribute('href');
        const mark = el.dataset.group === g && (el.tagName === 'BUTTON' || href === '#' + current);
        el.classList.toggle('on', mark);
      });
    }
    window.addEventListener('scroll', spy, { passive: true });
    spy();
  }

  function particles() {
    const c = document.getElementById('particles');
    if (!c || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const ctx = c.getContext('2d');
    const dots = [];
    for (let i = 0; i < 42; i++) dots.push({ x: Math.random(), y: Math.random(), r: Math.random() * 1.5 + 0.4, v: Math.random() * 0.00035 + 0.00012 });
    function frame() {
      const w = c.width = c.offsetWidth * devicePixelRatio;
      const h = c.height = c.offsetHeight * devicePixelRatio;
      ctx.clearRect(0, 0, w, h);
      dots.forEach(function (d) {
        d.y -= d.v;
        if (d.y < 0) d.y = 1;
        ctx.beginPath();
        ctx.fillStyle = 'rgba(251,146,60,.45)';
        ctx.arc(d.x * w, d.y * h, d.r * devicePixelRatio, 0, 6.3);
        ctx.fill();
      });
      requestAnimationFrame(frame);
    }
    requestAnimationFrame(frame);
  }

  window.renderZones = renderZones;
  window.renderCycle = renderCycle;
  window.renderHalving = renderHalving;
  window.renderFng = renderFng;
  window.renderOnchain = renderOnchain;
  window.renderHeatmap = renderHeatmap;
  window.renderDrops = renderDrops;
  window.renderRound2 = function () {
    renderZones();
    renderAfter();
    initNav();
  };
  particles();
})();
