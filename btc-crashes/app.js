// Bitcoin Crash History - Complete rewrite with all features
// Real daily data, live price, crash markers, tooltips, metrics

let btcData = null;
let narratives = null;
let currentLang = 'zh';
let priceChart = null;
let underwaterChart = null;
let livePrice = null;

// Fetch live BTC price client-side
async function fetchLivePrice() {
  try {
    const response = await fetch('https://api.binance.com/api/v3/ticker/24hr?symbol=BTCUSDT');
    const data = await response.json();
    return {
      price: parseFloat(data.lastPrice),
      low_24h: parseFloat(data.lowPrice),
      high_24h: parseFloat(data.highPrice),
      change_24h_pct: parseFloat(data.priceChangePercent)
    };
  } catch (e) {
    // Fallback to Coinbase
    try {
      const response = await fetch('https://api.coinbase.com/v2/prices/BTC-USD/spot');
      const data = await response.json();
      return {
        price: parseFloat(data.data.amount),
        low_24h: null,
        high_24h: null,
        change_24h_pct: null
      };
    } catch (e2) {
      console.error('Could not fetch live price:', e, e2);
      return null;
    }
  }
}

// Language toggle
document.querySelectorAll('[data-lang-btn]').forEach(btn => {
  btn.addEventListener('click', () => {
    const lang = btn.getAttribute('data-lang-btn');
    currentLang = lang;
    document.body.setAttribute('data-lang', lang);
    document.querySelectorAll('.lang-btn').forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
    
    if (btcData && narratives) {
      renderAll();
    }
  });
});

// Load data
async function loadData() {
  try {
    const [btcResponse, narrativesResponse] = await Promise.all([
      fetch('btc_data.json'),
      fetch('crash_narratives.json'),
      fetchLivePrice()
    ]);
    
    btcData = await btcResponse.json();
    narratives = await narrativesResponse.json();
    livePrice = await fetchLivePrice();
    
    // Update ongoing crash with live price if newer
    if (livePrice && btcData.drawdowns) {
      const ongoing = btcData.drawdowns.find(d => d.ongoing);
      if (ongoing && livePrice.price < ongoing.trough_price) {
        ongoing.trough_price = livePrice.price;
        ongoing.trough_date = new Date().toISOString().split('T')[0];
        ongoing.drawdown_pct = ((livePrice.price - ongoing.peak_price) / ongoing.peak_price) * 100;
      }
    }
    
    console.log('✅ Data loaded:', {
      days: btcData.total_days,
      crashes: btcData.drawdowns.length,
      livePrice: livePrice?.price
    });
    
    renderAll();
  } catch (error) {
    console.error('❌ Error loading data:', error);
  }
}

function renderAll() {
  updateHero();
  updateStats();
  renderPriceChart();
  renderUnderwaterChart();
  renderCrashCards();
  renderComparisonTable();
  renderComparisonChart();
  renderBuyHoldTable();
}

function updateHero() {
  const price = livePrice?.price || btcData.current_metrics?.price || 0;
  const change24h = livePrice?.change_24h_pct || btcData.current_metrics?.change_24h_pct || 0;
  
  // Find current drawdown from ATH
  const dates = Object.keys(btcData.daily_prices).sort();
  let ath = 0;
  for (const date of dates) {
    const p = btcData.daily_prices[date];
    if (p > ath) ath = p;
  }
  
  const currentDD = ((price - ath) / ath) * 100;
  
  document.getElementById('currentPrice').textContent = `$${price.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  })}`;
  
  const changeEl = document.getElementById('priceChange');
  changeEl.className = `price-change ${change24h < 0 ? 'down' : 'up'}`;
  changeEl.innerHTML = `
    <span class="zh">24h: ${change24h.toFixed(1)}% · 距ATH ${currentDD.toFixed(1)}%</span>
    <span class="en">24h: ${change24h.toFixed(1)}% · From ATH ${currentDD.toFixed(1)}%</span>
  `;
}

function updateStats() {
  const stats = btcData.statistics;
  
  document.getElementById('statsGrid').innerHTML = `
    <div class="stat-card">
      <div class="stat-value">${stats.total_drawdowns}</div>
      <div class="stat-label zh">重大崩盘</div>
      <div class="stat-label en">Major Crashes</div>
    </div>
    <div class="stat-card">
      <div class="stat-value">${stats.worst_drawdown_pct.toFixed(1)}%</div>
      <div class="stat-label zh">最大跌幅</div>
      <div class="stat-label en">Worst Drawdown</div>
    </div>
    <div class="stat-card">
      <div class="stat-value">${stats.average_drawdown_pct.toFixed(1)}%</div>
      <div class="stat-label zh">平均跌幅</div>
      <div class="stat-label en">Average Drawdown</div>
    </div>
    <div class="stat-card">
      <div class="stat-value">${Math.round(stats.average_recovery_days || 0)}<span class="zh">天</span><span class="en">d</span></div>
      <div class="stat-label zh">平均恢复（已恢复崩盘）</div>
      <div class="stat-label en">Avg Recovery (Recovered)</div>
    </div>
  `;
}

