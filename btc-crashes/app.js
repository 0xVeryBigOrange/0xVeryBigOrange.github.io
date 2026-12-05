// Bitcoin Crash History - Interactive Data Visualization
// Fixed version without date adapter dependency

let btcData = null;
let narratives = null;
let currentLang = 'zh';
let priceChart = null;
let underwaterChart = null;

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
      fetch('crash_narratives.json')
    ]);
    
    btcData = await btcResponse.json();
    narratives = await narrativesResponse.json();
    
    console.log('✅ Data loaded:', {
      days: btcData.total_days,
      crashes: btcData.drawdowns.length
    });
    
    renderAll();
  } catch (error) {
    console.error('❌ Error loading data:', error);
    document.getElementById('crashesTimeline').innerHTML = `
      <div style="text-align: center; padding: 40px; color: var(--text-muted);">
        <p>❌ ${currentLang === 'zh' ? '数据加载失败' : 'Failed to load data'}</p>
      </div>
    `;
  }
}

function renderAll() {
  updateStats();
  renderPriceChart();
  renderUnderwaterChart();
  renderCrashCards();
  renderComparisonTable();
}

function updateStats() {
  const stats = btcData.statistics;
  const drawdowns = btcData.drawdowns;
  const current = btcData.current_metrics;
  
  // Find current drawdown
  const ongoing = drawdowns.find(d => d.ongoing);
  const currentDD = ongoing ? ongoing.drawdown_pct : 0;
  
  document.getElementById('statsGrid').innerHTML = `
    <div class="stat-card">
      <div class="stat-value">${stats.total_drawdowns_over_10pct}</div>
      <div class="stat-label zh">重大崩盘次数</div>
      <div class="stat-label en">Major Crashes</div>
    </div>
    <div class="stat-card">
      <div class="stat-value">${stats.worst_drawdown.toFixed(1)}%</div>
      <div class="stat-label zh">最大跌幅</div>
      <div class="stat-label en">Worst Drawdown</div>
    </div>
    <div class="stat-card">
      <div class="stat-value">${stats.average_drawdown_pct.toFixed(1)}%</div>
      <div class="stat-label zh">平均跌幅</div>
      <div class="stat-label en">Average Drawdown</div>
    </div>
    <div class="stat-card">
      <div class="stat-value">${Math.round(stats.average_recovery_days)}<span class="zh">天</span><span class="en">d</span></div>
      <div class="stat-label zh">平均恢复时间</div>
      <div class="stat-label en">Avg Recovery Time</div>
    </div>
  `;
  
  // Update current price
  document.getElementById('currentPrice').textContent = `$${current.price.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  })}`;
  
  const changeEl = document.getElementById('priceChange');
  const change24h = current.price_change_24h_pct || -16.2;
  changeEl.className = `price-change ${change24h < 0 ? 'down' : 'up'}`;
  changeEl.innerHTML = `
    <span class="zh">24h: ${change24h.toFixed(1)}% · 距ATH ${currentDD.toFixed(1)}%</span>
    <span class="en">24h: ${change24h.toFixed(1)}% · From ATH ${currentDD.toFixed(1)}%</span>
  `;
}

