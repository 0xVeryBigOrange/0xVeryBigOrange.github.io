// Bitcoin Crash History - Complete rewrite with all features
// Real daily data, live price, crash markers, tooltips, metrics

let btcData = null;
let narratives = null;
let currentLang = 'zh';
let priceChart = null;
let underwaterChart = null;
let comparisonChart = null;
let livePrice = undefined;
let seriesPromise = null;
let indicatorPromise = null;
let chartJsPromise = null;
let lazyReady = false;
const openCards = new Set();

function finiteNumber(value) {
  const n = typeof value === 'number' ? value : parseFloat(value);
  return Number.isFinite(n) ? n : null;
}

function formatChange(value) {
  if (value === 0) return '0.0%';
  if (value == null || !Number.isFinite(value)) return null;
  return (value > 0 ? '+' : '') + value.toFixed(1) + '%';
}

// Ticker changes use two decimals so a real 0 stays visible as 0.00%.
function formatTickerChange(value) {
  const n = finiteNumber(value);
  if (n == null) return null;
  const text = (Math.round(n * 100) / 100).toFixed(2);
  if (text === '0.00' || text === '-0.00') return '0.00%';
  return (text.charAt(0) === '-' ? '' : '+') + text + '%';
}

async function fetchJson(url, ms) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), ms);
  try {
    const response = await fetch(url, { signal: ctrl.signal });
    if (!response.ok) throw new Error(url + ' ' + response.status);
    return await response.json();
  } finally {
    clearTimeout(timer);
  }
}

function quoteFromBinance(data) {
  const price = finiteNumber(data && data.lastPrice);
  const low = finiteNumber(data && data.lowPrice);
  const change = finiteNumber(data && data.priceChangePercent);
  const closeTime = finiteNumber(data && data.closeTime);
  if (price == null || price <= 0) return null;
  return {
    price: price,
    low_24h: low != null && low > 0 ? low : null,
    change_24h_pct: change,
    // priceChangePercent is the rolling 24h figure on this ticker.
    change_kind: change == null ? null : 'rolling_24h',
    exchange: 'Binance',
    pair: 'BTCUSDT',
    quote: 'USDT',
    time_utc: closeTime ? new Date(closeTime).toISOString().replace(/\.\d{3}Z$/, 'Z') : null,
    received_utc: new Date().toISOString().replace(/\.\d{3}Z$/, 'Z')
  };
}

function quoteFromKraken(data) {
  const t = data && data.result && data.result.XXBTZUSD;
  if (!t) return null;
  const price = finiteNumber(t.c && t.c[0]);
  // Kraken `o` is today's opening price (00:00 UTC), not a rolling 24h open.
  // `l[1]` is the low over the last 24 hours; `l[0]` is today's low.
  const open = finiteNumber(t.o);
  const low = finiteNumber(t.l && t.l[1]);
  if (price == null || price <= 0) return null;
  const change = open != null && open > 0 ? ((price - open) / open) * 100 : null;
  return {
    price: price,
    low_24h: low != null && low > 0 ? low : null,
    change_24h_pct: change,
    change_kind: change == null ? null : 'utc_today',
    exchange: 'Kraken',
    pair: 'XBTUSD',
    quote: 'USD',
    time_utc: null,
    received_utc: new Date().toISOString().replace(/\.\d{3}Z$/, 'Z')
  };
}

function quoteFromCoinbase(data) {
  const price = finiteNumber(data && data.data && data.data.amount);
  if (price == null || price <= 0) return null;
  return {
    price: price,
    low_24h: null,
    change_24h_pct: null,
    change_kind: null,
    exchange: 'Coinbase',
    pair: 'BTC-USD',
    quote: 'USD',
    time_utc: null,
    received_utc: new Date().toISOString().replace(/\.\d{3}Z$/, 'Z')
  };
}

async function fetchLivePrice() {
  const attempts = [
    ['https://data-api.binance.vision/api/v3/ticker/24hr?symbol=BTCUSDT', quoteFromBinance],
    ['https://api.kraken.com/0/public/Ticker?pair=XBTUSD', quoteFromKraken],
    ['https://api.coinbase.com/v2/prices/BTC-USD/spot', quoteFromCoinbase]
  ];
  for (const [url, parse] of attempts) {
    try {
      const quote = parse(await fetchJson(url, 8000));
      if (quote) return quote;
    } catch (e) {
      console.warn('ticker skipped', url);
    }
  }
  return null;
}

// Language toggle
document.querySelectorAll('[data-lang-btn]').forEach(btn => {
  btn.addEventListener('click', () => {
    const lang = btn.getAttribute('data-lang-btn');
    currentLang = lang;
    document.body.setAttribute('data-lang', lang);
    document.documentElement.lang = lang === 'zh' ? 'zh-CN' : 'en';
    document.querySelectorAll('.lang-btn').forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
    
    if (btcData && narratives) {
      renderAll();
    }
  });
});

// Load data
async function loadData() {
  const livePromise = fetchLivePrice().then(quote => {
    livePrice = quote;
    if (btcData) {
      renderLive();
      if (window.renderZones) window.renderZones();
    }
  });
  try {
    const [summary, stories] = await Promise.all([
      fetchJson('summary.json', 20000),
      fetchJson('crash_narratives.json', 20000)
    ]);
    btcData = summary;
    narratives = stories;
    renderAll();
  } catch (error) {
    console.error('history failed', error);
    const facts = document.getElementById('facts');
    if (facts) {
      facts.innerHTML = '<div class="fact glass"><p>历史数据没有载入。请刷新。 / History did not load. Refresh the page.</p></div>';
    }
  }
  await livePromise;
}

