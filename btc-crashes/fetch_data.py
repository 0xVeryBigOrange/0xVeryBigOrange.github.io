#!/usr/bin/env python3
"""
Fetch comprehensive Bitcoin price data and compute drawdowns with related indicators.
Data sources:
- CoinGecko for full history
- Binance for recent high-resolution data  
- Alternative.me for Fear & Greed Index
"""

import json
import time
from datetime import datetime, timedelta
import urllib.request
import urllib.error
import sys

def fetch_coingecko_full_history():
    """Fetch full Bitcoin history from CoinGecko"""
    url = "https://api.coingecko.com/api/v3/coins/bitcoin/market_chart?vs_currency=usd&days=max&interval=daily"
    
    print("Fetching CoinGecko full history...")
    try:
        req = urllib.request.Request(url)
        req.add_header('User-Agent', 'Mozilla/5.0')
        with urllib.request.urlopen(req, timeout=30) as response:
            data = json.loads(response.read().decode())
            prices = data.get('prices', [])
            volumes = data.get('total_volumes', [])
            
            daily_data = {}
            for i, (timestamp_ms, price) in enumerate(prices):
                date = datetime.fromtimestamp(timestamp_ms / 1000).strftime('%Y-%m-%d')
                volume = volumes[i][1] if i < len(volumes) else 0
                
                # Skip pre-2010 data (no real market)
                if datetime.fromtimestamp(timestamp_ms / 1000).year < 2010:
                    continue
                    
                daily_data[date] = {
                    'price': price,
                    'volume': volume
                }
            return daily_data
    except Exception as e:
        print(f"CoinGecko error: {e}")
        return {}

def fetch_binance_full_history():
    """Fetch full Binance BTCUSDT history (from 2017-08)"""
    # Binance only has data from Aug 2017
    print("Fetching Binance data...")
    
    all_data = {}
    start_time = int(datetime(2017, 8, 17).timestamp() * 1000)  # Binance launch
    end_time = int(datetime.now().timestamp() * 1000)
    
    # Fetch in chunks (max 1000 candles per request)
    current_time = start_time
    
    while current_time < end_time:
        try:
            url = f"https://api.binance.com/api/v3/klines?symbol=BTCUSDT&interval=1d&startTime={current_time}&limit=1000"
            req = urllib.request.Request(url)
            req.add_header('User-Agent', 'Mozilla/5.0')
            
            with urllib.request.urlopen(req, timeout=30) as response:
                klines = json.loads(response.read().decode())
                
                if not klines:
                    break
                
                for kline in klines:
                    timestamp_ms = kline[0]
                    close = float(kline[4])
                    volume = float(kline[5])
                    date = datetime.fromtimestamp(timestamp_ms / 1000).strftime('%Y-%m-%d')
                    
                    all_data[date] = {
                        'price': close,
                        'volume': volume
                    }
                
                # Move to next chunk
                current_time = klines[-1][0] + 86400000  # +1 day in ms
                
                if len(klines) < 1000:
                    break
                    
            time.sleep(0.5)  # Rate limiting
            
        except Exception as e:
            print(f"Binance error at {datetime.fromtimestamp(current_time/1000)}: {e}")
            break
    
    return all_data

def fetch_fear_greed_history():
    """Fetch Fear & Greed Index from alternative.me (2018+)"""
    url = "https://api.alternative.me/fng/?limit=0"  # 0 = all history
    
    print("Fetching Fear & Greed Index...")
    try:
        req = urllib.request.Request(url)
        req.add_header('User-Agent', 'Mozilla/5.0')
        with urllib.request.urlopen(req, timeout=30) as response:
            data = json.loads(response.read().decode())
            fng_data = {}
            
            for item in data.get('data', []):
                timestamp = int(item['timestamp'])
                date = datetime.fromtimestamp(timestamp).strftime('%Y-%m-%d')
                fng_data[date] = {
                    'value': int(item['value']),
                    'classification': item['value_classification']
                }
            
            return fng_data
    except Exception as e:
        print(f"Fear & Greed error: {e}")
        return {}

def merge_data_sources(coingecko, binance):
    """Merge data sources, preferring Binance for overlapping dates"""
    merged = {}
    
    # Start with CoinGecko
    for date, data in coingecko.items():
        merged[date] = data.copy()
    
    # Override with Binance where available (more accurate)
    for date, data in binance.items():
        merged[date] = data.copy()
    
    return merged

