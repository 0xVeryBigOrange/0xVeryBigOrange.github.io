#!/usr/bin/env python3
"""A failed fetch or a failed check must leave the last published files alone."""

import hashlib
import importlib.util
import os
import shutil
import sys
import tempfile
from datetime import datetime, timedelta, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parent
FILES = [
    'summary.json',
    'series.json',
    'indicators.json',
    'events.csv',
    'backtest.csv',
]
INPUTS = FILES + ['coinmetrics_btc.csv', 'crash_narratives.json', 'intraday_lows.json', 'build_complete_data.py']


def snapshot(directory):
    out = {}
    for name in FILES:
        path = directory / name
        out[name] = hashlib.sha256(path.read_bytes()).hexdigest() if path.exists() else None
    return out


def load_builder(directory):
    path = directory / 'build_complete_data.py'
    spec = importlib.util.spec_from_file_location('btc_build_' + directory.name, path)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def run_case(name, patch):
    tmp = Path(tempfile.mkdtemp(prefix='btc-guard-'))
    for item in INPUTS:
        source = ROOT / item
        if source.exists():
            shutil.copy(source, tmp / item)
    before = snapshot(tmp)
    module = load_builder(tmp)
    patch(module)
    previous = os.getcwd()
    os.chdir(tmp)
    try:
        try:
            module.main()
        except SystemExit as exc:
            if exc.code in (0, None):
                raise SystemExit(name + ' exited 0 and may have replaced the files')
        except Exception:
            pass
        else:
            raise SystemExit(name + ' finished without an error')
        after = snapshot(tmp)
        if after != before:
            raise SystemExit(name + ' changed a published file')
        print('ok', name)
    finally:
        os.chdir(previous)
        shutil.rmtree(tmp, ignore_errors=True)


def patch_fetch_raises(module):
    def boom(start):
        raise OSError('simulated Binance outage')
    module.fetch_binance_klines = boom


def patch_fetch_empty(module):
    module.fetch_binance_klines = lambda start: {}
    module.fetch_fear_greed_index = lambda: {'2018-02-01': {'value': 10, 'classification': 'Fear'}}


def patch_validation_fails(module):
    def candles(start):
        yesterday = datetime.now(timezone.utc).date() - timedelta(days=1)
        day = start.date()
        out = {}
        price = 100000.0
        while day <= yesterday:
            out[day.isoformat()] = {'close': price, 'low': price - 1}
            day += timedelta(days=1)
            price -= 5
        return out
    module.fetch_binance_klines = candles
    module.fetch_fear_greed_index = lambda: {}


if __name__ == '__main__':
    run_case('fetch raises', patch_fetch_raises)
    run_case('fetch returns nothing', patch_fetch_empty)
    run_case('validation refuses an empty fear index', patch_validation_fails)
    print('ok')