function afterReturnsHtml(dd) {
  const block = dd.returns_after_trough;
  if (!block) return '';
  const bits = [
    ['m1', currentLang === 'zh' ? '1个月' : '1 mo'],
    ['m3', currentLang === 'zh' ? '3个月' : '3 mo'],
    ['m6', currentLang === 'zh' ? '6个月' : '6 mo'],
    ['m12', currentLang === 'zh' ? '12个月' : '12 mo']
  ];
  const cells = bits.map(([k, lab]) => {
    const r = block[k];
    if (!r || r.return_pct == null) {
      return `<div class="metric"><div class="metric-value">—</div><div class="metric-label">${lab}</div></div>`;
    }
    const up = r.return_pct >= 0;
    return `<div class="metric"><div class="metric-value" style="color:${up ? 'var(--green)' : 'var(--red)'}">${up ? '+' : ''}${r.return_pct.toFixed(0)}%</div><div class="metric-label">${lab}</div></div>`;
  }).join('');
  return `<div class="after-label">${currentLang === 'zh' ? '事后统计：低点之后的收盘涨跌' : 'Hindsight: close-to-close after the trough'}</div><div class="crash-metrics">${cells}</div>`;
}

function renderAll() {
  renderFacts();
  renderLive();
  updateStats();
  renderCrashCards();
  renderComparisonTable();
  renderBuyHoldTable();
  if (window.renderRound2) window.renderRound2();
  setupLazy();
}

