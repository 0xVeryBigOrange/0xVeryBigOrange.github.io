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

def fetch_binance_recent():
    """Fetch recent Binance data to extend CoinMetrics"""
    print("📡 Fetching recent Binance data...")
    
    # Get data from May 2026 onward
    start_time = int(datetime(2026, 5, 24).timestamp() * 1000)
    end_time = int(datetime.now().timestamp() * 1000)
    
    all_data = {}
    current_time = start_time
    
    while current_time < end_time:
        try:
            url = f"https://api.binance.com/api/v3/klines?symbol=BTCUSDT&interval=1d&startTime={current_time}&limit=1000"
            req = urllib.request.Request(url)
            req.add_header('User-Agent', 'Mozilla/5.0')
            
            with urllib.request.urlopen(req, timeout=10) as response:
                klines = json.loads(response.read().decode())
                
                if not klines:
                    break
                
                for kline in klines:
                    ts_ms = kline[0]
                    close = float(kline[4])
                    date = datetime.fromtimestamp(ts_ms / 1000).strftime('%Y-%m-%d')
                    all_data[date] = close
                
                current_time = klines[-1][0] + 86400000
                
                if len(klines) < 1000:
                    break
                    
            time.sleep(0.3)
            
        except urllib.error.HTTPError as e:
            if e.code == 451:
                print(f"  ⚠ Binance blocked (451), using CoinMetrics only")
                break
            else:
                print(f"  ⚠ Binance error: {e}")
                break
        except Exception as e:
            print(f"  ⚠ Error: {e}")
            break
    
    print(f"  ✓ Loaded {len(all_data)} days from Binance")
    return all_data

def fetch_live_price():
    """Fetch current BTC price"""
    try:
        url = "https://api.binance.com/api/v3/ticker/24hr?symbol=BTCUSDT"
        req = urllib.request.Request(url)
        req.add_header('User-Agent', 'Mozilla/5.0')
        
        with urllib.request.urlopen(req, timeout=10) as response:
            data = json.loads(response.read().decode())
            return {
                'price': float(data['lastPrice']),
                'low_24h': float(data['lowPrice']),
                'high_24h': float(data['highPrice']),
                'change_24h_pct': float(data['priceChangePercent'])
            }
    except:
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
    """Add all metrics to a drawdown"""
    peak_date = dd['peak_date']
    trough_date = dd['trough_date']
    peak_price = dd['peak_price']
    trough_price = dd['trough_price']
    
    peak_idx = dates.index(peak_date)
    trough_idx = dates.index(trough_date)
    
    # Days to trough
    dd['days_to_trough'] = trough_idx - peak_idx
    
    # Rebound +20%, +50%
    dd['rebound_20_days'] = None
    dd['rebound_50_days'] = None
    target_20 = trough_price * 1.20
    target_50 = trough_price * 1.50
    
    for i in range(trough_idx + 1, len(dates)):
        p = prices[dates[i]]
        
        if dd['rebound_20_days'] is None and p >= target_20:
            dd['rebound_20_days'] = i - trough_idx
        
        if dd['rebound_50_days'] is None and p >= target_50:
            dd['rebound_50_days'] = i - trough_idx
        
        if dd['rebound_50_days']:
            break
    
    # Recovery to peak
    dd['recovery_days'] = None
    if not dd.get('ongoing'):
        for i in range(trough_idx + 1, len(dates)):
            if prices[dates[i]] >= peak_price:
                dd['recovery_days'] = i - trough_idx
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
            
            for i, date in enumerate(dates):
                if underwater[date]['drawdown_pct'] <= -dd_level:
                    # Buy signal
                    buy_price = prices[date]
                    sell_idx = i + hold_period
                    
                    if sell_idx < len(dates):
                        sell_price = prices[dates[sell_idx]]
                        ret = ((sell_price - buy_price) / buy_price) * 100
                        buys.append(ret)
            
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

def main():
    print("🚀 Building complete Bitcoin crash dataset\n")
    
    # Load data
    coinmetrics = load_coinmetrics()
    binance = fetch_binance_recent()
    
    # Merge (Binance overrides for recent dates)
    prices = {**coinmetrics, **binance}
    
    # Add today if we got live price
    live = fetch_live_price()
    if live:
        today = datetime.now().strftime('%Y-%m-%d')
        prices[today] = live['price']
        print(f"  ✓ Added today's price: ${live['price']:,.2f}")
    
    dates = sorted(prices.keys())
    print(f"\n📊 Total: {len(prices)} days ({dates[0]} to {dates[-1]})")
    
    # Fetch F&G
    fng = fetch_fear_greed_index()
    
    # Compute drawdowns
    drawdowns = compute_drawdowns_proper(prices, fng)
    
    # Sort by magnitude
    drawdowns.sort(key=lambda x: x['drawdown_pct'])
    
    print("\n📋 Top 10 worst crashes:")
    for i, dd in enumerate(drawdowns[:10]):
        status = " [ONGOING]" if dd.get('ongoing') else ""
        rec = f", recovery {dd['recovery_days']}d" if dd.get('recovery_days') else ""
        print(f"  {i+1}. {dd['peak_date']} (${dd['peak_price']:,.0f}) → {dd['trough_date']} (${dd['trough_price']:,.0f}): {dd['drawdown_pct']:.1f}%{rec}{status}")
    
    # Underwater
    underwater = compute_underwater(prices)
    
    # Buy-hold strategies
    strategies = compute_buy_hold_returns(prices, drawdowns)
    
    # Stats (only recovered crashes)
    recovered = [d for d in drawdowns if d.get('recovery_days')]
    
    stats = {
        'total_drawdowns': len(drawdowns),
        'recovered_drawdowns': len(recovered),
        'average_drawdown_pct': sum(d['drawdown_pct'] for d in drawdowns) / len(drawdowns),
        'median_drawdown_pct': sorted([d['drawdown_pct'] for d in drawdowns])[len(drawdowns)//2],
        'worst_drawdown_pct': min(d['drawdown_pct'] for d in drawdowns),
        'average_recovery_days': sum(d['recovery_days'] for d in recovered) / len(recovered) if recovered else None,
        'median_recovery_days': sorted([d['recovery_days'] for d in recovered])[len(recovered)//2] if recovered else None
    }
    
    print(f"\n📈 Statistics (recovered crashes only):")
    print(f"  Average recovery: {stats['average_recovery_days']:.0f} days" if stats['average_recovery_days'] else "  No recovered crashes")
    print(f"  Median recovery: {stats['median_recovery_days']} days" if stats['median_recovery_days'] else "")
    
    # Output
    output = {
        'generated_at': datetime.now().isoformat(),
        'data_sources': [
            'CoinMetrics community data - Daily PriceUSD 2010-07 to 2026-05',
            'Binance BTCUSDT 1d klines - 2026-05 to present',
            'Alternative.me Fear & Greed Index - 2018+',
            'Live price from Binance ticker API'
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
