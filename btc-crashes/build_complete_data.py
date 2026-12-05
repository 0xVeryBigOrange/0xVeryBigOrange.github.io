#!/usr/bin/env python3
"""
Build complete Bitcoin price dataset from CoinMetrics + Binance
With proper drawdown calculations and all requested metrics
"""

import csv
import json
import urllib.request
import urllib.error
from datetime import datetime, timedelta
import time

def load_coinmetrics():
    """Load CoinMetrics daily data"""
    print("📂 Loading CoinMetrics data...")
    prices = {}
    
    with open('coinmetrics_btc.csv', 'r') as f:
        reader = csv.DictReader(f)
        for row in reader:
            date = row['time']
            price_str = row.get('PriceUSD', '')
            
            if price_str and price_str.strip():
                try:
                    price = float(price_str)
                    if price > 0:
                        prices[date] = price
                except ValueError:
                    pass
    
    print(f"  ✓ Loaded {len(prices)} days from CoinMetrics")
    return prices

BINANCE_VISION = "https://data-api.binance.vision"

def fetch_binance_klines(start_dt):
    """Daily BTCUSDT closes from the public Binance vision mirror (api.binance.com returns 451 here)."""
    print(f"📡 Fetching Binance vision daily klines from {start_dt.date()}...")
    all_data = {}
    current_time = int(start_dt.timestamp() * 1000)
    end_time = int(datetime.now().timestamp() * 1000)

    while current_time < end_time:
        url = f"{BINANCE_VISION}/api/v3/klines?symbol=BTCUSDT&interval=1d&startTime={current_time}&limit=1000"
        req = urllib.request.Request(url)
        req.add_header('User-Agent', 'Mozilla/5.0')
        try:
            with urllib.request.urlopen(req, timeout=30) as response:
                klines = json.loads(response.read().decode())
        except Exception as e:
            print(f"  ⚠ Binance vision error: {e}")
            break
        if not klines:
            break
        for kline in klines:
            ts_ms = kline[0]
            close = float(kline[4])
            low = float(kline[3])
            date = datetime.fromtimestamp(ts_ms / 1000).strftime('%Y-%m-%d')
            all_data[date] = {'close': close, 'low': low}
        current_time = klines[-1][0] + 86400000
        if len(klines) < 1000:
            break
        time.sleep(0.2)

    print(f"  ✓ Loaded {len(all_data)} Binance daily candles")
    return all_data

def fetch_live_price():
    """Current BTCUSDT 24h ticker. Vision mirror has CORS * and is not geo-blocked."""
    url = f"{BINANCE_VISION}/api/v3/ticker/24hr?symbol=BTCUSDT"
    req = urllib.request.Request(url)
    req.add_header('User-Agent', 'Mozilla/5.0')
    try:
        with urllib.request.urlopen(req, timeout=15) as response:
            data = json.loads(response.read().decode())
            return {
                'price': float(data['lastPrice']),
                'low_24h': float(data['lowPrice']),
                'high_24h': float(data['highPrice']),
                'open_24h': float(data['openPrice']),
                'change_24h_pct': float(data['priceChangePercent']),
                'source': 'Binance BTCUSDT 24h ticker (data-api.binance.vision)',
                'timestamp': datetime.now().isoformat()
            }
    except Exception as e:
        print(f"  ⚠ Live ticker error: {e}")
        return None

def fetch_fear_greed_index():
    """Fetch Fear & Greed Index history"""
    print("😨 Fetching Fear & Greed Index...")
    try:
        url = "https://api.alternative.me/fng/?limit=0"
        req = urllib.request.Request(url)
        req.add_header('User-Agent', 'Mozilla/5.0')
        
        with urllib.request.urlopen(req, timeout=10) as response:
            data = json.loads(response.read().decode())
            fng_data = {}
            
            for item in data.get('data', []):
                ts = int(item['timestamp'])
                date = datetime.fromtimestamp(ts).strftime('%Y-%m-%d')
                fng_data[date] = {
                    'value': int(item['value']),
                    'classification': item['value_classification']
                }
            
            print(f"  ✓ Loaded {len(fng_data)} days of F&G data")
            return fng_data
    except:
        print("  ⚠ Could not load F&G data")
        return {}

def compute_200wma(prices, date):
    """Calculate 200-week MA at a date"""
    dates = sorted([d for d in prices.keys() if d <= date])
    
    # 200 weeks = 1400 days
    if len(dates) < 1400:
        return None
    
    recent = dates[-1400:]
    total = sum(prices[d] for d in recent)
    return total / len(recent)