function moneyExact(n) {
  return '$' + Number(n).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function renderFacts() {
  const box = document.getElementById('facts');
  const hero = btcData.hero;
  const stats = btcData.statistics;
  if (!box || !hero) return;
  const zh = currentLang === 'zh';
  const deeper = hero.deeper_finished_count;
  const finished = hero.finished_ath_count;
  const majors = hero.major_bear_count;
  const majorsDeeper = hero.major_bears_deeper_count;
  const similarN = hero.similar_recovered_count;
  const similarMed = hero.similar_median_recovery_days;
  box.innerHTML = `
    <article class="fact glass">
      <div class="k">${zh ? '本轮最大日线收盘回撤' : 'This cycle, lowest daily close'}</div>
      <div class="n">${hero.close_drawdown_pct.toFixed(1)}%</div>
      <p>${zh
        ? hero.peak_date + ' 收盘 $' + Math.round(hero.peak_price).toLocaleString('en-US') + ' → ' + hero.trough_date + ' 收盘 $' + Math.round(hero.trough_close).toLocaleString('en-US') + '，' + hero.days_to_trough + ' 天。这是日线收盘，不是 24 小时最低价。'
        : 'Close ' + hero.peak_date + ' $' + Math.round(hero.peak_price).toLocaleString('en-US') + ' to close ' + hero.trough_date + ' $' + Math.round(hero.trough_close).toLocaleString('en-US') + ', ' + hero.days_to_trough + ' days. A daily close, not the 24h low.'}</p>
    </article>
    <article class="fact glass">
      <div class="k">${zh ? '在历史上有多深' : 'Where that sits'}</div>
      <div class="n">${deeper}/${finished}</div>
      <p>${zh
        ? '已结束的 ' + finished + ' 次周期回撤里，有 ' + deeper + ' 次收盘跌得更深。跌幅超过 75% 且超过 150 天的 ' + majors + ' 次大熊里，有 ' + majorsDeeper + ' 次更深。'
        : deeper + ' of ' + finished + ' finished ATH-cycles closed deeper. ' + majorsDeeper + ' of ' + majors + ' bears worse than −75% and longer than 150 days went deeper.'}</p>
    </article>
    <article class="fact glass">
      <div class="k">${zh ? '同等或更深时，恢复中位数' : 'Median recovery at this depth'}</div>
      <div class="n">${similarMed != null ? similarMed + (zh ? '天' : 'd') : '—'}</div>
      <p>${zh
        ? '已收复前高、且收盘跌幅至少到本轮这么深的有 ' + similarN + ' 次，恢复中位数 ' + (similarMed != null ? similarMed + ' 天' : '—') + '。全部已恢复样本 ' + stats.recovered_drawdowns + ' 次，中位数 ' + stats.median_recovery_days + ' 天。跌幅 ≥50% 且已恢复 ' + stats.deep_50_count + ' 次，中位数 ' + stats.deep_50_median_recovery_days + ' 天。本轮未恢复，不在这些样本里。'
        : similarN + ' recovered ATH-cycles were at least this deep. Median recovery ' + (similarMed != null ? similarMed + ' days' : '—') + '. All recovered samples: n=' + stats.recovered_drawdowns + ', median ' + stats.median_recovery_days + 'd. ≥50% and recovered: n=' + stats.deep_50_count + ', median ' + stats.deep_50_median_recovery_days + 'd. This cycle is excluded.'}</p>
    </article>
  `;
  const splice = document.getElementById('spliceNote');
  if (splice) splice.textContent = zh ? btcData.splice.note_zh : btcData.splice.note_en;
  const asof = document.getElementById('asofNote');
  if (asof) {
    asof.textContent = zh
      ? '日线写到 ' + btcData.date_range.end + '（最后一根已完成的 UTC 日线）。这份数据包生成于 ' + btcData.generated_at + '。'
      : 'Daily closes run through ' + btcData.date_range.end + ' (last completed UTC day). This file was built at ' + btcData.generated_at + '.';
  }
}

function renderLive() {
  const meta = document.getElementById('liveMeta');
  const priceEl = document.getElementById('currentPrice');
  const lines = document.getElementById('liveLines');
  if (!meta || !priceEl || !lines) return;
  const zh = currentLang === 'zh';
  const ath = btcData && btcData.hero ? btcData.hero.peak_price : null;
  const athDate = btcData && btcData.hero ? btcData.hero.peak_date : '';
  if (livePrice === undefined) {
    meta.textContent = zh ? '行情载入中' : 'Loading the ticker';
    priceEl.textContent = '—';
    lines.innerHTML = '';
    return;
  }
  if (!livePrice) {
    meta.textContent = zh ? '行情暂无数据' : 'Ticker unavailable';
    priceEl.textContent = zh ? '暂无数据' : 'No data';
    lines.innerHTML = '<div class="live-line">' + (zh
      ? 'Binance、Kraken、Coinbase 都没有返回可用报价。这里不拿旧快照冒充现价，也不显示涨跌幅。上面的日线回撤仍然有效。'
      : 'Binance, Kraken, and Coinbase returned no usable quote. No stale snapshot is shown as the live price, and no change is invented. The daily-close history above still stands.') + '</div>';
    return;
  }
  const q = livePrice;
  const when = q.time_utc || q.received_utc;
  meta.textContent = q.exchange + ' · ' + q.pair + ' · ' + (zh ? '报价 ' : 'quote ') + q.quote + ' · UTC ' + when + (q.time_utc ? '' : (zh ? '（收到时间）' : ' (received)'));
  priceEl.textContent = moneyExact(q.price);
  const fromAth = ath ? ((q.price - ath) / ath) * 100 : null;
  const parts = [];
  parts.push('<div class="live-line">' + (zh ? '最新成交价距 ' : 'Last trade versus the ') + athDate + (zh ? ' 历史收盘高点 ' : ' closing high: ') + (fromAth == null ? '—' : formatChange(fromAth)) + '</div>');
  const changeText = formatTickerChange(q.change_24h_pct);
  const changeName = q.change_kind === 'utc_today'
    ? (zh ? 'UTC 今日涨跌' : 'Change since 00:00 UTC')
    : q.change_kind === 'rolling_24h'
      ? (zh ? '滚动 24 小时涨跌' : '24h rolling change')
      : null;
  // A missing change is omitted. A real 0 stays, because formatTickerChange(0) is "0.00%".
  if (changeText != null && changeName) {
    parts.push('<div class="live-line" data-change-kind="' + q.change_kind + '">' + changeName + ' ' + changeText + '</div>');
  }
  if (q.low_24h == null) {
    parts.push('<div class="live-line">' + (zh ? '这个来源没有 24 小时最低价。' : 'This source has no 24h low.') + '</div>');
  } else {
    const lowDD = ath ? ((q.low_24h - ath) / ath) * 100 : null;
    parts.push('<div class="live-line">' + (zh
      ? '滚动 24 小时最低价 ' + moneyExact(q.low_24h) + (lowDD == null ? '' : '（距收盘高点 ' + formatChange(lowDD) + '）') + '。这是过去 24 小时里出现过的最低成交，不是「今天某个时刻的日线低点」，也没有写入日线历史。'
      : 'Rolling 24h low ' + moneyExact(q.low_24h) + (lowDD == null ? '' : ' (' + formatChange(lowDD) + ' from the closing high)') + '. That is the lowest trade in the past 24 hours, not a daily-close low at a clock time, and it is not in the daily history.') + '</div>');
  }
  lines.innerHTML = parts.join('');
}

function updateStats() {
  const stats = btcData.statistics;
  
  const deepAvg = stats.deep_50_average_recovery_days;
  const deepMed = stats.deep_50_median_recovery_days;
  document.getElementById('statsGrid').innerHTML = `
    <div class="stat-card">
      <div class="stat-value">${stats.total_drawdowns}</div>
      <div class="stat-label zh">周期级回撤（≥10%，新高到再创新高）</div>
      <div class="stat-label en">ATH-cycle drawdowns ≥10%</div>
    </div>
    <div class="stat-card">
      <div class="stat-value">${stats.worst_drawdown_pct.toFixed(1)}%</div>
      <div class="stat-label zh">最大跌幅</div>
      <div class="stat-label en">Worst Drawdown</div>
    </div>
    <div class="stat-card">
      <div class="stat-value">${stats.average_drawdown_pct.toFixed(1)}%</div>
      <div class="stat-label zh">平均跌幅 · 中位 ${stats.median_drawdown_pct.toFixed(1)}%</div>
      <div class="stat-label en">Average · median ${stats.median_drawdown_pct.toFixed(1)}%</div>
    </div>
    <div class="stat-card">
      <div class="stat-value">${Math.round(stats.average_recovery_days || 0)}<span class="zh">天</span><span class="en">d</span></div>
      <div class="stat-label zh">已收复前高的平均恢复 · 中位 ${stats.median_recovery_days} 天</div>
      <div class="stat-label en">Mean recovery of crashes that retook the peak · median ${stats.median_recovery_days}d</div>
    </div>
    <div class="stat-card">
      <div class="stat-value">${deepAvg ? Math.round(deepAvg) : '—'}<span class="zh">天</span><span class="en">d</span></div>
      <div class="stat-label zh">跌幅≥50%且已收复：平均恢复 · 中位 ${deepMed || '—'} 天（${stats.deep_50_count} 次）</div>
      <div class="stat-label en">≥50% and recovered: mean recovery · median ${deepMed || '—'}d (n=${stats.deep_50_count})</div>
    </div>
  `;
}

function renderPriceChart() {
  const ctx = document.getElementById('priceChart');
  if (!ctx) return;
  
  const prices = btcData.daily_prices;
  if (!prices) return;
  const dates = Object.keys(prices).sort();
  
  // Sample for performance (every 7 days + crash dates + year boundaries)
  const crashDates = new Set(btcData.drawdowns.flatMap(d => [d.peak_date, d.trough_date]));
  const sampledDates = [];
  const sampledPrices = [];
  
  const prefix = [0];
  dates.forEach((date) => { prefix.push(prefix[prefix.length - 1] + prices[date]); });
  const indexOf = {};
  dates.forEach((date, i) => { indexOf[date] = i; });
  dates.forEach((date, i) => {
    const isYearBoundary = date.endsWith('-01-01');
    if (i === 0 || i === dates.length - 1 || i % 7 === 0 || crashDates.has(date) || isYearBoundary) {
      sampledDates.push(date);
      sampledPrices.push(prices[date]);
    }
  });
  const ma200 = sampledDates.map((date) => {
    const i = indexOf[date];
    if (i < 1399) return null;
    return (prefix[i + 1] - prefix[i + 1 - 1400]) / 1400;
  });
  
  if (priceChart) {
    priceChart.destroy();
  }
  
  // Prepare crash annotations (labels must exist on the category axis)
  const labelSet = new Set(sampledDates);
  const crashAnnotations = {};
  const shaded = btcData.drawdowns.filter(d => d.kind === 'local' || d.drawdown_pct <= -30);
  shaded.forEach((dd, idx) => {
    if (!labelSet.has(dd.peak_date) || !labelSet.has(dd.trough_date)) return;
    const narrative = narratives.crashes.find(n => 
      n.peak_date === dd.peak_date || n.trough_date === dd.trough_date
    );
    const name = narrative 
      ? (currentLang === 'zh' ? narrative.name_zh : narrative.name_en)
      : `Crash ${dd.drawdown_pct.toFixed(0)}%`;
    
    crashAnnotations[`crash${idx}`] = {
      type: 'box',
      xMin: dd.peak_date,
      xMax: dd.trough_date,
      backgroundColor: 'rgba(239, 68, 68, 0.1)',
      borderColor: 'rgba(239, 68, 68, 0.3)',
      borderWidth: 1,
      label: {
        content: name,
        enabled: false
      }
    };
  });
  
  priceChart = new Chart(ctx, {
    type: 'line',
    data: {
      labels: sampledDates,
      datasets: [{
        label: currentLang === 'zh' ? '收盘价' : 'Close',
        data: sampledPrices,
        borderColor: '#fb923c',
        backgroundColor: 'rgba(251, 146, 60, 0.08)',
        borderWidth: 2,
        pointRadius: 0,
        pointHoverRadius: 5,
        fill: true,
        tension: 0.1
      }, {
        label: currentLang === 'zh' ? '200周均线' : '200-week MA',
        data: ma200,
        borderColor: '#7dd3fc',
        borderWidth: 1.5,
        pointRadius: 0,
        pointHoverRadius: 4,
        fill: false,
        spanGaps: true,
        tension: 0.1
      }]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      interaction: {
        intersect: false,
        mode: 'index'
      },
      plugins: {
        legend: {
          display: true,
          labels: { color: '#d4d4d8', boxWidth: 12, font: { size: 12 } }
        },
        tooltip: {
          backgroundColor: 'rgba(20, 22, 28, 0.95)',
          titleColor: '#ffffff',
          bodyColor: '#d4d4d8',
          borderColor: 'rgba(251, 146, 60, 0.3)',
          borderWidth: 1,
          padding: 12,
          displayColors: false,
          callbacks: {
            title: function(context) {
              return context[0].label;
            },
            label: function(context) {
              const name = context.dataset.label ? context.dataset.label + '  ' : '';
              if (context.parsed.y == null) return name;
              return name + '$' + context.parsed.y.toLocaleString('en-US', {
                minimumFractionDigits: 2,
                maximumFractionDigits: 2
              });
            },
            afterBody: function(items) {
              const date = items[0].label;
              const hits = btcData.drawdowns.filter(d => {
                const end = d.intraday_low_date && d.intraday_low_date > d.trough_date ? d.intraday_low_date : d.trough_date;
                return d.peak_date <= date && date <= end;
              });
              if (!hits.length) return [];
              const hit = hits.sort((a, b) => a.drawdown_pct - b.drawdown_pct)[0];
              const narrative = narratives.crashes.find(n => n.peak_date === hit.peak_date && n.trough_date === hit.trough_date);
              const name = narrative
                ? (currentLang === 'zh' ? narrative.name_zh : narrative.name_en)
                : (hit.kind === 'local'
                  ? (currentLang === 'zh' ? '局部回撤' : 'local')
                  : (currentLang === 'zh' ? '周期回撤' : 'ATH cycle'));
              const rec = hit.recovery_days
                ? (currentLang === 'zh' ? `收复前高 ${hit.recovery_days} 天` : `retook peak in ${hit.recovery_days}d`)
                : (currentLang === 'zh' ? '尚未收复前高' : 'prior peak not yet retaken');
              const wick = hit.intraday_status === 'verified' && hit.intraday_low != null
                ? (currentLang === 'zh'
                  ? `盘中最低 ${hit.intraday_low_date} $${formatPrice(hit.intraday_low)} ${hit.intraday_exchange} ${hit.intraday_pair}，距同一收盘高点 ${hit.intraday_drawdown_pct.toFixed(1)}%`
                  : `Intraday low ${hit.intraday_low_date} $${formatPrice(hit.intraday_low)} ${hit.intraday_exchange} ${hit.intraday_pair}, ${hit.intraday_drawdown_pct.toFixed(1)}% from the same closing high`)
                : (currentLang === 'zh' ? '盘中最低未确认' : 'Intraday low unconfirmed');
              return [
                name,
                (currentLang === 'zh'
                  ? `收盘低点 ${hit.trough_date} $${formatPrice(hit.trough_price)}，跌幅 ${hit.drawdown_pct.toFixed(1)}%`
                  : `Closing low ${hit.trough_date} $${formatPrice(hit.trough_price)}, ${hit.drawdown_pct.toFixed(1)}%`),
                wick,
                (currentLang === 'zh' ? `高点到收盘低点 ${hit.days_to_trough} 天` : `${hit.days_to_trough} days, peak to closing low`),
                rec
              ];
            }
          }
        },
        annotation: {
          annotations: crashAnnotations
        }
      },
      scales: {
        x: {
          grid: {
            color: 'rgba(255, 255, 255, 0.05)'
          },
          ticks: {
            color: '#c4c4cc',
            maxRotation: 45,
            callback: function(value, index) {
              const label = this.getLabelForValue(value);
              // Show only years
              if (label.endsWith('-01-01')) {
                return label.substring(0, 4);
              }
              return '';
            }
          }
        },
        y: {
          type: 'logarithmic',
          grid: {
            color: 'rgba(255, 255, 255, 0.05)'
          },
          ticks: {
            color: '#c4c4cc',
            callback: function(value) {
              if (value === 1 || value === 10 || value === 100 || value === 1000 || 
                  value === 10000 || value === 100000) {
                return '$' + value.toLocaleString();
              }
              return '';
            }
          }
        }
      }
    }
  });
}

function ensureUnderwater() {
  if (btcData.underwater_data || !btcData.daily_prices) return;
  const dates = Object.keys(btcData.daily_prices).sort();
  const uw = {};
  let ath = 0;
  dates.forEach(date => {
    const price = btcData.daily_prices[date];
    if (price > ath) ath = price;
    uw[date] = { drawdown_pct: ath ? ((price - ath) / ath) * 100 : 0, ath: ath };
  });
  btcData.underwater_data = uw;
}

function renderUnderwaterChart() {
  const ctx = document.getElementById('underwaterChart');
  if (!ctx) return;
  ensureUnderwater();
  const underwater = btcData.underwater_data;
  if (!underwater) return;
  const dates = Object.keys(underwater).sort();
  
  // Sample
  const sampledDates = [];
  const sampledDrawdowns = [];
  
  dates.forEach((date, i) => {
    if (i % 7 === 0 || i === dates.length - 1) {
      sampledDates.push(date);
      sampledDrawdowns.push(underwater[date].drawdown_pct);
    }
  });
  
  if (underwaterChart) {
    underwaterChart.destroy();
  }
  
  underwaterChart = new Chart(ctx, {
    type: 'line',
    data: {
      labels: sampledDates,
      datasets: [{
        label: 'Drawdown from ATH (%)',
        data: sampledDrawdowns,
        borderColor: '#ef4444',
        backgroundColor: 'rgba(239, 68, 68, 0.2)',
        borderWidth: 2,
        pointRadius: 0,
        pointHoverRadius: 6,
        fill: true,
        tension: 0.1
      }]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      interaction: {
        intersect: false,
        mode: 'index'
      },
      plugins: {
        legend: {
          display: false
        },
        tooltip: {
          backgroundColor: 'rgba(20, 22, 28, 0.95)',
          titleColor: '#ffffff',
          bodyColor: '#d4d4d8',
          borderColor: 'rgba(239, 68, 68, 0.3)',
          borderWidth: 1,
          padding: 12,
          displayColors: false,
          callbacks: {
            title: function(context) {
              return context[0].label;
            },
            label: function(context) {
              return context.parsed.y.toFixed(2) + '%';
            }
          }
        }
      },
      scales: {
        x: {
          grid: {
            color: 'rgba(255, 255, 255, 0.05)'
          },
          ticks: {
            color: '#c4c4cc',
            maxRotation: 45,
            callback: function(value, index) {
              const label = this.getLabelForValue(value);
              if (label.endsWith('-01-01')) {
                return label.substring(0, 4);
              }
              return '';
            }
          }
        },
        y: {
          reverse: true,
          grid: {
            color: 'rgba(255, 255, 255, 0.05)'
          },
          ticks: {
            color: '#c4c4cc',
            callback: function(value) {
              return value.toFixed(0) + '%';
            }
          }
        }
      }
    }
  });
}

function findNarrative(dd) {
  const list = (narratives && narratives.crashes) || [];
  return list.find(n => n.id && n.id === dd.event_id)
    || list.find(n => n.peak_date === dd.peak_date && n.trough_date === dd.trough_date)
    || list.find(n => n.peak_date === dd.peak_date);
}

function filteredDrawdowns() {
  const year = document.getElementById('fYear') ? document.getElementById('fYear').value : 'all';
  const depth = document.getElementById('fDepth') ? Number(document.getElementById('fDepth').value) : 0;
  const status = document.getElementById('fStatus') ? document.getElementById('fStatus').value : 'all';
  const kind = document.getElementById('fKind') ? document.getElementById('fKind').value : 'all';
  return btcData.drawdowns.filter(dd => {
    if (year !== 'all' && !dd.peak_date.startsWith(year)) return false;
    if (depth && dd.drawdown_pct > -depth) return false;
    if (status === 'ongoing' && !dd.ongoing) return false;
    if (status === 'recovered' && !dd.recovery_days) return false;
    if (kind !== 'all' && dd.kind !== kind) return false;
    return true;
  }).sort((a, b) => a.drawdown_pct - b.drawdown_pct);
}

function fillYearFilter() {
  const sel = document.getElementById('fYear');
  if (!sel) return;
  if (sel.dataset.ready) {
    if (sel.options[0]) sel.options[0].textContent = currentLang === 'zh' ? '全部年份' : 'All years';
    return;
  }
  const years = [];
  btcData.drawdowns.forEach(dd => {
    const y = dd.peak_date.slice(0, 4);
    if (years.indexOf(y) < 0) years.push(y);
  });
  years.sort();
  const current = sel.value || 'all';
  sel.innerHTML = '<option value="all">' + (currentLang === 'zh' ? '全部年份' : 'All years') + '</option>' +
    years.map(y => '<option value="' + y + '">' + y + '</option>').join('');
  sel.value = [...sel.options].some(o => o.value === current) ? current : 'all';
  sel.dataset.ready = '1';
  ['fYear', 'fDepth', 'fStatus', 'fKind'].forEach(id => {
    const el = document.getElementById(id);
    if (el && !el.dataset.bound) {
      el.dataset.bound = '1';
      el.addEventListener('change', () => renderCrashCards());
    }
  });
}

function renderCrashCards() {
  const timeline = document.getElementById('crashesTimeline');
  if (!timeline) return;
  fillYearFilter();
  document.querySelectorAll('#crashesTimeline details[open]').forEach(el => openCards.add(el.id));
  const rows = filteredDrawdowns();
  timeline.innerHTML = rows.map(dd => {
    const isOngoing = dd.ongoing || false;
    
    const narrative = findNarrative(dd);
    
    const title = narrative 
      ? (currentLang === 'zh' ? narrative.name_zh : narrative.name_en)
      : `${dd.peak_date.substring(0,7)} ${currentLang === 'zh' ? '崩盘' : 'Crash'}`;
    
    const cause = narrative
      ? (currentLang === 'zh' ? narrative.cause_zh : narrative.cause_en)
      : (currentLang === 'zh' ? '触发原因未确认。价格来自日线收盘。' : 'Cause unconfirmed. Prices are daily closes.');
    const kindLabel = dd.kind === 'local'
      ? (currentLang === 'zh' ? '局部急跌' : 'Local')
      : (currentLang === 'zh' ? '周期回撤' : 'ATH cycle');
    const statusLabel = isOngoing
      ? (currentLang === 'zh' ? '进行中' : 'Open')
      : (dd.recovery_days ? (currentLang === 'zh' ? '已恢复' : 'Recovered') : (currentLang === 'zh' ? '未恢复' : 'Not recovered'));
    const eid = dd.event_id || ('ath-' + dd.peak_date);
    return `
      <article class="crash-card glass ${isOngoing ? 'ongoing' : ''}" id="event-${eid}">
        <details ${openCards.has('event-' + eid) ? 'open' : ''}>
        <summary>
        <div class="crash-header">
          <div>
            <div class="crash-title">
              ${title}
              <span class="badge">${kindLabel}</span>
              <span class="badge">${statusLabel}</span>
            </div>
            <div class="crash-dates">
              ${formatDate(dd.peak_date)} → ${formatDate(dd.trough_date)}
            </div>
          </div>
          <div class="crash-drawdown">${dd.drawdown_pct.toFixed(1)}%</div>
        </div>
        </summary>
        <div class="cause">${cause}</div>
        <div class="cause">${dd.intraday_note_zh && currentLang === 'zh' ? dd.intraday_note_zh : (dd.intraday_note_en || '')}</div>
        
        <div class="crash-metrics">
          <div class="metric">
            <div class="metric-value">$${formatPrice(dd.peak_price)}</div>
            <div class="metric-label">${currentLang === 'zh' ? '高点' : 'Peak'}</div>
          </div>
          <div class="metric">
            <div class="metric-value">$${formatPrice(dd.trough_price)}</div>
            <div class="metric-label">${currentLang === 'zh' ? '收盘低点' : 'Close low'}</div>
          </div>
          <div class="metric">
            <div class="metric-value">${dd.intraday_status === 'verified' && dd.intraday_low != null ? '$' + formatPrice(dd.intraday_low) : (currentLang === 'zh' ? '未确认' : 'Unconfirmed')}</div>
            <div class="metric-label">${currentLang === 'zh' ? '盘中最低' : 'Intraday low'}</div>
          </div>
          <div class="metric">
            <div class="metric-value">${dd.days_to_trough}</div>
            <div class="metric-label">${currentLang === 'zh' ? '跌落天数' : 'Days Down'}</div>
          </div>
          ${dd.rebound_20_days != null ? `
          <div class="metric">
            <div class="metric-value">${dd.rebound_20_days}</div>
            <div class="metric-label">${currentLang === 'zh' ? '+20%反弹' : '+20%'}</div>
          </div>
          ` : ''}
          ${dd.rebound_50_days != null ? `
          <div class="metric">
            <div class="metric-value">${dd.rebound_50_days}</div>
            <div class="metric-label">${currentLang === 'zh' ? '+50%反弹' : '+50%'}</div>
          </div>
          ` : ''}
          ${dd.recovery_days != null ? `
          <div class="metric">
            <div class="metric-value">${dd.recovery_days}</div>
            <div class="metric-label">${currentLang === 'zh' ? '完全恢复' : 'Recovery'}</div>
          </div>
          ` : isOngoing ? `
          <div class="metric">
            <div class="metric-value" style="color:var(--red);">
              ${currentLang === 'zh' ? '未恢复' : 'Not Yet'}
            </div>
            <div class="metric-label">${currentLang === 'zh' ? '恢复' : 'Recovery'}</div>
          </div>
          ` : ''}
          ${dd.fng_at_trough ? `
          <div class="metric">
            <div class="metric-value">${dd.fng_at_trough}</div>
            <div class="metric-label">${currentLang === 'zh' ? '恐慌指数' : 'F&G'}</div>
          </div>
          ` : ''}
          ${dd.distance_from_200wma_pct !== undefined ? `
          <div class="metric">
            <div class="metric-value">${dd.distance_from_200wma_pct.toFixed(0)}%</div>
            <div class="metric-label">${currentLang === 'zh' ? '距200周均线' : 'vs 200w MA'}</div>
          </div>
          ` : ''}
          ${dd.halving_at_trough && dd.halving_at_trough.days_since_halving != null ? `
          <div class="metric">
            <div class="metric-value">${dd.halving_at_trough.days_since_halving}</div>
            <div class="metric-label">${currentLang === 'zh' ? '减半后天数' : 'Days after halving'}</div>
          </div>
          ` : ''}
        </div>
        ${afterReturnsHtml(dd)}
        <div class="card-actions">
          <a href="#event-${eid}">${currentLang === 'zh' ? '这个事件的链接' : 'Link to this event'}</a>
          <button type="button" data-compare="${dd.peak_date}">${currentLang === 'zh' ? '放到熊市叠图' : 'Show on the bear chart'}</button>
        </div>
        </details>
      </article>
    `;
  }).join('');
  timeline.querySelectorAll('[data-compare]').forEach(btn => {
    btn.addEventListener('click', () => {
      if (window.compareEvent) window.compareEvent(btn.getAttribute('data-compare'));
      if (window.loadChart) window.loadChart('cycles');
    });
  });
  const hash = decodeURIComponent(location.hash || '');
  if (hash.indexOf('#event-') === 0) {
    const target = document.getElementById(hash.slice(1));
    if (target) {
      const details = target.querySelector('details');
      if (details) details.open = true;
      target.scrollIntoView({ block: 'start' });
    }
  }
}

function renderComparisonTable() {
  const table = document.getElementById('comparisonTable');
  
  const sorted = [...btcData.drawdowns].sort((a, b) => a.drawdown_pct - b.drawdown_pct);
  
  table.innerHTML = `
    <thead>
      <tr>
        <th class="zh">时间</th>
        <th class="en">Date</th>
        <th class="zh">跌幅</th>
        <th class="en">Drawdown</th>
        <th class="zh">天数</th>
        <th class="en">Days</th>
        <th class="zh">+20%</th>
        <th class="en">+20%</th>
        <th class="zh">+50%</th>
        <th class="en">+50%</th>
        <th class="zh">恢复</th>
        <th class="en">Recovery</th>
        <th class="zh">高点</th>
        <th class="en">Peak</th>
        <th class="zh">收盘低点</th>
        <th class="en">Close low</th>
        <th class="zh">盘中最低</th>
        <th class="en">Intraday low</th>
      </tr>
    </thead>
    <tbody>
      ${sorted.map(dd => {
        const isOngoing = dd.ongoing || false;
        const rowClass = isOngoing ? 'table-ongoing' : '';
        
        return `
          <tr class="${rowClass}">
            <td>${formatDateShort(dd.peak_date)} → ${formatDateShort(dd.trough_date)}</td>
            <td style="color:var(--red);font-weight:700;">${dd.drawdown_pct.toFixed(1)}%</td>
            <td>${dd.days_to_trough}</td>
            <td>${dd.rebound_20_days != null ? dd.rebound_20_days : '—'}</td>
            <td>${dd.rebound_50_days != null ? dd.rebound_50_days : '—'}</td>
            <td>${dd.recovery_days != null ? dd.recovery_days : (isOngoing ? (currentLang === 'zh' ? '未恢复' : 'Ongoing') : '—')}</td>
            <td>$${formatPrice(dd.peak_price)}</td>
            <td>$${formatPrice(dd.trough_price)}</td>
            <td>${dd.intraday_status === 'verified' && dd.intraday_low != null ? (dd.intraday_low_date + ' $' + formatPrice(dd.intraday_low)) : (currentLang === 'zh' ? '未确认' : 'Unconfirmed')}</td>
          </tr>
        `;
      }).join('')}
    </tbody>
  `;
}

function renderComparisonChart() {
  const topCrashes = [...btcData.drawdowns]
    .sort((a, b) => a.drawdown_pct - b.drawdown_pct)
    .slice(0, 10);
  
  const labels = topCrashes.map(dd => dd.peak_date.substring(0, 7));
  const drawdowns = topCrashes.map(dd => Math.abs(dd.drawdown_pct));
  const recoveries = topCrashes.map(dd => dd.recovery_days || 0);
  
  const canvas = document.getElementById('comparisonChartCanvas');
  if (canvas) {
    if (comparisonChart) comparisonChart.destroy();
    comparisonChart = new Chart(canvas, {
      type: 'bar',
      data: {
        labels: labels,
        datasets: [
          {
            label: currentLang === 'zh' ? '跌幅%' : 'Drawdown %',
            data: drawdowns,
            backgroundColor: 'rgba(239, 68, 68, 0.7)',
            yAxisID: 'y'
          },
          {
            label: currentLang === 'zh' ? '恢复天数' : 'Recovery Days',
            data: recoveries,
            backgroundColor: 'rgba(251, 146, 60, 0.7)',
            yAxisID: 'y1'
          }
        ]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        scales: {
          y: {
            type: 'linear',
            position: 'left',
            title: { display: true, text: currentLang === 'zh' ? '跌幅%' : 'Drawdown %', color: '#d4d4d8' },
            ticks: { color: '#c4c4cc' },
            grid: { color: 'rgba(255,255,255,0.05)' }
          },
          y1: {
            type: 'linear',
            position: 'right',
            title: { display: true, text: currentLang === 'zh' ? '恢复天数' : 'Recovery Days', color: '#d4d4d8' },
            ticks: { color: '#c4c4cc' },
            grid: { drawOnChartArea: false }
          },
          x: {
            ticks: { color: '#c4c4cc' },
            grid: { color: 'rgba(255,255,255,0.05)' }
          }
        },
        plugins: {
          legend: {
            labels: { color: '#d4d4d8' }
          }
        }
      }
    });
  }
}

function renderBuyHoldTable() {
  const container = document.getElementById('buyHoldTable');
  if (!container || !btcData.buy_hold_strategies) return;
  
  const strategies = btcData.buy_hold_strategies;
  
  container.innerHTML = `
    <table>
      <thead>
        <tr>
          <th class="zh">买入时机</th>
          <th class="en">Buy Signal</th>
          <th class="zh">持有期</th>
          <th class="en">Hold Period</th>
          <th class="zh">平均回报</th>
          <th class="en">Avg Return</th>
          <th class="zh">中位数</th>
          <th class="en">Median</th>
          <th class="zh">胜率</th>
          <th class="en">Win Rate</th>
          <th class="zh">已到期</th>
          <th class="en">Matured</th>
          <th class="zh">未到期</th>
          <th class="en">Open</th>
          <th class="zh">交易次数</th>
          <th class="en">Trades</th>
          <th class="zh">独立周期</th>
          <th class="en">Cycles</th>
        </tr>
      </thead>
      <tbody>
        ${strategies.map(s => `
          <tr>
            <td class="zh">-${s.drawdown_level}% 距当时高点</td>
            <td class="en">-${s.drawdown_level}% from the high</td>
            <td>${s.hold_years.toFixed(1)}${currentLang === 'zh' ? '年' : 'y'}</td>
            <td style="color:${s.avg_return > 0 ? 'var(--green)' : 'var(--red)'};font-weight:700;">
              ${s.avg_return == null ? '—' : formatChange(s.avg_return)}
            </td>
            <td>${s.median_return == null ? '—' : formatChange(s.median_return)}</td>
            <td>${s.win_rate == null ? '—' : (s.win_rate === 0 ? '0%' : s.win_rate.toFixed(0) + '%')}</td>
            <td>${s.sample_size}</td>
            <td>${s.immature_count == null ? '—' : s.immature_count}</td>
            <td>${s.trade_count == null ? s.sample_size : s.trade_count}</td>
            <td>${s.cycle_count == null ? '—' : s.cycle_count}</td>
          </tr>
        `).join('')}
      </tbody>
    </table>
  `;
}

// Tooltip functions
function showCardTooltip(e) {
  const card = e.currentTarget;
  const tooltip = document.getElementById('tooltip');
  const title = document.getElementById('tooltipTitle');
  const content = document.getElementById('tooltipContent');
  
  const peak = card.getAttribute('data-peak');
  const trough = card.getAttribute('data-trough');
  const drawdown = card.getAttribute('data-drawdown');
  const recovery = card.getAttribute('data-recovery');
  const fng = card.getAttribute('data-fng');
  const ma200w = card.getAttribute('data-200wma');
  const halving = card.getAttribute('data-halving');
  
  title.textContent = `${peak} → ${trough}`;
  
  content.innerHTML = `
    <div class="tooltip-row">
      <span>${currentLang === 'zh' ? '跌幅' : 'Drawdown'}:</span>
      <strong style="color:var(--red);">${parseFloat(drawdown).toFixed(2)}%</strong>
    </div>
    ${recovery !== 'ongoing' && recovery !== 'N/A' ? `
    <div class="tooltip-row">
      <span>${currentLang === 'zh' ? '恢复' : 'Recovery'}:</span>
      <strong>${recovery} ${currentLang === 'zh' ? '天' : 'd'}</strong>
    </div>
    ` : ''}
    ${fng !== 'N/A' ? `
    <div class="tooltip-row">
      <span>${currentLang === 'zh' ? '恐慌指数' : 'Fear & Greed'}:</span>
      <strong>${fng}</strong>
    </div>
    ` : ''}
    ${ma200w !== 'N/A' ? `
    <div class="tooltip-row">
      <span>${currentLang === 'zh' ? '距200周均线' : 'vs 200w MA'}:</span>
      <strong>${parseFloat(ma200w).toFixed(1)}%</strong>
    </div>
    ` : ''}
    ${halving !== 'N/A' ? `
    <div class="tooltip-row">
      <span>${currentLang === 'zh' ? '减半后天数' : 'Days post-halving'}:</span>
      <strong>${halving}</strong>
    </div>
    ` : ''}
  `;
  
  tooltip.classList.add('show');
  updateTooltipPosition(e);
}

function updateTooltipPosition(e) {
  const tooltip = document.getElementById('tooltip');
  if (!tooltip.classList.contains('show')) return;
  
  tooltip.style.left = (e.clientX + 20) + 'px';
  tooltip.style.top = (e.clientY + 20) + 'px';
}

function hideTooltip() {
  document.getElementById('tooltip').classList.remove('show');
}

// Utility functions
function formatDate(dateStr) {
  const parts = String(dateStr).split('-');
  const y = Number(parts[0]);
  const m = Number(parts[1]);
  const d = Number(parts[2]);
  if (currentLang === 'zh') return y + '年' + m + '月' + d + '日';
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  return months[m - 1] + ' ' + d + ', ' + y;
}

function formatDateShort(dateStr) {
  return dateStr.substring(0, 10);
}

function formatPrice(price) {
  if (price >= 1000) {
    return price.toLocaleString('en-US', { maximumFractionDigits: 0 });
  } else if (price >= 10) {
    return price.toLocaleString('en-US', { maximumFractionDigits: 2 });
  } else {
    return price.toLocaleString('en-US', { maximumFractionDigits: 4 });
  }
}

// Initialize
function loadScript(src) {
  return new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = src;
    s.onload = () => resolve();
    s.onerror = () => reject(new Error(src));
    document.head.appendChild(s);
  });
}