def calculate_200wma(prices, date):
    """Calculate 200-week moving average at a given date"""
    dates = sorted([d for d in prices.keys() if d <= date])
    if len(dates) < 1400:  # 200 weeks = ~1400 days
        return None
    
    # Get prices for last 1400 days
    recent_dates = dates[-1400:]
    recent_prices = [prices[d]['price'] for d in recent_dates]
    
    return sum(recent_prices) / len(recent_prices)

def calculate_rsi(prices, date, period=14):
    """Calculate RSI at a given date"""
    dates = sorted([d for d in prices.keys() if d <= date])
    if len(dates) < period + 1:
        return None
    
    recent_dates = dates[-(period+1):]
    recent_prices = [prices[d]['price'] for d in recent_dates]
    
    gains = []
    losses = []
    
    for i in range(1, len(recent_prices)):
        change = recent_prices[i] - recent_prices[i-1]
        if change > 0:
            gains.append(change)
            losses.append(0)
        else:
            gains.append(0)
            losses.append(abs(change))
    
    avg_gain = sum(gains) / period
    avg_loss = sum(losses) / period
    
    if avg_loss == 0:
        return 100
    
    rs = avg_gain / avg_loss
    rsi = 100 - (100 / (1 + rs))
    
    return rsi

def find_halving_position(date):
    """Find position relative to Bitcoin halvings"""
    halvings = [
        ('2012-11-28', 1),
        ('2016-07-09', 2),
        ('2020-05-11', 3),
        ('2024-04-20', 4)
    ]
    
    date_dt = datetime.strptime(date, '%Y-%m-%d')
    
    for i, (halving_date, number) in enumerate(halvings):
        halving_dt = datetime.strptime(halving_date, '%Y-%m-%d')
        
        if date_dt < halving_dt:
            if i == 0:
                return {'cycle': 0, 'days_since_halving': None, 'days_to_next': (halving_dt - date_dt).days}
            else:
                prev_halving = datetime.strptime(halvings[i-1][0], '%Y-%m-%d')
                return {
                    'cycle': halvings[i-1][1],
                    'days_since_halving': (date_dt - prev_halving).days,
                    'days_to_next': (halving_dt - date_dt).days
                }
    
    # After last halving
    last_halving = datetime.strptime(halvings[-1][0], '%Y-%m-%d')
    return {
        'cycle': halvings[-1][1],
        'days_since_halving': (date_dt - last_halving).days,
        'days_to_next': None
    }

def compute_drawdowns(price_data, fng_data=None):
    """Compute all drawdowns with enhanced metrics"""
    dates = sorted(price_data.keys())
    if not dates:
        return [], {}
    
    drawdowns = []
    running_max = price_data[dates[0]]['price']
    running_max_date = dates[0]
    in_drawdown = False
    current_dd_start = None
    
    for i, date in enumerate(dates):
        price = price_data[date]['price']
        
        if price > running_max:
            # New ATH - close any open drawdown
            if in_drawdown and current_dd_start:
                # Find actual trough
                trough_date = None
                trough_price = running_max
                
                for d in dates:
                    if current_dd_start <= d < date:
                        if price_data[d]['price'] < trough_price:
                            trough_price = price_data[d]['price']
                            trough_date = d
                
                if trough_date and trough_price < running_max:
                    dd_pct = ((trough_price - running_max) / running_max) * 100
                    if dd_pct <= -10:  # Only >=10% drawdowns
                        drawdowns.append({
                            'peak_date': current_dd_start,
                            'peak_price': running_max,
                            'trough_date': trough_date,
                            'trough_price': trough_price,
                            'drawdown_pct': dd_pct
                        })
            
            running_max = price
            running_max_date = date
            in_drawdown = False
            current_dd_start = date
            
        elif price < running_max * 0.9:  # In drawdown (>10%)
            if not in_drawdown:
                in_drawdown = True
                current_dd_start = running_max_date
    
    # Handle ongoing drawdown
    if in_drawdown and current_dd_start:
        trough_date = None
        trough_price = running_max
        
        for d in dates:
            if current_dd_start <= d:
                if price_data[d]['price'] < trough_price:
                    trough_price = price_data[d]['price']
                    trough_date = d
        
        if trough_date:
            dd_pct = ((trough_price - running_max) / running_max) * 100
            if dd_pct <= -10:
                drawdowns.append({
                    'peak_date': current_dd_start,
                    'peak_price': running_max,
                    'trough_date': trough_date,
                    'trough_price': trough_price,
                    'drawdown_pct': dd_pct,
                    'ongoing': True
                })
    
    # Add metrics to each drawdown
    for dd in drawdowns:
        add_drawdown_metrics(dd, price_data, fng_data, dates)
    
    return drawdowns, price_data

