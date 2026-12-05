#!/usr/bin/env python3
"""
Fetch historical Bitcoin price data and compute major drawdowns.
Using alternative free data sources.
"""

import json
import time
from datetime import datetime, timedelta
import urllib.request
import urllib.error

def fetch_blockchain_info():
    """Fetch from blockchain.com charts API"""
    url = "https://api.blockchain.info/charts/market-price?timespan=all&format=json&cors=true"
    
    print("Fetching blockchain.info data...")
    try:
        req = urllib.request.Request(url)
        req.add_header('User-Agent', 'Mozilla/5.0')
        with urllib.request.urlopen(req, timeout=30) as response:
            data = json.loads(response.read().decode())
            daily_prices = {}
            for point in data['values']:
                timestamp = point['x']
                price = point['y']
                date = datetime.fromtimestamp(timestamp).strftime('%Y-%m-%d')
                daily_prices[date] = price
            return daily_prices
    except Exception as e:
        print(f"blockchain.info error: {e}")
        return {}

def fetch_coinbase_spot():
    """Fetch current spot price from Coinbase"""
    url = "https://api.coinbase.com/v2/prices/BTC-USD/spot"
    
    print("Fetching Coinbase current price...")
    try:
        req = urllib.request.Request(url)
        req.add_header('User-Agent', 'Mozilla/5.0')
        with urllib.request.urlopen(req, timeout=10) as response:
            data = json.loads(response.read().decode())
            return float(data['data']['amount'])
    except Exception as e:
        print(f"Coinbase error: {e}")
        return None

def fetch_kraken_ohlc():
    """Fetch recent data from Kraken"""
    # Get last 720 days (1440 data points at 12h intervals, then daily)
    url = "https://api.kraken.com/0/public/OHLC?pair=XBTUSD&interval=1440"
    
    print("Fetching Kraken data...")
    try:
        req = urllib.request.Request(url)
        req.add_header('User-Agent', 'Mozilla/5.0')
        with urllib.request.urlopen(req, timeout=30) as response:
            data = json.loads(response.read().decode())
            if data.get('error') and len(data['error']) > 0:
                print(f"Kraken API error: {data['error']}")
                return {}
            
            result_key = list(data['result'].keys())[0] if data.get('result') else None
            if not result_key or result_key == 'last':
                return {}
                
            ohlc_data = data['result'][result_key]
            daily_prices = {}
            for candle in ohlc_data:
                timestamp = candle[0]
                close_price = float(candle[4])
                date = datetime.fromtimestamp(timestamp).strftime('%Y-%m-%d')
                daily_prices[date] = close_price
            return daily_prices
    except Exception as e:
        print(f"Kraken error: {e}")
        return {}

def merge_price_data(*sources):
    """Merge multiple data sources"""
    merged = {}
    for source in sources:
        merged.update(source)
    
    # Sort by date
    sorted_dates = sorted(merged.keys())
    return {date: merged[date] for date in sorted_dates}

def compute_drawdowns(price_data):
    """Compute all drawdowns from peak to trough"""
    dates = sorted(price_data.keys())
    if not dates:
        return [], {}
    
    drawdowns = []
    running_max = price_data[dates[0]]
    running_max_date = dates[0]
    in_drawdown = False
    current_dd_start = None
    
    for i, date in enumerate(dates):
        price = price_data[date]
        
        if price > running_max:
            # New high - close any open drawdown
            if in_drawdown and current_dd_start:
                # Find the actual trough before this new high
                trough_date = None
                trough_price = running_max
                for d in dates:
                    if current_dd_start <= d < date:
                        if price_data[d] < trough_price:
                            trough_price = price_data[d]
                            trough_date = d
                
                if trough_date and trough_price < running_max:
                    dd_pct = ((trough_price - running_max) / running_max) * 100
                    if dd_pct <= -10:  # Only record drawdowns >= 10%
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
        elif price < running_max * 0.9:  # In drawdown (>10% from peak)
            if not in_drawdown:
                in_drawdown = True
                current_dd_start = running_max_date
    
    # Handle ongoing drawdown
    if in_drawdown and current_dd_start:
        current_price = price_data[dates[-1]]
        if current_price < running_max:
            trough_date = None
            trough_price = running_max
            for d in dates:
                if current_dd_start <= d:
                    if price_data[d] < trough_price:
                        trough_price = price_data[d]
                        trough_date = d
            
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
    
    return drawdowns, price_data