function ensureChartJs() {
  if (window.Chart) return Promise.resolve();
  if (!chartJsPromise) {
    chartJsPromise = loadScript('https://cdn.jsdelivr.net/npm/chart.js@4.4.1/dist/chart.umd.min.js')
      .then(() => loadScript('https://cdn.jsdelivr.net/npm/chartjs-plugin-annotation@3.0.1/dist/chartjs-plugin-annotation.min.js'))
      .then(() => {
        Chart.defaults.font.family = '"PingFang SC","Noto Sans SC","Microsoft YaHei",system-ui,sans-serif';
        Chart.defaults.font.size = 13;
        Chart.defaults.color = '#c4c4cc';
        if (Chart.defaults.plugins && Chart.defaults.plugins.tooltip) {
          Chart.defaults.plugins.tooltip.bodyFont = { size: 13 };
          Chart.defaults.plugins.tooltip.titleFont = { size: 14 };
          Chart.defaults.plugins.tooltip.padding = 10;
        }
      });
  }
  return chartJsPromise;
}

function ensureSeries() {
  if (btcData && btcData.daily_prices) return Promise.resolve();
  if (!seriesPromise) {
    seriesPromise = fetchJson('series.json', 20000).then(data => {
      const map = {};
      data.dates.forEach((date, i) => { map[date] = data.closes[i]; });
      btcData.daily_prices = map;
    }).catch(err => {
      seriesPromise = null;
      throw err;
    });
  }
  return seriesPromise;
}