def add_drawdown_metrics(dd, price_data, fng_data, dates):
    """Add comprehensive metrics to a drawdown"""
    peak_date = dd['peak_date']
    trough_date = dd['trough_date']
    peak_price = dd['peak_price']
    trough_price = dd['trough_price']
    
    peak_idx = dates.index(peak_date)
    trough_idx = dates.index(trough_date)
    
    # Days to trough
    dd['days_to_trough'] = trough_idx - peak_idx
    
    # Rebound metrics
    dd['rebound_20_days'] = None
    dd['rebound_50_days'] = None
    dd['recovery_days'] = None
    
    target_20 = trough_price * 1.20
    target_50 = trough_price * 1.50
    
    for i in range(trough_idx + 1, len(dates)):
        price = price_data[dates[i]]['price']
        
        if dd['rebound_20_days'] is None and price >= target_20:
            dd['rebound_20_days'] = i - trough_idx
        
        if dd['rebound_50_days'] is None and price >= target_50:
            dd['rebound_50_days'] = i - trough_idx
        
        if not dd.get('ongoing') and dd['recovery_days'] is None and price >= peak_price:
            dd['recovery_days'] = i - trough_idx
        
        if dd['rebound_50_days'] and (dd['recovery_days'] or dd.get('ongoing')):
            break
    
    # Volume at trough
    dd['trough_volume'] = price_data[trough_date].get('volume', 0)
    
    # Fear & Greed at trough (if available)
    if fng_data and trough_date in fng_data:
        dd['fng_at_trough'] = fng_data[trough_date]['value']
        dd['fng_classification'] = fng_data[trough_date]['classification']
    
    # 200-week MA
    dd['ma_200w_at_trough'] = calculate_200wma(price_data, trough_date)
    if dd['ma_200w_at_trough']:
        dd['distance_from_200wma'] = ((trough_price - dd['ma_200w_at_trough']) / dd['ma_200w_at_trough']) * 100
    
    # RSI at trough
    dd['rsi_at_trough'] = calculate_rsi(price_data, trough_date)
    
    # Halving cycle
    dd['halving_info'] = find_halving_position(trough_date)

def calculate_underwater_data(price_data):
    """Calculate drawdown from ATH for every day (underwater chart)"""
    dates = sorted(price_data.keys())
    underwater = {}
    running_max = 0
    
    for date in dates:
        price = price_data[date]['price']
        if price > running_max:
            running_max = price
        
        dd_pct = ((price - running_max) / running_max) * 100 if running_max > 0 else 0
        underwater[date] = {
            'drawdown_pct': dd_pct,
            'ath': running_max
        }
    
    return underwater