def calculate_recovery_days(drawdown, price_data):
    """Calculate recovery metrics for a drawdown"""
    dates = sorted(price_data.keys())
    trough_date = drawdown['trough_date']
    peak_price = drawdown['peak_price']
    trough_price = drawdown['trough_price']
    
    trough_idx = dates.index(trough_date)
    
    # Days peak to trough
    peak_idx = dates.index(drawdown['peak_date'])
    days_to_trough = trough_idx - peak_idx
    
    # First +20% rebound
    rebound_20_days = None
    target_20 = trough_price * 1.20
    for i in range(trough_idx + 1, len(dates)):
        if price_data[dates[i]] >= target_20:
            rebound_20_days = i - trough_idx
            break
    
    # First +50% rebound
    rebound_50_days = None
    target_50 = trough_price * 1.50
    for i in range(trough_idx + 1, len(dates)):
        if price_data[dates[i]] >= target_50:
            rebound_50_days = i - trough_idx
            break
    
    # Full recovery to peak
    recovery_days = None
    if not drawdown.get('ongoing'):
        for i in range(trough_idx + 1, len(dates)):
            if price_data[dates[i]] >= peak_price:
                recovery_days = i - trough_idx
                break
    
    return {
        'days_to_trough': days_to_trough,
        'rebound_20_days': rebound_20_days,
        'rebound_50_days': rebound_50_days,
        'recovery_days': recovery_days
    }

def main():
    print("Fetching Bitcoin historical price data...\n")
    
    # Try multiple sources
    blockchain_data = fetch_blockchain_info()
    time.sleep(1)
    
    kraken_data = fetch_kraken_ohlc()
    time.sleep(1)
    
    current_price = fetch_coinbase_spot()
    
    # Merge all sources
    price_data = merge_price_data(blockchain_data, kraken_data)
    
    # Add today's price if we got it
    if current_price and price_data:
        today = datetime.now().strftime('%Y-%m-%d')
        price_data[today] = current_price
    
    print(f"\nTotal days of data: {len(price_data)}")
    
    if not price_data:
        print("❌ Failed to fetch price data from all sources!")
        return
    
    # Compute drawdowns
    print("Computing drawdowns...")
    drawdowns, full_prices = compute_drawdowns(price_data)
    
    # Add recovery metrics
    for dd in drawdowns:
        recovery = calculate_recovery_days(dd, full_prices)
        dd.update(recovery)
    
    # Sort by drawdown magnitude
    drawdowns.sort(key=lambda x: x['drawdown_pct'])
    
    print(f"\nFound {len(drawdowns)} major drawdowns (>=10%):")
    for i, dd in enumerate(drawdowns[:15]):
        status = " [ONGOING]" if dd.get('ongoing') else ""
        print(f"  {i+1}. {dd['peak_date']} → {dd['trough_date']}: {dd['drawdown_pct']:.1f}%{status}")
    
    # Prepare output
    current_metrics = {
        'price': current_price or (full_prices[max(full_prices.keys())] if full_prices else None),
        'timestamp': datetime.now().isoformat()
    }
    
    output = {
        'generated_at': datetime.now().isoformat(),
        'data_sources': [
            'blockchain.info - Historical daily prices',
            'Kraken API - Recent daily OHLC',
            'Coinbase API - Current spot price'
        ],
        'total_days': len(full_prices),
        'date_range': {
            'start': min(full_prices.keys()) if full_prices else None,
            'end': max(full_prices.keys()) if full_prices else None
        },
        'current_metrics': current_metrics,
        'drawdowns': drawdowns,
        'daily_prices': full_prices,
        'statistics': {
            'total_drawdowns_over_10pct': len(drawdowns),
            'average_drawdown_pct': sum(d['drawdown_pct'] for d in drawdowns) / len(drawdowns) if drawdowns else 0,
            'median_drawdown_pct': sorted([d['drawdown_pct'] for d in drawdowns])[len(drawdowns)//2] if drawdowns else 0,
            'worst_drawdown': min([d['drawdown_pct'] for d in drawdowns]) if drawdowns else 0,
            'average_days_to_trough': sum(d['days_to_trough'] for d in drawdowns) / len(drawdowns) if drawdowns else 0,
        }
    }
    
    # Save
    with open('btc_data.json', 'w') as f:
        json.dump(output, f, indent=2)
    
    print(f"\n✅ Data saved to btc_data.json")
    print(f"   Date range: {output['date_range']['start']} to {output['date_range']['end']}")
    print(f"   Current BTC price: ${current_metrics['price']:,.2f}" if current_metrics['price'] else "")

if __name__ == '__main__':
    main()