function renderPriceChart() {
  const ctx = document.getElementById('priceChart');
  if (!ctx) return;
  
  const prices = btcData.daily_prices;
  const dates = Object.keys(prices).sort();
  
  // Sample data for performance (every 7 days + crash dates)
  const crashDates = new Set(btcData.drawdowns.flatMap(d => [d.peak_date, d.trough_date]));
  const sampledDates = [];
  const sampledPrices = [];
  
  dates.forEach((date, i) => {
    if (i === 0 || i === dates.length - 1 || i % 7 === 0 || crashDates.has(date)) {
      sampledDates.push(date);
      sampledPrices.push(prices[date].price);
    }
  });
  
  if (priceChart) {
    priceChart.destroy();
  }
  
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
              // Show every Nth label to avoid crowding
              if (index % Math.ceil(sampledDates.length / 10) === 0) {
                return label.substring(0, 7);  // YYYY-MM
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
  
  // Sample for performance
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
              if (index % Math.ceil(sampledDates.length / 10) === 0) {
                return label.substring(0, 7);
              }
              return '';
            }
          }
        },
        y: {
          reverse: true,  // Show negative drawdowns going down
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
  
  // Get top 10 worst crashes
  const topCrashes = [...btcData.drawdowns]
    .sort((a, b) => a.drawdown_pct - b.drawdown_pct)
    .slice(0, 10);
  
  timeline.innerHTML = topCrashes.map(dd => {
    const isOngoing = dd.ongoing || false;
    
    // Try to match with narratives
    const narrative = narratives.crashes.find(n => 
      n.peak_date === dd.peak_date || 
      n.trough_date === dd.trough_date ||
      (n.peak_date >= dd.peak_date && n.trough_date <= dd.trough_date)
    );
    
    const title = narrative 
      ? (currentLang === 'zh' ? narrative.name_zh : narrative.name_en)
      : `${dd.peak_date.substring(0,7)} ${currentLang === 'zh' ? '崩盘' : 'Crash'}`;
    
    return `
      <div class="crash-card ${isOngoing ? 'ongoing' : ''}" data-peak="${dd.peak_date}" data-trough="${dd.trough_date}">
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
            <div class="metric-label">${currentLang === 'zh' ? '+20%反弹' : '+20% Rebound'}</div>
          </div>
          ` : ''}
          ${dd.rebound_50_days ? `
          <div class="metric">
            <div class="metric-value">${dd.rebound_50_days}</div>
            <div class="metric-label">${currentLang === 'zh' ? '+50%反弹' : '+50% Rebound'}</div>
          </div>
          ` : ''}
          ${dd.recovery_days ? `
          <div class="metric">
            <div class="metric-value">${dd.recovery_days}</div>
            <div class="metric-label">${currentLang === 'zh' ? '完全恢复' : 'Full Recovery'}</div>
          </div>
          ` : isOngoing ? `
          <div class="metric">
            <div class="metric-value" style="color: var(--red);">
              ${currentLang === 'zh' ? '未恢复' : 'Not Yet'}
            </div>
            <div class="metric-label">${currentLang === 'zh' ? '恢复状态' : 'Recovery'}</div>
          </div>
          ` : ''}
        </div>
      </div>
    `;
  }).join('');
  
  // Add hover tooltips to cards
  document.querySelectorAll('.crash-card').forEach(card => {
    card.addEventListener('mouseenter', (e) => {
      const peak = card.getAttribute('data-peak');
      const trough = card.getAttribute('data-trough');
      const dd = btcData.drawdowns.find(d => d.peak_date === peak && d.trough_date === trough);
      
      if (dd) {
        showTooltip(e, dd);
      }
    });
    
    card.addEventListener('mousemove', (e) => {
      updateTooltipPosition(e);
    });
    
    card.addEventListener('mouseleave', () => {
      hideTooltip();
    });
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
        <th class="zh">高点→低点天数</th>
        <th class="en">Days to Trough</th>
        <th class="zh">+20%反弹</th>
        <th class="en">+20% Rebound</th>
        <th class="zh">+50%反弹</th>
        <th class="en">+50% Rebound</th>
        <th class="zh">完全恢复</th>
        <th class="en">Full Recovery</th>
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
            <td style="color: var(--red); font-weight: 700;">${dd.drawdown_pct.toFixed(1)}%</td>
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

// Tooltip functions
function showTooltip(e, dd) {
  const tooltip = document.getElementById('tooltip');
  const title = document.getElementById('tooltipTitle');
  const content = document.getElementById('tooltipContent');
  
  title.textContent = `${dd.peak_date} → ${dd.trough_date}`;
  
  content.innerHTML = `
    <div class="tooltip-row">
      <span>${currentLang === 'zh' ? '跌幅' : 'Drawdown'}:</span>
      <strong style="color: var(--red);">${dd.drawdown_pct.toFixed(2)}%</strong>
    </div>
    <div class="tooltip-row">
      <span>${currentLang === 'zh' ? '高点' : 'Peak'}:</span>
      <strong>$${formatPrice(dd.peak_price)}</strong>
    </div>
    <div class="tooltip-row">
      <span>${currentLang === 'zh' ? '低点' : 'Trough'}:</span>
      <strong>$${formatPrice(dd.trough_price)}</strong>
    </div>
    <div class="tooltip-row">
      <span>${currentLang === 'zh' ? '跌落天数' : 'Days to trough'}:</span>
      <strong>${dd.days_to_trough}</strong>
    </div>
    ${dd.rebound_20_days ? `
    <div class="tooltip-row">
      <span>${currentLang === 'zh' ? '+20%反弹' : '+20% rebound'}:</span>
      <strong>${dd.rebound_20_days} ${currentLang === 'zh' ? '天' : 'd'}</strong>
    </div>
    ` : ''}
    ${dd.recovery_days ? `
    <div class="tooltip-row">
      <span>${currentLang === 'zh' ? '完全恢复' : 'Full recovery'}:</span>
      <strong>${dd.recovery_days} ${currentLang === 'zh' ? '天' : 'd'}</strong>
    </div>
    ` : dd.ongoing ? `
    <div class="tooltip-row">
      <span>${currentLang === 'zh' ? '状态' : 'Status'}:</span>
      <strong style="color: var(--red);">${currentLang === 'zh' ? '正在发生' : 'Ongoing'}</strong>
    </div>
    ` : ''}
  `;
  
  tooltip.classList.add('show');
  updateTooltipPosition(e);
}

function updateTooltipPosition(e) {
  const tooltip = document.getElementById('tooltip');
  if (!tooltip.classList.contains('show')) return;
  
  const x = e.clientX + 20;
  const y = e.clientY + 20;
  
  tooltip.style.left = x + 'px';
  tooltip.style.top = y + 'px';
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
});