def find_halving_days(date):
    """Days since/to nearest halving"""
    halvings = [
        '2012-11-28',
        '2016-07-09', 
        '2020-05-11',
        '2024-04-20'
    ]
    
    date_dt = datetime.strptime(date, '%Y-%m-%d')
    
    # Find nearest halving
    days_since = None
    days_to = None
    
    for h_date in halvings:
        h_dt = datetime.strptime(h_date, '%Y-%m-%d')
        
        if h_dt <= date_dt:
            days_since = (date_dt - h_dt).days
        elif days_to is None:
            days_to = (h_dt - date_dt).days
    
    return {'days_since_halving': days_since, 'days_to_halving': days_to}

def compute_drawdowns_proper(prices, fng_data):
    """
    Compute drawdowns properly:
    - Drawdown = from peak close to lowest close before new ATH
    - Recovery = days from trough until close >= prior peak
    """
    print("\n💥 Computing drawdowns...")
    
    dates = sorted(prices.keys())
    if not dates:
        return []
    
    drawdowns = []
    all_time_high = prices[dates[0]]
    ath_date = dates[0]
    in_drawdown = False
    dd_start = None
    dd_trough_date = None
    dd_trough_price = all_time_high
    
    for i, date in enumerate(dates):
        price = prices[date]
        
        if price > all_time_high:
            # New ATH - close any open drawdown
            if in_drawdown and dd_start and dd_trough_date:
                dd_pct = ((dd_trough_price - prices[dd_start]) / prices[dd_start]) * 100
                
                if dd_pct <= -10:  # Only >= 10% drawdowns
                    drawdowns.append({
                        'kind': 'ath_cycle',
                        'peak_date': dd_start,
                        'peak_price': prices[dd_start],
                        'trough_date': dd_trough_date,
                        'trough_price': dd_trough_price,
                        'drawdown_pct': dd_pct
                    })
            
            # Reset for new ATH
            all_time_high = price
            ath_date = date
            in_drawdown = False
            dd_start = date
            dd_trough_date = date
            dd_trough_price = price
            
        else:
            # In drawdown
            if not in_drawdown:
                in_drawdown = True
                dd_start = ath_date
                dd_trough_date = ath_date
                dd_trough_price = prices[ath_date]
            
            # Track trough
            if price < dd_trough_price:
                dd_trough_price = price
                dd_trough_date = date
    
    # Handle ongoing drawdown
    if in_drawdown and dd_start and dd_trough_date:
        dd_pct = ((dd_trough_price - prices[dd_start]) / prices[dd_start]) * 100
        
        if dd_pct <= -10:
            drawdowns.append({
                'kind': 'ath_cycle',
                'peak_date': dd_start,
                'peak_price': prices[dd_start],
                'trough_date': dd_trough_date,
                'trough_price': dd_trough_price,
                'drawdown_pct': dd_pct,
                'ongoing': True
            })
    
    # Add metrics
    for dd in drawdowns:
        add_metrics(dd, prices, dates, fng_data)
    
    print(f"  ✓ Found {len(drawdowns)} drawdowns >= 10%")
    return drawdowns

