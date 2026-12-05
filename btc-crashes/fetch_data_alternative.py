#!/usr/bin/env python3
"""
Fetch Bitcoin data using alternative sources that work without auth
"""

import json
import time
from datetime import datetime, timedelta
import urllib.request
import urllib.error
import sys

def fetch_blockchain_info():
    """Fetch from blockchain.com - most reliable free source"""
    url = "https://api.blockchain.info/charts/market-price?timespan=all&format=json&cors=true"
    
    print("Fetching blockchain.info...")
    try:
        req = urllib.request.Request(url)
        req.add_header('User-Agent', 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36')
        with urllib.request.urlopen(req, timeout=30) as response:
            data = json.loads(response.read().decode())
            daily_prices = {}
            for point in data['values']:
                timestamp = point['x']
                price = point['y']
                date = datetime.fromtimestamp(timestamp).strftime('%Y-%m-%d')
                
                # Only 2010+ (real market data)
                if datetime.fromtimestamp(timestamp).year >= 2010:
                    daily_prices[date] = {
                        'price': price,
                        'volume': 0  # blockchain.info doesn't provide volume in this endpoint
                    }
            return daily_prices
    except Exception as e:
        print(f"blockchain.info error: {e}")
        return {}

def fetch_coinpaprika():
    """Fetch from CoinPaprika - another free source"""
    # Get historical data
    print("Fetching CoinPaprika historical...")
    
    all_data = {}
    
    # CoinPaprika allows fetching historical data in chunks
    start_date = datetime(2013, 4, 28)  # CoinPaprika has data from this date
    end_date = datetime.now()
    
    current = start_date
    while current < end_date:
        try:
            date_str = current.strftime('%Y-%m-%d')
            url = f"https://api.coinpaprika.com/v1/tickers/btc-bitcoin/historical?start={date_str}&limit=1000&interval=1d"
            
            req = urllib.request.Request(url)
            req.add_header('User-Agent', 'Mozilla/5.0')
            
            with urllib.request.urlopen(req, timeout=30) as response:
                data = json.loads(response.read().decode())
                
                for item in data:
                    timestamp = item['timestamp']
                    date_obj = datetime.fromisoformat(timestamp.replace('Z', '+00:00'))
                    date_key = date_obj.strftime('%Y-%m-%d')
                    
                    all_data[date_key] = {
                        'price': item['price'],
                        'volume': item.get('volume_24h', 0)
                    }
                
                if len(data) < 1000:
                    break
                    
                current += timedelta(days=1000)
                time.sleep(1)
                
        except Exception as e:
            print(f"CoinPaprika error: {e}")
            break
    
    return all_data

def fetch_messari():
    """Fetch from Messari API"""
    print("Fetching Messari...")
    
    try:
        # Messari provides good free data
        url = "https://data.messari.io/api/v1/assets/btc/metrics/price/time-series?start=2010-07-18&interval=1d"
        
        req = urllib.request.Request(url)
        req.add_header('User-Agent', 'Mozilla/5.0')
        
        with urllib.request.urlopen(req, timeout=30) as response:
            data = json.loads(response.read().decode())
            
            daily_data = {}
            for point in data['data']['values']:
                timestamp_ms = point[0]
                price = point[4]  # close price
                
                if price and timestamp_ms:
                    date = datetime.fromtimestamp(timestamp_ms / 1000).strftime('%Y-%m-%d')
                    daily_data[date] = {
                        'price': price,
                        'volume': 0
                    }
            
            return daily_data
    except Exception as e:
        print(f"Messari error: {e}")
        return {}

def merge_sources(*sources):
    """Merge multiple data sources"""
    merged = {}
    
    for source in sources:
        for date, data in source.items():
            if date not in merged or data['price'] > 0:
                merged[date] = data.copy()
    
    return merged

def compute_drawdowns_simple(price_data):
    """Simple drawdown computation"""
    dates = sorted(price_data.keys())
    if not dates:
        return []
    
    drawdowns = []
    running_max = price_data[dates[0]]['price']
    running_max_date = dates[0]
    
    for date in dates:
        price = price_data[date]['price']
        
        if price > running_max:
            running_max = price
            running_max_date = date
        else:
            dd_pct = ((price - running_max) / running_max) * 100
            if dd_pct <= -10:
                # Check if this is a new drawdown or continuation
                is_new = True
                for dd in drawdowns:
                    if dd['peak_date'] == running_max_date and not dd.get('closed'):
                        # Update existing drawdown
                        if price < dd['trough_price']:
                            dd['trough_price'] = price
                            dd['trough_date'] = date
                            dd['drawdown_pct'] = dd_pct
                        is_new = False
                        break
                
                if is_new:
                    drawdowns.append({
                        'peak_date': running_max_date,
                        'peak_price': running_max,
                        'trough_date': date,
                        'trough_price': price,
                        'drawdown_pct': dd_pct,
                        'closed': False
                    })
    
    # Add metrics
    for dd in drawdowns:
        peak_idx = dates.index(dd['peak_date'])
        trough_idx = dates.index(dd['trough_date'])
        dd['days_to_trough'] = trough_idx - peak_idx
        
        # Check if recovered
        dd['recovery_days'] = None
        for i in range(trough_idx + 1, len(dates)):
            if price_data[dates[i]]['price'] >= dd['peak_price']:
                dd['recovery_days'] = i - trough_idx
                dd['closed'] = True
                break
        
        # Rebound metrics
        dd['rebound_20_days'] = None
        dd['rebound_50_days'] = None
        target_20 = dd['trough_price'] * 1.20
        target_50 = dd['trough_price'] * 1.50
        
        for i in range(trough_idx + 1, len(dates)):
            price = price_data[dates[i]]['price']
            if dd['rebound_20_days'] is None and price >= target_20:
                dd['rebound_20_days'] = i - trough_idx
            if dd['rebound_50_days'] is None and price >= target_50:
                dd['rebound_50_days'] = i - trough_idx
            if dd['rebound_50_days']:
                break
        
        # Mark ongoing if not closed
        if not dd['closed']:
            dd['ongoing'] = True
    
    return [dd for dd in drawdowns if dd['drawdown_pct'] <= -10]

def calculate_underwater(price_data):
    """Calculate underwater (drawdown from ATH) data"""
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

def main():
    print("🔄 Fetching Bitcoin data from alternative sources...\n")
    
    # Try multiple sources
    blockchain = fetch_blockchain_info()
    time.sleep(2)
    
    coinpaprika = fetch_coinpaprika()
    time.sleep(2)
    
    messari = fetch_messari()
    
    # Merge all
    price_data = merge_sources(blockchain, coinpaprika, messari)
    
    print(f"\n📊 Total days: {len(price_data)}")
    
    if len(price_data) < 100:
        print("❌ Not enough data!")
        sys.exit(1)
    
    # Compute
    print("💥 Computing drawdowns...")
    drawdowns = compute_drawdowns_simple(price_data)
    drawdowns.sort(key=lambda x: x['drawdown_pct'])
    
    print(f"✅ Found {len(drawdowns)} drawdowns")
    for i, dd in enumerate(drawdowns[:10]):
        status = " [ONGOING]" if dd.get('ongoing') else ""
        print(f"  {i+1}. {dd['peak_date']} → {dd['trough_date']}: {dd['drawdown_pct']:.1f}%{status}")
    
    # Underwater
    underwater = calculate_underwater(price_data)
    
    # Get current price (last date)
    last_date = max(price_data.keys())
    current_price = price_data[last_date]['price']
    
    # Stats
    recoverable = [d for d in drawdowns if d.get('recovery_days')]
    stats = {
        'total_drawdowns_over_10pct': len(drawdowns),
        'average_drawdown_pct': sum(d['drawdown_pct'] for d in drawdowns) / len(drawdowns) if drawdowns else 0,
        'worst_drawdown': min([d['drawdown_pct'] for d in drawdowns]) if drawdowns else 0,
        'average_recovery_days': sum(d['recovery_days'] for d in recoverable) / len(recoverable) if recoverable else 0
    }
    
    output = {
        'generated_at': datetime.now().isoformat(),
        'data_sources': [
            'blockchain.info - Full history',
            'CoinPaprika API - 2013+',
            'Messari API - 2010+'
        ],
        'total_days': len(price_data),
        'date_range': {
            'start': min(price_data.keys()),
            'end': max(price_data.keys())
        },
        'current_metrics': {
            'price': current_price,
            'timestamp': datetime.now().isoformat()
        },
        'drawdowns': drawdowns,
        'underwater_data': underwater,
        'daily_prices': price_data,
        'statistics': stats
    }
    
    with open('btc_data.json', 'w') as f:
        json.dump(output, f, indent=2)
    
    print(f"\n✅ Saved to btc_data.json")
    print(f"   Range: {output['date_range']['start']} to {output['date_range']['end']}")
    print(f"   Current: ${current_price:,.2f}")

if __name__ == '__main__':
    main()