function renderPriceChart() {
  const ctx = document.getElementById('priceChart');
  if (!ctx) return;
  
  const prices = btcData.daily_prices;
  const dates = Object.keys(prices).sort();
  
  // Sample for performance (every 7 days + crash dates + year boundaries)
  const crashDates = new Set(btcData.drawdowns.flatMap(d => [d.peak_date, d.trough_date]));
  const sampledDates = [];
  const sampledPrices = [];
  
  dates.forEach((date, i) => {
    const isYearBoundary = date.endsWith('-01-01');
    if (i === 0 || i === dates.length - 1 || i % 7 === 0 || crashDates.has(date) || isYearBoundary) {
      sampledDates.push(date);
      sampledPrices.push(prices[date]);
    }
  });
  
  if (priceChart) {
    priceChart.destroy();
  }
  
  // Prepare crash annotations
  const crashAnnotations = {};
  btcData.drawdowns.slice(0, 10).forEach((dd, idx) => {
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
        label: 'BTC Price (USD)',
        data: sampledPrices,
        borderColor: '#fb923c',
        backgroundColor: 'rgba(251, 146, 60, 0.1)',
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
          bodyColor: '#a1a1aa',
          borderColor: 'rgba(251, 146, 60, 0.3)',
          borderWidth: 1,
          padding: 12,
          displayColors: false,
          callbacks: {
            title: function(context) {
              return context[0].label;
            },
            label: function(context) {
              return '$' + context.parsed.y.toLocaleString('en-US', {
                minimumFractionDigits: 2,
                maximumFractionDigits: 2
              });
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
            color: '#71717a',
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
            color: '#71717a',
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

function renderUnderwaterChart() {
  const ctx = document.getElementById('underwaterChart');
  if (!ctx) return;
  
  const underwater = btcData.underwater_data;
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
          bodyColor: '#a1a1aa',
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
            color: '#71717a',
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
            color: '#71717a',
            callback: function(value) {
              return value.toFixed(0) + '%';
            }
          }
        }
      }
    }
  });
}

function renderCrashCards() {
  const timeline = document.getElementById('crashesTimeline');
  
  // Top 10 worst crashes
  const topCrashes = [...btcData.drawdowns]
    .sort((a, b) => a.drawdown_pct - b.drawdown_pct)
    .slice(0, 10);
  
  timeline.innerHTML = topCrashes.map(dd => {
    const isOngoing = dd.ongoing || false;
    
    const narrative = narratives.crashes.find(n => 
      n.peak_date === dd.peak_date || n.trough_date === dd.trough_date ||
      (Math.abs(new Date(n.peak_date) - new Date(dd.peak_date)) < 7*86400000)
    );
    
    const title = narrative 
      ? (currentLang === 'zh' ? narrative.name_zh : narrative.name_en)
      : `${dd.peak_date.substring(0,7)} ${currentLang === 'zh' ? '崩盘' : 'Crash'}`;
    
    const cause = narrative 
      ? (currentLang === 'zh' ? narrative.cause_zh : narrative.cause_en)
      : '';
    
    return `
      <div class="crash-card ${isOngoing ? 'ongoing' : ''}" 
           data-peak="${dd.peak_date}" 
           data-trough="${dd.trough_date}"
           data-drawdown="${dd.drawdown_pct}"
           data-recovery="${dd.recovery_days || 'ongoing'}"
           data-fng="${dd.fng_at_trough || 'N/A'}"
           data-200wma="${dd.distance_from_200wma_pct || 'N/A'}"
           data-halving="${dd.halving_at_trough?.days_since_halving || 'N/A'}">
        <div class="crash-header">
          <div>
            <div class="crash-title">
              ${title}
              ${isOngoing ? `<span style="color: var(--red); font-size: 16px; margin-left: 8px;">
                ${currentLang === 'zh' ? '[正在发生]' : '[ONGOING]'}
              </span>` : ''}
            </div>
            <div class="crash-dates">
              ${formatDate(dd.peak_date)} → ${formatDate(dd.trough_date)}
            </div>
            ${cause ? `<div style="margin-top:8px;font-size:13px;color:var(--text-muted);">${cause}</div>` : ''}
          </div>
          <div class="crash-drawdown">${dd.drawdown_pct.toFixed(1)}%</div>
        </div>
        
        <div class="crash-metrics">
          <div class="metric">
            <div class="metric-value">$${formatPrice(dd.peak_price)}</div>
            <div class="metric-label">${currentLang === 'zh' ? '高点' : 'Peak'}</div>
          </div>
          <div class="metric">
            <div class="metric-value">$${formatPrice(dd.trough_price)}</div>
            <div class="metric-label">${currentLang === 'zh' ? '低点' : 'Trough'}</div>
          </div>
          <div class="metric">
            <div class="metric-value">${dd.days_to_trough}</div>
            <div class="metric-label">${currentLang === 'zh' ? '跌落天数' : 'Days Down'}</div>
          </div>
          ${dd.rebound_20_days ? `
          <div class="metric">
            <div class="metric-value">${dd.rebound_20_days}</div>
            <div class="metric-label">${currentLang === 'zh' ? '+20%反弹' : '+20%'}</div>
          </div>
          ` : ''}
          ${dd.rebound_50_days ? `
          <div class="metric">
            <div class="metric-value">${dd.rebound_50_days}</div>
            <div class="metric-label">${currentLang === 'zh' ? '+50%反弹' : '+50%'}</div>
          </div>
          ` : ''}
          ${dd.recovery_days ? `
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
            <div class="metric-label">${currentLang === 'zh' ? '距200周MA' : 'vs 200w MA'}</div>
          </div>
          ` : ''}
        </div>
      </div>
    `;
  }).join('');
  
  // Add tooltips
  document.querySelectorAll('.crash-card').forEach(card => {
    card.addEventListener('mouseenter', showCardTooltip);
    card.addEventListener('mousemove', updateTooltipPosition);
    card.addEventListener('mouseleave', hideTooltip);
  });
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
        <th class="zh">低点</th>
        <th class="en">Trough</th>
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
            <td>${dd.rebound_20_days || '—'}</td>
            <td>${dd.rebound_50_days || '—'}</td>
            <td>${dd.recovery_days || (isOngoing ? (currentLang === 'zh' ? '未恢复' : 'Ongoing') : '—')}</td>
            <td>$${formatPrice(dd.peak_price)}</td>
            <td>$${formatPrice(dd.trough_price)}</td>
          </tr>
        `;
      }).join('')}
    </tbody>
  `;
}