def calculate_buy_hold_returns(price_data, drawdowns):
    """Calculate returns for 'buy at -X% drawdown, hold N days' strategy"""
    strategies = []
    dd_levels = [10, 20, 30, 40, 50, 60, 70, 80]
    hold_periods = [30, 90, 180, 365, 730]
    
    dates = sorted(price_data.keys())
    
    for dd_level in dd_levels:
        for hold_days in hold_periods:
            returns = []
            
            for dd in drawdowns:
                if dd['drawdown_pct'] <= -dd_level:
                    trough_idx = dates.index(dd['trough_date'])
                    buy_price = dd['trough_price']
                    
                    sell_idx = trough_idx + hold_days
                    if sell_idx < len(dates):
                        sell_price = price_data[dates[sell_idx]]['price']
                        return_pct = ((sell_price - buy_price) / buy_price) * 100
                        returns.append(return_pct)
            
            if returns:
                strategies.append({
                    'drawdown_level': dd_level,
                    'hold_days': hold_days,
                    'avg_return': sum(returns) / len(returns),
                    'median_return': sorted(returns)[len(returns)//2],
                    'min_return': min(returns),
                    'max_return': max(returns),
                    'sample_size': len(returns)
                })
    
    return strategies

def fetch_current_price():
    """Fetch current BTC price from Binance"""
    try:
        url = "https://api.binance.com/api/v3/ticker/24hr?symbol=BTCUSDT"
        req = urllib.request.Request(url)
        req.add_header('User-Agent', 'Mozilla/5.0')
        with urllib.request.urlopen(req, timeout=10) as response:
            data = json.loads(response.read().decode())
            return {
                'price': float(data['lastPrice']),
                'high_24h': float(data['highPrice']),
                'low_24h': float(data['lowPrice']),
                'volume_24h': float(data['volume']),
                'price_change_24h_pct': float(data['priceChangePercent'])
            }
    except Exception as e:
        print(f"Error fetching current price: {e}")
        return None

def main():
    print("🚀 Fetching comprehensive Bitcoin data...\n")
    
    # Fetch all data sources
    coingecko = fetch_coingecko_full_history()
    time.sleep(1)
    
    binance = fetch_binance_full_history()
    time.sleep(1)
    
    fng = fetch_fear_greed_history()
    time.sleep(1)
    
    current = fetch_current_price()
    
    # Merge price data
    price_data = merge_data_sources(coingecko, binance)
    
    # Add today's price if we got it
    if current and price_data:
        today = datetime.now().strftime('%Y-%m-%d')
        price_data[today] = {
            'price': current['price'],
            'volume': current['volume_24h']
        }
    
    print(f"\n📊 Total days of data: {len(price_data)}")
    
    if not price_data:
        print("❌ Failed to fetch price data!")
        sys.exit(1)
    
    # Compute drawdowns
    print("💥 Computing drawdowns...")
    drawdowns, full_prices = compute_drawdowns(price_data, fng)
    
    # Sort by magnitude
    drawdowns.sort(key=lambda x: x['drawdown_pct'])
    
    print(f"\n✅ Found {len(drawdowns)} major drawdowns (>=10%):")
    for i, dd in enumerate(drawdowns[:10]):
        status = " [ONGOING]" if dd.get('ongoing') else ""
        print(f"  {i+1}. {dd['peak_date']} → {dd['trough_date']}: {dd['drawdown_pct']:.1f}%{status}")
    
    # Calculate underwater data
    print("\n🌊 Computing underwater chart data...")
    underwater = calculate_underwater_data(price_data)
    
    # Calculate buy-hold returns
    print("📈 Computing buy-hold return strategies...")
    strategies = calculate_buy_hold_returns(price_data, drawdowns)
    
    # Statistics
    recoverable = [d for d in drawdowns if not d.get('ongoing') and d.get('recovery_days')]
    
    stats = {
        'total_drawdowns_over_10pct': len(drawdowns),
        'average_drawdown_pct': sum(d['drawdown_pct'] for d in drawdowns) / len(drawdowns) if drawdowns else 0,
        'median_drawdown_pct': sorted([d['drawdown_pct'] for d in drawdowns])[len(drawdowns)//2] if drawdowns else 0,
        'worst_drawdown': min([d['drawdown_pct'] for d in drawdowns]) if drawdowns else 0,
        'average_days_to_trough': sum(d['days_to_trough'] for d in drawdowns) / len(drawdowns) if drawdowns else 0,
        'average_recovery_days': sum(d['recovery_days'] for d in recoverable) / len(recoverable) if recoverable else 0,
        'median_recovery_days': sorted([d['recovery_days'] for d in recoverable])[len(recoverable)//2] if recoverable else 0
    }
    
    # Prepare output
    output = {
        'generated_at': datetime.now().isoformat(),
        'data_sources': [
            'CoinGecko API - Full historical daily prices (2010+)',
            'Binance API - High-resolution daily OHLC (2017-08+)',
            'Alternative.me - Fear & Greed Index (2018+)',
            'Binance API - Current 24h price & volume'
        ],
        'total_days': len(full_prices),
        'date_range': {
            'start': min(full_prices.keys()),
            'end': max(full_prices.keys())
        },
        'current_metrics': current,
        'drawdowns': drawdowns,
        'underwater_data': underwater,
        'buy_hold_strategies': strategies,
        'daily_prices': full_prices,
        'statistics': stats
    }
    
    # Save
    with open('btc_data.json', 'w') as f:
        json.dump(output, f, indent=2)
    
    print(f"\n✅ Data saved to btc_data.json")
    print(f"   Date range: {output['date_range']['start']} to {output['date_range']['end']}")
    if current:
        print(f"   Current BTC: ${current['price']:,.2f}")
        print(f"   24h change: {current['price_change_24h_pct']:+.2f}%")
        print(f"   24h low: ${current['low_24h']:,.2f}")
        print(f"   24h high: ${current['high_24h']:,.2f}")

if __name__ == '__main__':
    main()