function ensureIndicators() {
  if (window.indicators) return Promise.resolve();
  if (!indicatorPromise) {
    indicatorPromise = fetchJson('indicators.json', 20000).then(data => {
      window.indicators = data;
    }).catch(err => {
      indicatorPromise = null;
      throw err;
    });
  }
  return indicatorPromise;
}

async function loadChart(id) {
  try {
    if (id === 'fng' || id === 'onchain') {
      await ensureChartJs();
      await ensureIndicators();
      if (id === 'fng' && window.renderFng) window.renderFng();
      if (id === 'onchain' && window.renderOnchain) window.renderOnchain();
      return;
    }
    await ensureChartJs();
    await ensureSeries();
    if (id === 'price') renderPriceChart();
    if (id === 'underwater') renderUnderwaterChart();
    if (id === 'cycles' && window.renderCycle) window.renderCycle();
    if (id === 'halving' && window.renderHalving) window.renderHalving();
    if (id === 'scatter') renderComparisonChart();
    if (id === 'heatmap' && window.renderHeatmap) window.renderHeatmap();
    if (id === 'drops' && window.renderDrops) window.renderDrops();
  } catch (err) {
    console.error('chart', id, err);
  }
}

window.loadChart = loadChart;

function setupLazy() {
  if (lazyReady) return;
  lazyReady = true;
  const io = new IntersectionObserver(entries => {
    entries.forEach(entry => {
      if (!entry.isIntersecting) return;
      io.unobserve(entry.target);
      loadChart(entry.target.id);
    });
  }, { rootMargin: '240px' });
  ['price', 'underwater', 'cycles', 'halving', 'scatter', 'fng', 'onchain', 'heatmap', 'drops'].forEach(id => {
    const el = document.getElementById(id);
    if (el) io.observe(el);
  });
  document.querySelectorAll('a[href="#cycles"]').forEach(a => {
    a.addEventListener('click', () => loadChart('cycles'));
  });
}

document.addEventListener('DOMContentLoaded', () => {
  loadData();
});
