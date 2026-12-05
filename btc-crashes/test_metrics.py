#!/usr/bin/env python3
"""Calendar-day checks for the published crash files. Run from btc-crashes/."""

import json
from datetime import datetime, timezone

from build_complete_data import days_between


def load(name):
    with open(name) as f:
        return json.load(f)


def test_sparse_sample_is_not_the_day_count():
    # An older builder counted 90 rows on a ~4-day sample and called that 90 days.
    assert 90 * 4 == 360
    assert days_between('2017-12-19', '2018-12-14') == 360
    assert days_between('2017-12-19', '2018-12-14') != 90


def recompute_forward(dates, prices, trough_date, trough_price, peak_price, ongoing):
    i = dates.index(trough_date)
    r20 = r50 = rec = None
    for date in dates[i + 1:]:
        px = prices[date]
        span = days_between(trough_date, date)
        if r20 is None and px >= trough_price * 1.2:
            r20 = span
        if r50 is None and px >= trough_price * 1.5:
            r50 = span
        if not ongoing and rec is None and px >= peak_price:
            rec = span
        if r50 is not None and (ongoing or rec is not None):
            break
    return r20, r50, rec


def test_published_files():
    summary = load('summary.json')
    series = load('series.json')
    dates = series['dates']
    closes = series['closes']
    assert len(dates) == len(closes) == summary['total_days']
    prices = dict(zip(dates, closes))

    for a, b in zip(dates, dates[1:]):
        assert days_between(a, b) == 1, (a, b)
    today = datetime.now(timezone.utc).strftime('%Y-%m-%d')
    assert dates[-1] < today

    splice = summary['splice']
    assert days_between(splice['coinmetrics_end'], splice['binance_start']) == 1
    assert 'daily_prices' not in summary
    assert 'current_metrics' not in summary

    hero = summary['hero']
    window = [prices[d] for d in dates if hero['peak_date'] <= d <= dates[-1]]
    assert abs(min(window) - hero['trough_close']) < 1e-6
    assert hero['trough_date'] == dates[dates.index(hero['peak_date']):][
        window.index(min(window))
    ] or prices[hero['trough_date']] == min(window)
    assert abs(prices[hero['trough_date']] - hero['trough_close']) < 1e-6
    # The rolling 24h low of 42000 must not be stored as this cycle's close trough.
    assert abs(hero['trough_close'] - 42000) > 1

    named = {
        '2017-12-16': ('2018-12-15', 364),
        '2020-02-14': ('2020-03-12', 27),
        '2024-07-28': ('2024-08-05', 8),
        '2021-11-08': ('2022-11-09', 366),
    }
    seen = set()
    for dd in summary['drawdowns']:
        assert dd['days_to_trough'] == days_between(dd['peak_date'], dd['trough_date'])
        assert abs(prices[dd['peak_date']] - dd['peak_price']) < 1e-4
        assert abs(prices[dd['trough_date']] - dd['trough_price']) < 1e-4
        calc = (dd['trough_price'] - dd['peak_price']) / dd['peak_price'] * 100
        assert abs(calc - dd['drawdown_pct']) < 1e-6
        r20, r50, rec = recompute_forward(
            dates, prices, dd['trough_date'], dd['trough_price'], dd['peak_price'], dd.get('ongoing')
        )
        assert dd.get('rebound_20_days') == r20, (dd['peak_date'], dd.get('rebound_20_days'), r20)
        assert dd.get('rebound_50_days') == r50, (dd['peak_date'], dd.get('rebound_50_days'), r50)
        if not dd.get('ongoing'):
            assert dd.get('recovery_days') == rec, (dd['peak_date'], dd.get('recovery_days'), rec)
        else:
            assert not dd.get('recovery_days')
        if dd['peak_date'] in named:
            trough, span = named[dd['peak_date']]
            assert dd['trough_date'] == trough
            assert dd['days_to_trough'] == span
            seen.add(dd['peak_date'])
        if dd.get('returns_after_trough'):
            base = prices[dd['trough_date']]
            for key, offset in (('m1', 30), ('m3', 90), ('m6', 180), ('m12', 365)):
                block = dd['returns_after_trough'].get(key) or {}
                if block.get('return_pct') is None:
                    continue
                assert days_between(dd['trough_date'], block['date']) >= offset
                expect = (prices[block['date']] - base) / base * 100
                assert abs(expect - block['return_pct']) < 1e-4
    assert seen == set(named)

    book = load('intraday_lows.json')
    assert book['date_check']['same_day_closer_than_neighbors'] is True
    for dd in summary['drawdowns']:
        needs = dd['drawdown_pct'] <= -30 or dd.get('ongoing')
        if needs:
            assert dd['event_id'] in book['events'], dd['event_id']
        assert dd.get('intraday_status') in ('verified', 'unconfirmed')
        if dd['intraday_status'] == 'verified':
            assert dd['intraday_low'] > 0 and dd['intraday_low_date']
            assert dd['intraday_exchange'] and dd['intraday_pair'] and dd['intraday_quote']
            expect = (dd['intraday_low'] - dd['peak_price']) / dd['peak_price'] * 100
            assert abs(expect - dd['intraday_drawdown_pct']) < 1e-6
            assert dd['intraday_low'] <= dd['trough_price'] * 1.02
        else:
            assert dd['intraday_low'] is None
    covid = next(d for d in summary['drawdowns'] if d['event_id'] == '2020-03-covid')
    assert covid['trough_date'] == '2020-03-12'
    assert abs(covid['trough_price'] - 4959.31341437756) < 1e-4
    assert covid['days_to_trough'] == 27
    assert covid['intraday_status'] == 'verified'
    assert covid['intraday_low_date'] == '2020-03-13'
    assert covid['intraday_low'] == 3850
    assert covid['intraday_exchange'] == 'Bitstamp'
    assert covid['intraday_pair'] == 'BTC/USD'
    assert covid['intraday_quote'] == 'USD'
    assert '3,782.13' in covid['intraday_note_zh']
    import csv
    with open('events.csv') as f:
        covid_row = next(row for row in csv.DictReader(f) if row['event_id'] == '2020-03-covid')
    assert covid_row['trough_date'] == '2020-03-12'
    assert abs(float(covid_row['trough_price']) - 4959.31341437756) < 1e-4
    assert covid_row['intraday_low_date'] == '2020-03-13'
    assert float(covid_row['intraday_low']) == 3850
    assert covid_row['intraday_exchange'] == 'Bitstamp'

    cycles = [d for d in summary['drawdowns'] if d['kind'] == 'ath_cycle']
    recovered = [d for d in cycles if d.get('recovery_days')]
    stats = summary['statistics']
    assert stats['recovered_drawdowns'] == 27
    assert stats['median_recovery_days'] == 20
    assert stats['deep_50_count'] == 7
    assert stats['deep_50_median_recovery_days'] == 459
    assert stats['recovered_drawdowns'] == len(recovered)
    assert stats['total_drawdowns'] == len(cycles)
    assert all(not d.get('ongoing') for d in recovered)
    assert hero['similar_recovered_count'] == len([
        d for d in recovered if d['drawdown_pct'] <= hero['close_drawdown_pct'] + 1e-6
    ])

    # Next-close fill: every matured backtest row buys the close after the signal.
    import csv
    with open('backtest.csv') as f:
        rows = list(csv.DictReader(f))
    matured = [r for r in rows if r['matured'] == 'True']
    assert matured
    for row in matured:
        assert days_between(row['signal_date'], row['fill_date']) == 1
        ret = (float(row['sell_price']) - float(row['buy_price'])) / float(row['buy_price']) * 100
        assert abs(ret - float(row['return_pct'])) < 1e-6
        assert row['fee_pct'] == '0'
        assert days_between(row['fill_date'], row['exit_date']) >= int(row['hold_days'])


