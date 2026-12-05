#!/usr/bin/env python3
"""
Build complete Bitcoin price dataset from CoinMetrics + Binance
With proper drawdown calculations and all requested metrics
"""

import csv
import json
import os
import urllib.request
import urllib.error
from datetime import datetime, timedelta, timezone
import time

def utcnow():
    return datetime.now(timezone.utc)

def utc_today():
    return utcnow().strftime('%Y-%m-%d')

def write_json(path, payload, pretty=False):
    tmp = path + '.tmp'
    with open(tmp, 'w') as f:
        if pretty:
            json.dump(payload, f, indent=2)
        else:
            json.dump(payload, f, separators=(',', ':'))
        f.write('\n')
    os.replace(tmp, path)

def load_coinmetrics():
    """Load CoinMetrics daily closes plus MVRV / realized price when the columns exist."""
    print("📂 Loading CoinMetrics data...")
    prices = {}
    onchain = {}

    with open('coinmetrics_btc.csv', 'r') as f:
        reader = csv.DictReader(f)
        for row in reader:
            date = row['time']
            price_str = row.get('PriceUSD', '')
            if not price_str or not price_str.strip():
                continue
            try:
                price = float(price_str)
            except ValueError:
                continue
            if price <= 0:
                continue
            prices[date] = price
            try:
                mvrv = float(row['CapMVRVCur']) if row.get('CapMVRVCur') else None
                mkt = float(row['CapMrktCurUSD']) if row.get('CapMrktCurUSD') else None
                supply = float(row['SplyCur']) if row.get('SplyCur') else None
            except ValueError:
                mvrv = mkt = supply = None
            if mvrv and mkt and supply and mvrv > 0 and supply > 0:
                onchain[date] = {
                    'mvrv': mvrv,
                    'realized_price': mkt / mvrv / supply
                }

    print(f"  ✓ Loaded {len(prices)} days from CoinMetrics, {len(onchain)} with MVRV")
    return prices, onchain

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
        today = utc_today()
        for kline in klines:
            ts_ms = kline[0]
            close = float(kline[4])
            low = float(kline[3])
            # Binance daily candles open at 00:00 UTC. The in-progress candle is not a historical close.
            date = datetime.fromtimestamp(ts_ms / 1000, timezone.utc).strftime('%Y-%m-%d')
            if date >= today or not (close > 0):
                continue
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
                date = datetime.fromtimestamp(ts, timezone.utc).strftime('%Y-%m-%d')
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
    Threshold study, not a live signal.
    The signal is the first close at or below −X% from the ATH then in force.
    Fill is the next completed daily close (the signal close itself is not the fill).
    Exit is the first close on or after fill date + hold calendar days.
    Episodes that have not reached that exit are counted as immature and left out of the return stats.
    Fees and slippage are 0. This is an idealized daily-close simulation.
    """
    print("📈 Computing threshold study (next-close fill, 0 fees)...")

    dates = sorted(prices.keys())
    underwater = compute_underwater(prices)
    strategies = []
    trades = []
    dd_levels = [30, 50, 70]
    hold_days = [365, 730, 1460]

    for dd_level in dd_levels:
        for hold_period in hold_days:
            matured = []
            immature = 0
            cycles = set()
            in_zone = False
            for i, date in enumerate(dates):
                below = underwater[date]['drawdown_pct'] <= -dd_level
                if below and not in_zone:
                    cycle_peak = None
                    ath_px = underwater[date]['ath']
                    for back in range(i, -1, -1):
                        if prices[dates[back]] == ath_px:
                            cycle_peak = dates[back]
                            break
                    cycles.add(cycle_peak)
                    if i + 1 >= len(dates):
                        immature += 1
                        trades.append({
                            'drawdown_level': dd_level,
                            'hold_days': hold_period,
                            'cycle_peak': cycle_peak,
                            'signal_date': date,
                            'fill_date': '',
                            'exit_date': '',
                            'buy_price': '',
                            'sell_price': '',
                            'return_pct': '',
                            'matured': False
                        })
                    else:
                        fill_date = dates[i + 1]
                        buy_price = prices[fill_date]
                        target = datetime.strptime(fill_date, '%Y-%m-%d') + timedelta(days=hold_period)
                        exit_date = None
                        sell_price = None
                        for j in range(i + 1, len(dates)):
                            if datetime.strptime(dates[j], '%Y-%m-%d') >= target:
                                exit_date = dates[j]
                                sell_price = prices[exit_date]
                                break
                        row = {
                            'drawdown_level': dd_level,
                            'hold_days': hold_period,
                            'cycle_peak': cycle_peak,
                            'signal_date': date,
                            'fill_date': fill_date,
                            'exit_date': exit_date or '',
                            'buy_price': buy_price,
                            'sell_price': sell_price if sell_price is not None else '',
                            'return_pct': '',
                            'matured': exit_date is not None
                        }
                        if exit_date is None:
                            immature += 1
                        else:
                            ret = ((sell_price - buy_price) / buy_price) * 100
                            row['return_pct'] = ret
                            matured.append(ret)
                        trades.append(row)
                in_zone = below
            if matured or immature:
                strategies.append({
                    'drawdown_level': dd_level,
                    'hold_days': hold_period,
                    'hold_years': hold_period / 365,
                    'avg_return': sum(matured) / len(matured) if matured else None,
                    'median_return': sorted(matured)[len(matured)//2] if matured else None,
                    'min_return': min(matured) if matured else None,
                    'max_return': max(matured) if matured else None,
                    'win_rate': (len([r for r in matured if r > 0]) / len(matured) * 100) if matured else None,
                    'sample_size': len(matured),
                    'trade_count': len(matured) + immature,
                    'immature_count': immature,
                    'cycle_count': len([c for c in cycles if c]),
                    'fee_pct': 0,
                    'fill': 'next_completed_daily_close',
                    'note_zh': '事后统计。信号是当天收盘，成交用下一根已完成日线的收盘，不用信号当天的收盘。费用和滑点按 0。持有期还没走完的样本单独计数，不进平均数。',
                    'note_en': 'Hindsight study. The signal is that day’s close; the fill is the next completed daily close, not the signal close. Fees and slippage are 0. Samples that have not reached the exit are counted separately and left out of the average.'
                })

    print(f"  ✓ {len(strategies)} strategy rows, {len(trades)} trade rows")
    return strategies, trades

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

def attach_intraday(drawdowns, binance_candles):
    """Copy verified daily-low prints onto each event. Do not invent a wick.

    A later completed Binance low can update only an ongoing event, and only
    when it prints after the day the static file was checked. Historical
    events keep the verified Bitstamp low.
    """
    path = 'intraday_lows.json'
    if not os.path.exists(path):
        raise FileNotFoundError(path)
    with open(path) as f:
        book = json.load(f)
    checked = book.get('checked_through')
    events = book.get('events') or {}
    for dd in drawdowns:
        rec = events.get(dd.get('event_id'))
        if rec is None:
            rec = next((
                row for row in events.values()
                if row.get('peak_date') == dd['peak_date'] and row.get('trough_date') == dd['trough_date']
            ), None)
        note_zh = (rec or {}).get('note_zh') or '未确认。没有覆盖这段窗口的公开日线最低价。'
        note_en = (rec or {}).get('note_en') or 'Unconfirmed. No public daily low covers this window.'
        low = None if not rec or rec.get('status') != 'verified' or rec.get('low') is None else float(rec['low'])
        low_date = None if low is None else rec['low_date']
        exchange = None if low is None else rec['exchange']
        pair = None if low is None else rec['pair']
        quote = None if low is None else rec['quote']
        if low is not None and dd.get('ongoing') and checked and binance_candles:
            for date, candle in binance_candles.items():
                price = candle.get('low') if isinstance(candle, dict) else None
                if not price or not (date > checked and date >= dd['peak_date']):
                    continue
                if price < low:
                    low = float(price)
                    low_date = date
                    exchange = 'Binance'
                    pair = 'BTCUSDT'
                    quote = 'USDT'
                    note_zh = '已核实文件里的日期之后，Binance BTCUSDT 出现了更低的日线最低价，盘中最低改用这一根。报价是 USDT，没有换算成美元。'
                    note_en = 'After the verified file, a Binance BTCUSDT daily low printed lower, so the intraday low uses that candle. The quote is USDT and is not converted.'
        dd['intraday_status'] = 'verified' if low is not None else 'unconfirmed'
        dd['intraday_low'] = low
        dd['intraday_low_date'] = low_date
        dd['intraday_exchange'] = exchange
        dd['intraday_pair'] = pair
        dd['intraday_quote'] = quote
        dd['intraday_drawdown_pct'] = None if low is None else (low - dd['peak_price']) / dd['peak_price'] * 100
        dd['intraday_basis'] = 'from_same_peak_close'
        dd['intraday_note_zh'] = note_zh
        dd['intraday_note_en'] = note_en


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

def price_on_or_after(dates, prices, start_date, offset_days):
    target = datetime.strptime(start_date, '%Y-%m-%d') + timedelta(days=offset_days)
    for date in dates:
        if datetime.strptime(date, '%Y-%m-%d') >= target:
            px = prices[date]
            base = prices[start_date]
            return {
                'date': date,
                'price': px,
                'return_pct': ((px - base) / base) * 100 if base else None
            }
    return None

def linreg(xs, ys):
    n = len(xs)
    sx, sy = sum(xs), sum(ys)
    sxy = sum(x * y for x, y in zip(xs, ys))
    sx2 = sum(x * x for x in xs)
    den = n * sx2 - sx * sx
    if den == 0:
        return None
    slope = (n * sxy - sx * sy) / den
    intercept = (sy - slope * sx) / n
    mean_y = sy / n
    ss_tot = sum((y - mean_y) ** 2 for y in ys)
    ss_res = sum((y - (intercept + slope * x)) ** 2 for x, y in zip(xs, ys))
    r2 = 1 - ss_res / ss_tot if ss_tot else None
    return slope, intercept, r2

def build_extras(prices, onchain, drawdowns, fng, live):
    dates = sorted(prices.keys())
    print("📎 Building returns, paths, on-chain and reference inputs...")

    returns_by_trough = {}
    for dd in drawdowns:
        block = {}
        for label, days in (('m1', 30), ('m3', 90), ('m6', 180), ('m12', 365)):
            block[label] = price_on_or_after(dates, prices, dd['trough_date'], days)
        returns_by_trough[dd['trough_date'] + '|' + dd['peak_date']] = block

    drops = []
    for a, b in zip(dates, dates[1:]):
        if days_between(a, b) != 1:
            continue
        change = (prices[b] - prices[a]) / prices[a] * 100
        drops.append({
            'date': b,
            'prev_date': a,
            'prev_close': prices[a],
            'close': prices[b],
            'change_pct': change
        })
    drops.sort(key=lambda x: x['change_pct'])
    top_daily_drops = drops[:15]

    # Month-end close to previous month-end close.
    by_month = {}
    for date in dates:
        by_month[date[:7]] = prices[date]
    months = sorted(by_month)
    monthly = []
    for i in range(1, len(months)):
        prev, cur = months[i - 1], months[i]
        monthly.append({
            'month': cur,
            'return_pct': (by_month[cur] - by_month[prev]) / by_month[prev] * 100
        })

    major = [d for d in drawdowns
             if d.get('kind') == 'ath_cycle' and not d.get('ongoing')
             and d['drawdown_pct'] <= -75 and d['days_to_trough'] >= 150]
    major.sort(key=lambda d: d['peak_date'])
    current = next((d for d in drawdowns if d.get('ongoing') and d.get('kind') == 'ath_cycle'), None)

    def path_for(dd, until_recovery=True):
        peak_dt = datetime.strptime(dd['peak_date'], '%Y-%m-%d')
        end_limit = None
        if until_recovery and dd.get('recovery_days'):
            end_limit = peak_dt + timedelta(days=dd['days_to_trough'] + dd['recovery_days'])
        pts = []
        for i, date in enumerate(dates):
            if date < dd['peak_date']:
                continue
            dt = datetime.strptime(date, '%Y-%m-%d')
            if end_limit and dt > end_limit:
                break
            day = (dt - peak_dt).days
            if day % 7 == 0 or date in (dd['peak_date'], dd['trough_date']) or date == dates[-1]:
                pts.append({'day': day, 'dd': (prices[date] / dd['peak_price'] - 1) * 100})
        return pts

    names = {
        '2011-06-08': {'zh': '2011', 'en': '2011'},
        '2013-12-04': {'zh': '2013–15', 'en': '2013–15'},
        '2017-12-16': {'zh': '2017–18', 'en': '2017–18'},
        '2021-11-08': {'zh': '2021–22', 'en': '2021–22'},
    }
    cycle_paths = []
    for dd in major:
        cycle_paths.append({
            'peak_date': dd['peak_date'],
            'drawdown_pct': dd['drawdown_pct'],
            'label': names.get(dd['peak_date'], {'zh': dd['peak_date'][:4], 'en': dd['peak_date'][:4]}),
            'current': False,
            'points': path_for(dd)
        })
    if current:
        cycle_paths.append({
            'peak_date': current['peak_date'],
            'drawdown_pct': current['drawdown_pct'],
            'label': {'zh': '本轮', 'en': 'This cycle'},
            'current': True,
            'points': path_for(current, until_recovery=False)
        })

    halvings = ['2012-11-28', '2016-07-09', '2020-05-11', '2024-04-20']
    halving_paths = []
    for i, h in enumerate(halvings):
        if h not in prices:
            # nearest later close
            h_use = next((d for d in dates if d >= h), None)
        else:
            h_use = h
        if not h_use:
            continue
        base = prices[h_use]
        nxt = halvings[i + 1] if i + 1 < len(halvings) else None
        hdt = datetime.strptime(h_use, '%Y-%m-%d')
        pts = []
        for date in dates:
            if date < h_use:
                continue
            if nxt and date >= nxt:
                break
            day = days_between(h_use, date)
            if day % 14 == 0 or date == dates[-1]:
                pts.append({'day': day, 'multiple': prices[date] / base})
        halving_paths.append({
            'halving_date': h,
            'price_on_halving': base,
            'price_date': h_use,
            'current': i == len(halvings) - 1,
            'label': {'zh': f'第{i+1}次减半', 'en': f'Halving {i+1}'},
            'points': pts
        })

    fng_history = [{'date': d, 'value': fng[d]['value']} for d in sorted(fng)]

    onchain_weekly = []
    oc_dates = sorted(onchain)
    for i, date in enumerate(oc_dates):
        if i % 7 == 0 or date == oc_dates[-1]:
            onchain_weekly.append({
                'date': date,
                'mvrv': onchain[date]['mvrv'],
                'realized_price': onchain[date]['realized_price']
            })

    depths = [d['drawdown_pct'] for d in major]  # negative numbers
    mean_dd = sum(depths) / len(depths)
    ordered = sorted(depths)
    median_dd = (ordered[len(ordered)//2 - 1] + ordered[len(ordered)//2]) / 2
    fit = linreg(list(range(len(depths))), [abs(x) for x in depths])
    extrapolation = None
    if fit:
        slope, intercept, r2 = fit
        next_mag = intercept + slope * len(depths)
        extrapolation = {
            'next_drawdown_pct': -next_mag,
            'slope_per_cycle': -slope,
            'r_squared': r2,
            'n': len(depths),
            'note_zh': '只用上面四次大熊的跌幅对周期序号做直线拟合，外推下一次。样本只有 4 个，只是算术示意，不是预测。',
            'note_en': 'Straight line through the four bear-market depths above, stepped one cycle forward. Four points only — an arithmetic sketch, not a forecast.'
        }

    # 200-week average of daily closes, ending on the last close in the file.
    ma_window = dates[-1400:]
    ma_200 = sum(prices[d] for d in ma_window) / len(ma_window) if len(ma_window) == 1400 else None
    latest_oc = onchain[oc_dates[-1]] if oc_dates else None

    reference_inputs = {
        'ath': {'date': max(dates, key=lambda d: prices[d]), 'close': max(prices.values())},
        'major_bears': [{
            'peak_date': d['peak_date'],
            'trough_date': d['trough_date'],
            'peak_price': d['peak_price'],
            'trough_price': d['trough_price'],
            'drawdown_pct': d['drawdown_pct'],
            'label': names.get(d['peak_date'], {'zh': d['peak_date'], 'en': d['peak_date']})
        } for d in major],
        'mean_drawdown_pct': mean_dd,
        'median_drawdown_pct': median_dd,
        'extrapolation': extrapolation,
        'prev_cycle_close_ath': {
            'date': '2021-11-08',
            'price': prices.get('2021-11-08'),
            'source': 'CoinMetrics PriceUSD close'
        },
        'prev_cycle_intraday_high': {
            'date': '2021-11-10',
            'price': 69000.0,
            'source': 'Binance BTCUSDT 1d high on 2021-11-10 (kline high = 69000)'
        },
        'realized_price': None if not latest_oc else {
            'date': oc_dates[-1],
            'price': latest_oc['realized_price'],
            'mvrv': latest_oc['mvrv'],
            'source': 'CoinMetrics CapMrktCurUSD / CapMVRVCur / SplyCur. Series ends on this date; not extended.'
        },
        'ma_200w': {
            'date': dates[-1],
            'price': ma_200,
            'source': 'Simple average of the last 1400 daily closes (200 weeks)'
        }
    }
    print(f"  ✓ major bears {len(major)}, mean {mean_dd:.2f}%, median {median_dd:.2f}%")
    if extrapolation:
        print(f"  ✓ extrapolated next depth {extrapolation['next_drawdown_pct']:.2f}%  R² {extrapolation['r_squared']:.3f}")
    print(f"  ✓ 200w MA ${ma_200:,.0f}" if ma_200 else "  ⚠ no 200w MA")
    return {
        'returns_by_trough': returns_by_trough,
        'top_daily_drops': top_daily_drops,
        'monthly_returns': monthly,
        'cycle_paths': cycle_paths,
        'halving_paths': halving_paths,
        'fng_history': fng_history,
        'onchain_weekly': onchain_weekly,
        'reference_inputs': reference_inputs
    }

def main():
    print("🚀 Building complete Bitcoin crash dataset\n")
    
    # Load data
    coinmetrics, onchain = load_coinmetrics()
    last_cm = max(coinmetrics.keys())
    # Binance daily closes extend the series after CoinMetrics ends.
    # History stays on CoinMetrics PriceUSD so published anchors are not restated.
    binance = fetch_binance_klines(datetime.strptime(last_cm, '%Y-%m-%d') + timedelta(days=1))
    
    prices = dict(coinmetrics)
    for date, candle in binance.items():
        if date > last_cm:
            prices[date] = candle['close']
    # The live ticker is not written into the daily series. The page fetches it separately.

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

    narr_path = 'crash_narratives.json'
    narratives = []
    if os.path.exists(narr_path):
        with open(narr_path) as f:
            narratives = json.load(f).get('crashes', [])
    for dd in drawdowns:
        hits = [n for n in narratives if n.get('peak_date') == dd['peak_date'] and n.get('kind', dd.get('kind'))]
        same_kind = [n for n in narratives if n.get('peak_date') == dd['peak_date']]
        if dd.get('kind') == 'local':
            same_kind = [n for n in same_kind if n.get('trough_date') == dd['trough_date']] or same_kind
        exact = [n for n in same_kind if n.get('trough_date') == dd['trough_date']]
        chosen = (exact or same_kind or [None])[0]
        if chosen:
            dd['event_id'] = chosen['id']
        else:
            dd['event_id'] = ('local-' if dd.get('kind') == 'local' else 'ath-') + dd['peak_date']
        dd['price_basis'] = 'completed_daily_close'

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
    
    strategies, trades = compute_buy_hold_returns(prices, drawdowns)
    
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
    
    extras = build_extras(prices, onchain, drawdowns, fng, None)
    for dd in drawdowns:
        extra = extras['returns_by_trough'].get(dd['trough_date'] + '|' + dd['peak_date'])
        if extra:
            dd['returns_after_trough'] = extra

    def refuse(msg):
        print(f'\nREFUSE to publish: {msg}')
        print('Last published files are left untouched.')
        raise SystemExit(1)

    gaps = [(a, b) for a, b in zip(dates, dates[1:]) if days_between(a, b) != 1]
    if gaps:
        refuse(f'{len(gaps)} gaps in the daily series, first {gaps[0]}')
    if dates[-1] >= utc_today():
        refuse(f'series end {dates[-1]} is not a completed UTC day')
    if dates[-1] < (utcnow().date() - timedelta(days=3)).isoformat():
        refuse(f'series ends {dates[-1]}, more than 3 days behind UTC today')
    if not fng:
        refuse('Fear & Greed fetch returned nothing')
    binance_dates = [d for d in dates if d > last_cm]
    if not binance_dates:
        refuse('Binance extension is empty')
    if days_between(last_cm, binance_dates[0]) != 1:
        refuse(f'splice is not continuous: {last_cm} then {binance_dates[0]}')
    if not os.path.exists('intraday_lows.json'):
        refuse('intraday_lows.json is missing, so the wick file would be dropped')
    try:
        attach_intraday(drawdowns, binance)
    except (OSError, json.JSONDecodeError, KeyError, TypeError, ValueError) as exc:
        refuse(f'intraday file could not be applied: {exc}')

    ongoing = [d for d in cycles if d.get('ongoing')]
    current = ongoing[0] if ongoing else None
    finished = [d for d in cycles if not d.get('ongoing')]
    if current:
        window = [prices[d] for d in dates if current['peak_date'] <= d <= dates[-1]]
        if abs(min(window) - current['trough_price']) > 1e-6:
            refuse('ongoing trough is not the minimum completed close since the peak')
        deeper = [d for d in finished if d['drawdown_pct'] < current['drawdown_pct'] - 1e-9]
        majors = [d for d in finished if d['drawdown_pct'] <= -75 and d['days_to_trough'] >= 150]
        similar = [d for d in finished if d.get('recovery_days') and d['drawdown_pct'] <= current['drawdown_pct'] + 1e-6]
        hero = {
            'close_drawdown_pct': current['drawdown_pct'],
            'peak_date': current['peak_date'],
            'peak_price': current['peak_price'],
            'trough_date': current['trough_date'],
            'trough_close': current['trough_price'],
            'days_to_trough': current['days_to_trough'],
            'finished_ath_count': len(finished),
            'deeper_finished_count': len(deeper),
            'major_bear_count': len(majors),
            'major_bears_deeper_count': len([d for d in majors if d['drawdown_pct'] < current['drawdown_pct'] - 1e-9]),
            'similar_recovered_count': len(similar),
            'similar_median_recovery_days': _median([d['recovery_days'] for d in similar]),
            'similar_rule_zh': '已结束、而且收盘跌幅至少达到本轮收盘跌幅的周期。本轮还没收复前高，不计入。',
            'similar_rule_en': 'Finished ATH-cycles at least as deep as this cycle’s close drawdown. This cycle has not retaken the prior peak, so it is excluded.'
        }
    else:
        hero = None

    splice = {
        'coinmetrics_end': last_cm,
        'binance_start': binance_dates[0],
        'quote_before': 'USD',
        'quote_after': 'USDT',
        'pair_after': 'BTCUSDT',
        'note_zh': f'{dates[0]} 至 {last_cm} 是 Coin Metrics PriceUSD（美元）。{binance_dates[0]} 起是 Binance BTCUSDT 已完成日线收盘（USDT）。两段直接拼接，没有把 USDT 换算成美元。滚动 24 小时行情不写入这条日线。',
        'note_en': f'{dates[0]} through {last_cm} is Coin Metrics PriceUSD (US dollars). From {binance_dates[0]} the series is the completed Binance BTCUSDT daily close (USDT). The two are joined with no USDT-to-USD conversion. The rolling 24h ticker is not written into this series.'
    }

    summary = {
        'generated_at': utcnow().strftime('%Y-%m-%dT%H:%M:%SZ'),
        'methodology': {
            'price_zh': splice['note_zh'],
            'price_en': splice['note_en'],
            'ath_drawdown_zh': '周期回撤：收盘创历史新高，到下一次收盘再创新高之前的最低收盘，跌幅至少 10%。低点是日线收盘，不是盘中价。',
            'ath_drawdown_en': 'ATH-cycle: from an all-time-high close to the lowest close before the next one, at least −10%. The trough is a daily close, not an intraday print.',
            'local_drawdown_zh': '2020-03-12 与 2024-08-05 是局部高点（回看窗口里的最高收盘），不是历史新高。它们不进恢复平均数。',
            'local_drawdown_en': '2020-03-12 and 2024-08-05 use a local peak (highest close in a lookback window), not an ATH. They are left out of the recovery average.',
            'durations_zh': '高点到低点、低点到 +20%、低点到 +50%、低点到重新站上前高，都是两个日历日期相减。未收复的事件不进恢复样本。',
            'durations_en': 'Peak to trough, trough to +20%, trough to +50%, and trough to retaking the prior peak are calendar-date subtraction. Events that have not retaken the peak are excluded from recovery samples.',
            'intraday_zh': '盘中最低价来自 intraday_lows.json，是窗口内 Bitstamp BTC/USD 日线最低价。窗口含收盘低点之后、重新站上前高之前的下影线。跌幅用同一收盘高点做分母。恢复天数和中位数不用盘中价。没有覆盖到的事件写未确认。',
            'intraday_en': 'Intraday lows come from intraday_lows.json: the lowest Bitstamp BTC/USD daily low in the window, which includes wicks after the closing low and before the close retakes the high. The percent uses that same closing high. Recovery days and medians ignore the wick. Events without coverage say unconfirmed.'
        },
        'data_sources': [
            'Coin Metrics community csv/btc.csv column PriceUSD',
            'Binance BTCUSDT 1d klines via data-api.binance.vision, completed UTC days only',
            'alternative.me Fear & Greed, 2018+'
        ],
        'splice': splice,
        'total_days': len(prices),
        'date_range': {'start': dates[0], 'end': dates[-1]},
        'hero': hero,
        'statistics': stats,
        'drawdowns': drawdowns,
        'buy_hold_strategies': strategies,
        'reference_inputs': extras['reference_inputs']
    }
    indicators = {
        'generated_at': summary['generated_at'],
        'fng_dates': [row['date'] for row in extras['fng_history']],
        'fng_values': [row['value'] for row in extras['fng_history']],
        'onchain': extras['onchain_weekly']
    }

    write_json('summary.json', summary, pretty=True)
    write_json('series.json', {'dates': dates, 'closes': [prices[d] for d in dates]}, pretty=False)
    write_json('indicators.json', indicators, pretty=False)

    with open('events.csv', 'w', newline='') as f:
        fields = ['event_id', 'kind', 'ongoing', 'peak_date', 'peak_price', 'trough_date', 'trough_price', 'drawdown_pct', 'days_to_trough', 'rebound_20_days', 'rebound_50_days', 'recovery_days', 'intraday_status', 'intraday_low_date', 'intraday_low', 'intraday_exchange', 'intraday_pair', 'intraday_quote', 'intraday_drawdown_pct']
        w = csv.DictWriter(f, fieldnames=fields, extrasaction='ignore')
        w.writeheader()
        for dd in sorted(drawdowns, key=lambda x: x['peak_date']):
            w.writerow({**dd, 'ongoing': bool(dd.get('ongoing'))})

    with open('backtest.csv', 'w', newline='') as f:
        fields = ['drawdown_level', 'hold_days', 'cycle_peak', 'signal_date', 'fill_date', 'exit_date', 'buy_price', 'sell_price', 'return_pct', 'matured', 'fee_pct']
        w = csv.DictWriter(f, fieldnames=fields)
        w.writeheader()
        for row in trades:
            w.writerow({**row, 'fee_pct': 0, 'matured': bool(row['matured'])})

    print(f"\n✅ summary.json {os.path.getsize('summary.json')} bytes")
    print(f"✅ series.json {os.path.getsize('series.json')} bytes")
    print(f"✅ indicators.json {os.path.getsize('indicators.json')} bytes")
    print(f"✅ events.csv {os.path.getsize('events.csv')} bytes, backtest.csv {os.path.getsize('backtest.csv')} bytes")
    if hero:
        print(f"   close drawdown {hero['close_drawdown_pct']:.2f}% trough {hero['trough_date']} ${hero['trough_close']:,.0f}")
        print(f"   deeper finished {hero['deeper_finished_count']}/{hero['finished_ath_count']}, similar recovered n={hero['similar_recovered_count']} median {hero['similar_median_recovery_days']}d")

if __name__ == '__main__':
    main()