function renderComparisonChart() {
  const container = document.getElementById('comparisonChart');
  if (!container) return;
  
  const topCrashes = [...btcData.drawdowns]
    .sort((a, b) => a.drawdown_pct - b.drawdown_pct)
    .slice(0, 10);
  
  const labels = topCrashes.map(dd => dd.peak_date.substring(0, 7));
  const drawdowns = topCrashes.map(dd => Math.abs(dd.drawdown_pct));
  const recoveries = topCrashes.map(dd => dd.recovery_days || 0);
  
  const canvas = document.getElementById('comparisonChartCanvas');
  if (canvas) {
    new Chart(canvas, {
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
            title: { display: true, text: currentLang === 'zh' ? '跌幅%' : 'Drawdown %', color: '#a1a1aa' },
            ticks: { color: '#71717a' },
            grid: { color: 'rgba(255,255,255,0.05)' }
          },
          y1: {
            type: 'linear',
            position: 'right',
            title: { display: true, text: currentLang === 'zh' ? '恢复天数' : 'Recovery Days', color: '#a1a1aa' },
            ticks: { color: '#71717a' },
            grid: { drawOnChartArea: false }
          },
          x: {
            ticks: { color: '#71717a' },
            grid: { color: 'rgba(255,255,255,0.05)' }
          }
        },
        plugins: {
          legend: {
            labels: { color: '#a1a1aa' }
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
          <th class="zh">样本</th>
          <th class="en">Samples</th>
        </tr>
      </thead>
      <tbody>
        ${strategies.map(s => `
          <tr>
            <td class="zh">-${s.drawdown_level}% 距ATH</td>
            <td class="en">-${s.drawdown_level}% from ATH</td>
            <td>${s.hold_years.toFixed(1)}${currentLang === 'zh' ? '年' : 'y'}</td>
            <td style="color:${s.avg_return > 0 ? 'var(--green)' : 'var(--red)'};font-weight:700;">
              ${s.avg_return > 0 ? '+' : ''}${s.avg_return.toFixed(1)}%
            </td>
            <td>${s.median_return > 0 ? '+' : ''}${s.median_return.toFixed(1)}%</td>
            <td>${s.win_rate.toFixed(0)}%</td>
            <td>${s.sample_size}</td>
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
      <span>${currentLang === 'zh' ? '距200周MA' : 'vs 200w MA'}:</span>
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
  const date = new Date(dateStr);
  if (currentLang === 'zh') {
    return `${date.getFullYear()}年${date.getMonth() + 1}月${date.getDate()}日`;
  } else {
    return date.toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' });
  }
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
document.addEventListener('DOMContentLoaded', () => {
  console.log('🚀 Loading Bitcoin Crash History...');
  loadData();
  
  // Update live price every 30 seconds
  setInterval(async () => {
    const newPrice = await fetchLivePrice();
    if (newPrice) {
      livePrice = newPrice;
      updateHero();
    }
  }, 30000);
});