def test_attach_keeps_the_march_2020_wick():
    from build_complete_data import attach_intraday
    summary = load('summary.json')
    rows = []
    for dd in summary['drawdowns']:
        if dd['event_id'] in ('2020-03-covid', '2025-2026-ongoing'):
            rows.append(dict(dd))
    attach_intraday(rows, {'2020-03-13': {'low': 1}})
    covid = next(d for d in rows if d['event_id'] == '2020-03-covid')
    ongoing = next(d for d in rows if d['event_id'] == '2025-2026-ongoing')
    assert covid['intraday_low'] == 3850 and covid['intraday_low_date'] == '2020-03-13'
    assert covid['trough_date'] == '2020-03-12'
    assert ongoing['intraday_low'] == 41666
    attach_intraday(rows, {'2026-12-06': {'low': 40000}})
    covid = next(d for d in rows if d['event_id'] == '2020-03-covid')
    ongoing = next(d for d in rows if d['event_id'] == '2025-2026-ongoing')
    assert covid['intraday_low'] == 3850
    assert ongoing['intraday_low'] == 40000
    assert ongoing['intraday_exchange'] == 'Binance'
    assert ongoing['intraday_quote'] == 'USDT'
    assert ongoing['trough_price'] == summary['hero']['trough_close']


if __name__ == '__main__':
    test_sparse_sample_is_not_the_day_count()
    test_published_files()
    test_attach_keeps_the_march_2020_wick()
    print('ok')
