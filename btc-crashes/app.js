// Bitcoin Crash History - Interactive Data Visualization
// Data loading and rendering

let btcData = null;
let narratives = null;
let currentLang = 'zh';
let priceChart = null;

// Language toggle
document.querySelectorAll('[data-lang-btn]').forEach(btn => {
  btn.addEventListener('click', () => {
    const lang = btn.getAttribute('data-lang-btn');
    currentLang = lang;
    document.body.setAttribute('data-lang', lang);
    document.querySelectorAll('.lang-btn').forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
    
    // Re-render everything
    if (btcData && narratives) {
      renderData();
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
    
    console.log('Data loaded:', {
      days: btcData.total_days,
      crashes: btcData.drawdowns.length,
      narratives: narratives.crashes.length
    });
    
    renderData();
  } catch (error) {
    console.error('Error loading data:', error);
    document.getElementById('crashesTimeline').innerHTML = `
      <div style="text-align: center; padding: 40px; color: var(--text-muted);">
        <p>❌ ${currentLang === 'zh' ? '数据加载失败' : 'Failed to load data'}</p>
        <p style="font-size: 14px; margin-top: 8px;">${error.message}</p>
      </div>
    `;
  }
}

function renderData() {
  updateStats();
  renderCrashTimeline();
  renderComparisonTable();
  renderPriceChart();
}

function updateStats() {
  const stats = btcData.statistics;
  const drawdowns = btcData.drawdowns;
  
  document.getElementById('totalCrashes').textContent = stats.total_drawdowns_over_10pct;
  document.getElementById('worstCrash').textContent = `${stats.worst_drawdown.toFixed(1)}%`;
  document.getElementById('avgCrash').textContent = `${stats.average_drawdown_pct.toFixed(1)}%`;
  
  // Calculate average recovery (excluding ongoing)
  const recoveryDays = drawdowns
    .filter(d => !d.ongoing && d.recovery_days)
    .map(d => d.recovery_days);
  const avgRecovery = recoveryDays.length > 0 
    ? Math.round(recoveryDays.reduce((a, b) => a + b, 0) / recoveryDays.length)
    : 0;
  document.getElementById('avgRecovery').innerHTML = `${avgRecovery}<span class="zh">天</span><span class="en">d</span>`;
  
  // Update current price
  if (btcData.current_metrics && btcData.current_metrics.price) {
    const price = btcData.current_metrics.price;
    document.getElementById('currentPrice').textContent = `$${price.toLocaleString('en-US', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2
    })}`;
  }
}

function renderCrashTimeline() {
  const timeline = document.getElementById('crashesTimeline');
  
  // Get major crashes (top 13 from narratives)
  const majorCrashes = narratives.crashes;
  
  timeline.innerHTML = majorCrashes.map(crash => {
    // Find matching drawdown data
    const drawdown = btcData.drawdowns.find(d => 
      d.peak_date === crash.peak_date || 
      d.trough_date === crash.trough_date ||
      (d.peak_date >= crash.peak_date && d.trough_date <= crash.trough_date)
    );
    
    if (!drawdown) {
      console.warn('No drawdown data for crash:', crash.id);
      return '';
    }
    
    const isOngoing = drawdown.ongoing || false;
    const name = currentLang === 'zh' ? crash.name_zh : crash.name_en;
    const trigger = currentLang === 'zh' ? crash.trigger_zh : crash.trigger_en;
    const narrative = currentLang === 'zh' ? crash.narrative_zh : crash.narrative_en;
    const keyEvents = currentLang === 'zh' ? crash.key_events_zh : crash.key_events_en;
    
    return `
      <div class="crash-card ${isOngoing ? 'ongoing' : ''}">
        <div class="crash-header">
          <div>
            <div class="crash-title">
              ${name}
              ${isOngoing ? `<span style="color: var(--red); font-size: 18px; margin-left: 8px;">
                ${currentLang === 'zh' ? '[正在发生]' : '[ONGOING]'}
              </span>` : ''}
            </div>
            <div class="crash-dates">
              ${formatDate(drawdown.peak_date)} → ${formatDate(drawdown.trough_date)}
              ${isOngoing ? ` (${currentLang === 'zh' ? '至今' : 'ongoing'})` : ''}
            </div>
          </div>
          <div class="crash-drawdown">${drawdown.drawdown_pct.toFixed(1)}%</div>
        </div>
        
        <div class="crash-trigger">
          <strong>${currentLang === 'zh' ? '触发因素：' : 'Trigger: '}</strong>${trigger}
        </div>
        
        <div class="crash-narrative">${narrative}</div>
        
        <div class="crash-metrics">
          <div class="metric">
            <div class="metric-value">$${formatPrice(drawdown.peak_price)}</div>
            <div class="metric-label">${currentLang === 'zh' ? '高点' : 'Peak'}</div>
          </div>
          <div class="metric">
            <div class="metric-value">$${formatPrice(drawdown.trough_price)}</div>
            <div class="metric-label">${currentLang === 'zh' ? '低点' : 'Trough'}</div>
          </div>
          <div class="metric">
            <div class="metric-value">${drawdown.days_to_trough}</div>
            <div class="metric-label">${currentLang === 'zh' ? '跌落天数' : 'Days Down'}</div>
          </div>
          ${drawdown.rebound_20_days ? `
          <div class="metric">
            <div class="metric-value">${drawdown.rebound_20_days}</div>
            <div class="metric-label">${currentLang === 'zh' ? '+20%反弹' : '+20% Rebound'}</div>
          </div>
          ` : ''}
          ${drawdown.recovery_days && !isOngoing ? `
          <div class="metric">
            <div class="metric-value">${drawdown.recovery_days}</div>
            <div class="metric-label">${currentLang === 'zh' ? '完全恢复' : 'Full Recovery'}</div>
          </div>
          ` : ''}
          ${isOngoing ? `
          <div class="metric">
            <div class="metric-value" style="color: var(--red);">
              ${currentLang === 'zh' ? '未恢复' : 'Not Yet'}
            </div>
            <div class="metric-label">${currentLang === 'zh' ? '恢复状态' : 'Recovery'}</div>
          </div>
          ` : ''}
        </div>
        
        ${keyEvents.length > 0 ? `
        <div class="crash-events">
          ${keyEvents.map(event => `<span class="event-tag">${event}</span>`).join('')}
        </div>
        ` : ''}
      </div>
    `;
  }).join('');
}

function renderComparisonTable() {
  const tbody = document.querySelector('#comparisonTable tbody');
  
  // Sort by drawdown magnitude
  const sorted = [...btcData.drawdowns].sort((a, b) => a.drawdown_pct - b.drawdown_pct);
  
  tbody.innerHTML = sorted.map(dd => {
    const isOngoing = dd.ongoing || false;
    const rowClass = isOngoing ? 'table-ongoing' : '';
    
    return `
      <tr class="${rowClass}">
        <td>${formatDate(dd.peak_date)} → ${formatDate(dd.trough_date)}</td>
        <td style="color: var(--red); font-weight: 700;">${dd.drawdown_pct.toFixed(1)}%</td>
        <td>${dd.days_to_trough}</td>
        <td>${dd.recovery_days || (isOngoing ? (currentLang === 'zh' ? '未恢复' : 'Ongoing') : 'N/A')}</td>
        <td>$${formatPrice(dd.peak_price)}</td>
        <td>$${formatPrice(dd.trough_price)}</td>
      </tr>
    `;
  }).join('');
}

function renderPriceChart() {
  const ctx = document.getElementById('priceChart');
  
  if (!ctx) return;
  
  // Prepare data for chart
  const prices = btcData.daily_prices;
  const dates = Object.keys(prices).sort();
  const values = dates.map(d => prices[d]);
  
  // Sample every N days for performance (but keep crash dates)
  const crashDates = new Set(btcData.drawdowns.flatMap(d => [d.peak_date, d.trough_date]));
  const sampledDates = [];
  const sampledValues = [];
  
  dates.forEach((date, i) => {
    if (i % 7 === 0 || crashDates.has(date) || i === dates.length - 1) {
      sampledDates.push(date);
      sampledValues.push(values[i]);
    }
  });
  
  // Clear loading state
  ctx.innerHTML = '<canvas id="chartCanvas"></canvas>';
  const canvas = document.getElementById('chartCanvas');
  
  // Create chart
  if (priceChart) {
    priceChart.destroy();
  }
  
  priceChart = new Chart(canvas, {
    type: 'line',
    data: {
      labels: sampledDates,
      datasets: [{
        label: 'BTC Price (USD)',
        data: sampledValues,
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
          type: 'time',
          time: {
            unit: 'year'
          },
          grid: {
            color: 'rgba(255, 255, 255, 0.05)'
          },
          ticks: {
            color: '#71717a'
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
              if (value === 0.1 || value === 1 || value === 10 || value === 100 || 
                  value === 1000 || value === 10000 || value === 100000) {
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

// Utility functions
function formatDate(dateStr) {
  const date = new Date(dateStr);
  if (currentLang === 'zh') {
    return `${date.getFullYear()}年${date.getMonth() + 1}月${date.getDate()}日`;
  } else {
    return date.toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' });
  }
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
  loadData();
});