def add_metrics(dd, prices, dates, fng_data):
    """Add all metrics to a drawdown - using REAL DATE DIFFERENCES"""
    peak_date = dd['peak_date']
    trough_date = dd['trough_date']
    peak_price = dd['peak_price']
    trough_price = dd['trough_price']
    
    peak_dt = datetime.strptime(peak_date, '%Y-%m-%d')
    trough_dt = datetime.strptime(trough_date, '%Y-%m-%d')
    
    # Days to trough - REAL DATE DIFFERENCE
    dd['days_to_trough'] = (trough_dt - peak_dt).days
    
    # Rebound +20%, +50% - using REAL DATES
    dd['rebound_20_days'] = None
    dd['rebound_50_days'] = None
    target_20 = trough_price * 1.20
    target_50 = trough_price * 1.50
    
    trough_idx = dates.index(trough_date)
    
    for i in range(trough_idx + 1, len(dates)):
        date = dates[i]
        p = prices[date]
        
        if dd['rebound_20_days'] is None and p >= target_20:
            # Calculate REAL days from trough
            dd['rebound_20_days'] = (datetime.strptime(date, '%Y-%m-%d') - trough_dt).days
        
        if dd['rebound_50_days'] is None and p >= target_50:
            dd['rebound_50_days'] = (datetime.strptime(date, '%Y-%m-%d') - trough_dt).days
        
        if dd['rebound_50_days']:
            break
    
    # Recovery to peak - using REAL DATES
    dd['recovery_days'] = None
    if not dd.get('ongoing'):
        for i in range(trough_idx + 1, len(dates)):
            date = dates[i]
            if prices[date] >= peak_price:
                # Calculate REAL days from trough to recovery
                dd['recovery_days'] = (datetime.strptime(date, '%Y-%m-%d') - trough_dt).days
                break
    
    # 200-week MA at trough
    dd['ma_200w_at_trough'] = compute_200wma(prices, trough_date)
    if dd['ma_200w_at_trough']:
        dd['distance_from_200wma_pct'] = ((trough_price - dd['ma_200w_at_trough']) / dd['ma_200w_at_trough']) * 100
    
    # Halving position
    dd['halving_at_peak'] = find_halving_days(peak_date)
    dd['halving_at_trough'] = find_halving_days(trough_date)
    
    # Fear & Greed at trough
    if trough_date in fng_data:
        dd['fng_at_trough'] = fng_data[trough_date]['value']
        dd['fng_classification'] = fng_data[trough_date]['classification']

def compute_underwater(prices):
    """Compute drawdown from ATH for every day"""
    dates = sorted(prices.keys())
    underwater = {}
    ath = 0
    
    for date in dates:
        price = prices[date]
        if price > ath:
            ath = price
        
        dd_pct = ((price - ath) / ath) * 100 if ath > 0 else 0
        underwater[date] = {
            'drawdown_pct': dd_pct,
            'ath': ath
        }
    
    return underwater

def compute_buy_hold_returns(prices, drawdowns):
    """
    Compute returns for 'buy at -X% from ATH, hold Y years' strategies
    """
    print("📈 Computing buy-hold strategies...")
    
    dates = sorted(prices.keys())
    underwater = compute_underwater(prices)
    
    strategies = []
    dd_levels = [30, 50, 70]
    hold_days = [365, 730, 1460]  # 1y, 2y, 4y
    
    for dd_level in dd_levels:
        for hold_period in hold_days:
            buys = []
            in_zone = False

            for i, date in enumerate(dates):
                below = underwater[date]['drawdown_pct'] <= -dd_level
                # One entry per episode: the first close that crosses the threshold.
                if below and not in_zone:
                    buy_price = prices[date]
                    buy_dt = datetime.strptime(date, '%Y-%m-%d')
                    target = buy_dt + timedelta(days=hold_period)
                    sell_price = None
                    for j in range(i + 1, len(dates)):
                        if datetime.strptime(dates[j], '%Y-%m-%d') >= target:
                            sell_price = prices[dates[j]]
                            break
                    if sell_price is not None:
                        buys.append(((sell_price - buy_price) / buy_price) * 100)
                in_zone = below
            
            if buys:
                strategies.append({
                    'drawdown_level': dd_level,
                    'hold_days': hold_period,
                    'hold_years': hold_period / 365,
                    'avg_return': sum(buys) / len(buys),
                    'median_return': sorted(buys)[len(buys)//2],
                    'min_return': min(buys),
                    'max_return': max(buys),
                    'win_rate': len([r for r in buys if r > 0]) / len(buys) * 100,
                    'sample_size': len(buys)
                })
    
    print(f"  ✓ Computed {len(strategies)} strategies")
    return strategies

def days_between(a, b):
    return (datetime.strptime(b, '%Y-%m-%d') - datetime.strptime(a, '%Y-%m-%d')).days

def find_named_local(prices, trough_date, lookback_days, event_id):
    """
    Local peak/trough (not a new-ATH cycle):
    peak = highest close in the lookback window that is not exceeded before trough_date.
    trough = trough_date close.
    """
    dates = sorted(prices.keys())
    if trough_date not in prices:
        print(f"  ⚠ {event_id}: trough {trough_date} missing")
        return None
    trough_dt = datetime.strptime(trough_date, '%Y-%m-%d')
    window_start = (trough_dt - timedelta(days=lookback_days)).strftime('%Y-%m-%d')
    candidates = [d for d in dates if window_start <= d < trough_date]
    if not candidates:
        return None
    peak_date = max(candidates, key=lambda d: prices[d])
    # If a later close inside the window is higher, max() already picked it.
    # Confirm nothing between peak and trough exceeds the peak (it can't, by construction of max).
    peak_price = prices[peak_date]
    trough_price = prices[trough_date]
    dd_pct = ((trough_price - peak_price) / peak_price) * 100
    return {
        'id': event_id,
        'kind': 'local',
        'peak_date': peak_date,
        'peak_price': peak_price,
        'trough_date': trough_date,
        'trough_price': trough_price,
        'drawdown_pct': dd_pct
    }

def apply_intraday_low(drawdowns, live):
    """If today's 24h low is under the ongoing cycle trough, that low is the trough."""
    if not live or live.get('low_24h') is None:
        return
    today = datetime.now().strftime('%Y-%m-%d')
    for dd in drawdowns:
        if not dd.get('ongoing'):
            continue
        if live['low_24h'] < dd['trough_price']:
            dd['trough_date'] = today
            dd['trough_price'] = live['low_24h']
            dd['trough_intraday'] = True
            dd['drawdown_pct'] = ((live['low_24h'] - dd['peak_price']) / dd['peak_price']) * 100
            dd['days_to_trough'] = days_between(dd['peak_date'], today)
            print(f"  ✓ Ongoing trough updated to 24h low ${live['low_24h']:,.2f} ({dd['drawdown_pct']:.1f}%)")

def main():
    print("🚀 Building complete Bitcoin crash dataset\n")
    
    # Load data
    coinmetrics = load_coinmetrics()
    last_cm = max(coinmetrics.keys())
    # Binance daily closes extend the series after CoinMetrics ends.
    # History stays on CoinMetrics PriceUSD so published anchors are not restated.
    binance = fetch_binance_klines(datetime.strptime(last_cm, '%Y-%m-%d') + timedelta(days=1))
    
    prices = dict(coinmetrics)
    for date, candle in binance.items():
        if date > last_cm:
            prices[date] = candle['close']
    
    # Add today if we got live price
    live = fetch_live_price()
    if live:
        today = datetime.now().strftime('%Y-%m-%d')
        prices[today] = live['price']
        print(f"  ✓ Live price: ${live['price']:,.2f}  24h low ${live['low_24h']:,.2f}  24h {live['change_24h_pct']:+.2f}%")
    
    dates = sorted(prices.keys())
    print(f"\n📊 Total: {len(prices)} days ({dates[0]} to {dates[-1]})")
    
    # Fetch F&G
    fng = fetch_fear_greed_index()
    
    # Compute ATH-cycle drawdowns (new high → lowest close before the next new high)
    drawdowns = compute_drawdowns_proper(prices, fng)
    for dd in drawdowns:
        dd.setdefault('kind', 'ath_cycle')

    # Named local corrections that sit inside a larger cycle (documented on the page).
    for trough_date, lookback, event_id in (
        ('2020-03-12', 90, '2020-03-covid'),
        ('2024-08-05', 45, '2024-08-yen'),
    ):
        local = find_named_local(prices, trough_date, lookback, event_id)
        if local:
            add_metrics(local, prices, dates, fng)
            drawdowns.append(local)
            print(f"  ✓ Local {event_id}: {local['peak_date']} → {local['trough_date']} {local['drawdown_pct']:.1f}% in {local['days_to_trough']}d")

    apply_intraday_low(drawdowns, live)
    for dd in drawdowns:
        if dd.get('trough_intraday'):
            add_metrics(dd, prices, dates, fng)

    # Sort by magnitude
    drawdowns.sort(key=lambda x: x['drawdown_pct'])

    # Date-subtraction check the user asked for.
    span_360 = days_between('2017-12-19', '2018-12-14')
    print(f"\n🔎 CHECK 2017-12-19 → 2018-12-14 = {span_360} calendar days")
    bear = next(d for d in drawdowns if d['peak_date'].startswith('2017-12') and d.get('kind') == 'ath_cycle')
    bear_span = days_between(bear['peak_date'], bear['trough_date'])
    print(f"   2017 cycle uses closes {bear['peak_date']} → {bear['trough_date']} = {bear['days_to_trough']}d (date diff {bear_span})")
    if bear['days_to_trough'] != bear_span or span_360 != 360:
        raise SystemExit('duration check failed')
    
    print("\n📋 Top 10 worst crashes:")
    for i, dd in enumerate(drawdowns[:10]):
        status = " [ONGOING]" if dd.get('ongoing') else ""
        kind = dd.get('kind', '')
        rec = f", recovery {dd['recovery_days']}d" if dd.get('recovery_days') else ""
        print(f"  {i+1}. [{kind}] {dd['peak_date']} (${dd['peak_price']:,.0f}) → {dd['trough_date']} (${dd['trough_price']:,.0f}): {dd['drawdown_pct']:.1f}% peak→trough {dd['days_to_trough']}d{rec}{status}")
    
    # Underwater
    underwater = compute_underwater(prices)
    
    # Buy-hold strategies
    strategies = compute_buy_hold_returns(prices, drawdowns)
    
    # Stats: ATH-cycle drawdowns only. Recovery stats use crashes that have already retaken the prior peak.
    cycles = [d for d in drawdowns if d.get('kind') == 'ath_cycle']
    recovered = [d for d in cycles if d.get('recovery_days')]
    deep = [d for d in recovered if d['drawdown_pct'] <= -50]

    def _median(xs):
        xs = sorted(xs)
        return xs[len(xs)//2] if xs else None

    stats = {
        'definition': 'ATH-cycle: peak close is an all-time high; trough is the lowest close before the next ATH. Durations are calendar days (date subtraction), not row counts. Recovery stats exclude crashes that have not yet retaken the prior peak, including the current one.',
        'total_drawdowns': len(cycles),
        'recovered_drawdowns': len(recovered),
        'average_drawdown_pct': sum(d['drawdown_pct'] for d in cycles) / len(cycles),
        'median_drawdown_pct': _median([d['drawdown_pct'] for d in cycles]),
        'worst_drawdown_pct': min(d['drawdown_pct'] for d in cycles),
        'average_recovery_days': sum(d['recovery_days'] for d in recovered) / len(recovered) if recovered else None,
        'median_recovery_days': _median([d['recovery_days'] for d in recovered]),
        'deep_50_count': len(deep),
        'deep_50_average_recovery_days': sum(d['recovery_days'] for d in deep) / len(deep) if deep else None,
        'deep_50_median_recovery_days': _median([d['recovery_days'] for d in deep]),
    }
    
    print(f"\n📈 Statistics (recovered crashes only):")
    print(f"  Average recovery: {stats['average_recovery_days']:.0f} days" if stats['average_recovery_days'] else "  No recovered crashes")
    print(f"  Median recovery: {stats['median_recovery_days']} days" if stats['median_recovery_days'] else "")
    
    # Output
    output = {
        'generated_at': datetime.now().isoformat(),
        'methodology': {
            'price': 'Daily close = CoinMetrics PriceUSD through the last CoinMetrics day, then Binance BTCUSDT 1d close. Today’s hero price and the current trough use the live Binance 24h ticker (last and low), because the daily candle is not finished.',
            'ath_drawdown': 'From an all-time-high close to the lowest close before the next all-time-high close. Kept when the drop is at least 10%.',
            'local_drawdown': '2020-03-12 and 2024-08-05 are local peaks: highest close in the lookback window before that trough, not a new ATH. They are tagged kind=local and are excluded from the average/median recovery stats.',
            'durations': 'peak→trough, trough→+20%, trough→+50%, and trough→recovery are (end date − start date) in calendar days. Recovery is the first close at or above the prior peak. +20%/+50% are the first closes at or above trough×1.2 / trough×1.5.'
        },
        'data_sources': [
            'CoinMetrics community csv/btc.csv column PriceUSD — daily closes, 2010-07-18 through last published day',
            'Binance BTCUSDT 1d klines via data-api.binance.vision — daily closes after CoinMetrics ends',
            'Binance BTCUSDT 24h ticker via data-api.binance.vision — live last price and 24h low',
            'Alternative.me Fear & Greed Index — daily, 2018+'
        ],
        'total_days': len(prices),
        'date_range': {
            'start': dates[0],
            'end': dates[-1]
        },
        'current_metrics': live,
        'drawdowns': drawdowns,
        'underwater_data': underwater,
        'buy_hold_strategies': strategies,
        'daily_prices': prices,
        'statistics': stats
    }
    
    with open('btc_data.json', 'w') as f:
        json.dump(output, f, indent=2)
    
    print(f"\n✅ Saved to btc_data.json ({len(json.dumps(output))//1024}KB)")

if __name__ == '__main__':
    main()
