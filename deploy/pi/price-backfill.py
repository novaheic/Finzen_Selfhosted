#!/usr/bin/env python3
"""Recover missing history rows for assets tracked by the local Finzen database."""

import argparse
import csv
from dataclasses import dataclass
from datetime import datetime, timezone
from io import StringIO
import json
from math import isfinite
from pathlib import Path
import re
import subprocess
import time
from urllib.error import HTTPError, URLError
from urllib.parse import quote, urlencode
from urllib.request import Request, urlopen

HERE = Path(__file__).resolve().parent
MINUTE, HOUR, DAY = 60, 3600, 86400
TIMEFRAMES = {
    'minute': (MINUTE, 62 * MINUTE),
    '10min': (10 * MINUTE, 3 * DAY),
    'hourly': (HOUR, 100 * DAY),
    'daily': (DAY, None),
}
# Match the existing live Price Hub fallback. HG is quoted per pound.
METAL_FUTURES = {'XAU': 'GC=F', 'XAG': 'SI=F', 'XPT': 'PL=F', 'XPD': 'PA=F', 'HG': 'HG=F'}
SYMBOL = re.compile(r'[A-Za-z0-9._^=+\-]{1,80}\Z')
PRICE_CURRENCY = re.compile(r'[A-Za-z]{3}\Z')


@dataclass(frozen=True)
class Asset:
    kind: str
    symbol: str


@dataclass(frozen=True)
class Bar:
    timestamp: int
    price: float
    currency: str
    source: str


def as_utc(seconds):
    return datetime.fromtimestamp(seconds, timezone.utc).isoformat()


def floor_to(seconds, interval):
    return seconds // interval * interval


def read_json(url):
    request = Request(url, headers={'User-Agent': 'Mozilla/5.0', 'Accept': 'application/json'})
    for attempt in range(3):
        try:
            with urlopen(request, timeout=12) as result:
                return json.load(result)
        except HTTPError as error:
            if error.code not in (429, 500, 502, 503, 504) or attempt == 2:
                raise
            retry_after = error.headers.get('Retry-After', '')
            if retry_after.isdigit() and int(retry_after) > 15:
                raise  # Leave a long provider cooldown to the next scheduled run.
            time.sleep(int(retry_after) if retry_after.isdigit() else 2 ** attempt)
        except (URLError, TimeoutError):
            if attempt == 2:
                raise
            time.sleep(2 ** attempt)


def make_bar(timestamp, price, currency, source, start, end):
    if (type(timestamp) is int and start <= timestamp < end
            and type(price) in (float, int) and isfinite(price) and price > 0
            and isinstance(currency, str) and PRICE_CURRENCY.fullmatch(currency)):
        return Bar(timestamp, price, currency, source)
    return None


def yahoo_bars(asset, start, end, interval):
    provider_symbol = METAL_FUTURES[asset.symbol] if asset.kind == 'commodity' else asset.symbol
    source = 'yahoo-futures-backfill' if asset.kind == 'commodity' else 'yahoo-backfill'
    if asset.kind == 'forex':
        provider_symbol = f'{asset.symbol}=X'
        source = 'yahoo-fx-backfill'
    if interval == '1d':
        source += '-daily-close'
    query = urlencode({'period1': start, 'period2': end, 'interval': interval, 'includePrePost': 'false'})
    data = read_json(f'https://query1.finance.yahoo.com/v8/finance/chart/{quote(provider_symbol, safe="")}?{query}')
    chart = data['chart']
    if chart.get('error') or not chart.get('result'):
        raise ValueError('Yahoo did not return a chart series')
    series = chart['result'][0]
    currency = series.get('meta', {}).get('currency')
    if asset.kind == 'commodity' and currency != 'USD':
        raise ValueError('Yahoo metals fallback did not return a USD quote')
    if asset.kind == 'forex' and currency != asset.symbol[3:]:
        raise ValueError('Yahoo FX series did not return the requested quote currency')
    quotes = series.get('indicators', {}).get('quote') or [{}]
    return valid_bars(zip(series.get('timestamp') or [], quotes[0].get('close') or []), currency, source, start, end)


def valid_bars(prices, currency, source, start, end):
    bars = [make_bar(ts, value, currency, source, start, end) for ts, value in prices]
    return [bar for bar in bars if bar is not None]


def crypto_bars(asset, start, end, interval):
    bars = []
    failures = 0
    label = {MINUTE: '1m', 10 * MINUTE: '10m', DAY: '1d'}[interval]
    key = f'coingecko:{asset.symbol}'
    for chunk_start in range(start, end, interval * 90):
        chunk_end = min(chunk_start + interval * 90, end)
        span = (chunk_end - chunk_start + interval - 1) // interval
        query = urlencode({'start': chunk_start, 'span': span, 'period': label, 'searchWidth': label})
        try:
            data = read_json(f'https://coins.llama.fi/chart/{quote(key, safe=":")}?{query}')
            prices = data.get('coins', {}).get(key, {}).get('prices') or []
            bars.extend(valid_bars(((p.get('timestamp'), p.get('price')) for p in prices),
                                   'USD', f'defillama-backfill-{label}', start, end))
        except (OSError, ValueError, KeyError) as error:
            failures += 1
            print(f'  DefiLlama {label} request at {as_utc(chunk_start)}: {error}', flush=True)
            if isinstance(error, HTTPError) and error.code == 429:
                break
    return bars, failures


def aggregate(bars, sample_interval, bucket_interval, start, end, oldest):
    # Use one actual observation per source interval. Providers can repeat a timestamp.
    samples = {}
    for bar in sorted(bars, key=lambda value: value.timestamp):
        samples[floor_to(bar.timestamp, sample_interval)] = bar
    buckets = {}
    for timestamp, bar in samples.items():
        bucket = floor_to(timestamp, bucket_interval)
        if start <= bucket and bucket + bucket_interval <= end and (oldest is None or bucket >= oldest):
            buckets.setdefault(bucket, []).append(bar)
    rows = {}
    for bucket, points in buckets.items():
        latest = points[-1]
        if any(point.currency != latest.currency or point.source != latest.source for point in points):
            continue
        rows[bucket] = (sum(point.price for point in points) / len(points), len(points), latest.currency, latest.source)
    return rows


def candidates(asset, start, end, now):
    failures = 0
    hot_window = max(start, floor_to(now, MINUTE) - 62 * MINUTE)
    if asset.kind == 'crypto':
        raw_start = min(hot_window, end)
        raw, failures = crypto_bars(asset, raw_start, end, MINUTE)
        coarse, coarse_errors = crypto_bars(asset, start, end, 10 * MINUTE)
        failures += coarse_errors
        if end - start >= 10 * MINUTE and not coarse:
            failures += 1
        observed_minutes = len({floor_to(b.timestamp, MINUTE) for b in raw})
        expected_minutes = (end - raw_start) // MINUTE
        minutes = (f'{observed_minutes}/{expected_minutes} recent minute buckets'
                   if expected_minutes else 'window outside minute retention')
        observed_coarse = len({floor_to(b.timestamp, 10 * MINUTE) for b in coarse})
        print(f'  Provider coverage: {minutes}; {observed_coarse} distinct 10-minute observations.', flush=True)
        daily = []
        coarse_interval = 10 * MINUTE
    else:
        try:
            raw = yahoo_bars(asset, start, end, '1m')
        except (OSError, ValueError, KeyError) as error:
            failures += 1
            raw = []
            print(f'  Yahoo one-minute history unavailable: {error}', flush=True)
        coarse, coarse_interval = raw, MINUTE
        first_full_day = ((start + DAY - 1) // DAY) * DAY
        last_full_day = floor_to(end, DAY)
        daily = []
        if first_full_day < last_full_day:
            try:
                daily = yahoo_bars(asset, first_full_day, last_full_day, '1d')
            except (OSError, ValueError, KeyError) as error:
                failures += 1
                print(f'  Yahoo daily closes unavailable: {error}', flush=True)
        print(f'  Provider returned {len(raw)} minute bars and {len(daily)} daily closes. '
              'Missing bars can include market closures.', flush=True)

    rows = {}
    for name, (step, retention) in TIMEFRAMES.items():
        bars, interval = (raw, MINUTE) if name == 'minute' else (coarse, coarse_interval)
        oldest = now - retention if retention is not None else None
        rows[name] = aggregate(bars, interval, step, start, end, oldest)
    # For Yahoo, a daily bar is a close. Keep it at daily resolution and tag it.
    if daily:
        for bucket, fields in aggregate(daily, DAY, DAY, start, end, None).items():
            rows['daily'].setdefault(bucket, fields)
    return rows, failures


def daily_candidates(asset, start, end):
    if asset.kind == 'crypto':
        bars, failures = crypto_bars(asset, start, end, DAY)
        failures += not bars
    else:
        failures = 0
        try:
            bars = yahoo_bars(asset, start, end, '1d')
        except (OSError, ValueError, KeyError) as error:
            print(f'  Yahoo daily closes unavailable: {error}', flush=True)
            bars, failures = [], 1
    rows = {name: {} for name in TIMEFRAMES}
    rows['daily'] = aggregate(bars, DAY, DAY, start, end, None)
    observed = len(rows['daily'])
    days = (end - start) // DAY
    context = 'Market closures can leave days without quotes.' if asset.kind != 'crypto' else 'Empty days remain gaps.'
    print(f'  Provider returned observations for {observed}/{days} calendar days. {context}', flush=True)
    return rows, failures


def psql(sql):
    command = ['docker', 'compose', 'exec', '-T', 'db', 'sh', '-c',
               'PGPASSWORD="$POSTGRES_PASSWORD" exec psql -X -h 127.0.0.1 -U postgres -d postgres -v ON_ERROR_STOP=1 -Atq']
    return subprocess.run(command, input=sql, text=True, cwd=HERE, stdout=subprocess.PIPE, check=True).stdout


def tracked_assets():
    result = psql('''
        SELECT coalesce(json_agg(row_to_json(assets)), '[]'::json) FROM (
            SELECT DISTINCT CASE t.category::text WHEN 'commodities' THEN 'commodity'
                   WHEN 'stocks' THEN 'stock' ELSE 'crypto' END AS kind,
                   CASE WHEN t.category = 'commodities' THEN a.currency_code ELSE a.asset_symbol END AS symbol
            FROM public.accounts a JOIN public.account_types t ON t.id = a.account_type_id
            WHERE a.is_active AND t.category IN ('stocks', 'crypto', 'commodities')
            UNION
            SELECT 'forex', pair FROM (
                SELECT upper(primary_currency) AS code FROM public.users
                UNION
                SELECT upper(a.currency_code) FROM public.accounts a
                JOIN public.account_types t ON t.id = a.account_type_id
                WHERE a.is_active AND t.category IN ('stocks', 'forex')
                UNION
                SELECT upper(p.value->>'currency') FROM public.accounts a
                JOIN public.account_types t ON t.id = a.account_type_id
                JOIN public.price_cache p ON p.key = 'stock:' || a.asset_symbol
                WHERE a.is_active AND t.category = 'stocks'
            ) AS currencies CROSS JOIN LATERAL (VALUES ('USD' || code), (code || 'USD')) AS pairs(pair)
            WHERE code <> 'USD' AND code ~ '^[A-Z]{3}$'
        ) AS assets;
    ''')
    return [Asset(row['kind'], row['symbol']) for row in json.loads(result) if row['symbol']]


def write_history(asset, rows, apply):
    if not any(rows.values()):
        return {name: 0 for name in TIMEFRAMES}
    csv_data = StringIO()
    writer = csv.writer(csv_data, lineterminator='\n')
    for name, values in rows.items():
        for bucket, fields in sorted(values.items()):
            writer.writerow((name, asset.kind, asset.symbol, as_utc(bucket), *fields))
    sql = '''BEGIN;
CREATE TEMP TABLE price_recovery (
    resolution text, asset_type text, symbol text, bucket timestamptz,
    avg numeric, samples integer, currency text, source text
) ON COMMIT DROP;
COPY price_recovery FROM STDIN WITH (FORMAT csv);
''' + csv_data.getvalue() + '\\.\n'
    # Existing rows may contain live samples, a different price source, or a
    # partial rollup whose overlap cannot be determined. Preserve all of them.
    for name in TIMEFRAMES:
        table = f'public.price_history_{name}'
        if apply:
            sql += f'''WITH inserted AS (
    INSERT INTO {table} (asset_type, symbol, bucket, avg, samples, currency, source)
    SELECT asset_type, symbol, bucket, avg, samples, currency, source
    FROM price_recovery WHERE resolution = '{name}'
    ON CONFLICT (asset_type, symbol, bucket) DO NOTHING RETURNING 1
) SELECT count(*) FROM inserted;\n'''
        else:
            sql += f'''SELECT count(*) FROM price_recovery p WHERE resolution = '{name}'
AND NOT EXISTS (SELECT 1 FROM {table} t WHERE (t.asset_type, t.symbol, t.bucket) = (p.asset_type, p.symbol, p.bucket));\n'''
    result = psql(sql + ('COMMIT;\n' if apply else 'ROLLBACK;\n'))
    return dict(zip(TIMEFRAMES, map(int, result.splitlines()), strict=True))


def parse_time(value):
    try:
        date = datetime.fromisoformat(value)
        if date.tzinfo is None or date.second or date.microsecond:
            raise ValueError
        return int(date.timestamp())
    except ValueError:
        raise argparse.ArgumentTypeError('use a timezone-aware timestamp aligned to a minute, such as 2026-12-07T14:00:00Z')


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    duration = parser.add_mutually_exclusive_group()
    duration.add_argument('--hours', type=int, help='intraday lookback when --start is omitted, default 72')
    duration.add_argument('--days', type=int, help='daily-only lookback when --start is omitted, default 90')
    parser.add_argument('--daily-only', action='store_true', help='recover daily prices only, up to 366 days')
    parser.add_argument('--start', type=parse_time, help='inclusive start of a specific range')
    parser.add_argument('--end', type=parse_time, help='exclusive end, default five minutes ago')
    parser.add_argument('--asset', metavar='TYPE:SYMBOL', action='append', help='override detection of active accounts; repeatable')
    parser.add_argument('--apply', action='store_true', help='persist new rows; by default only report what would be inserted')
    args = parser.parse_args()

    now = int(time.time())
    if args.daily_only:
        if args.hours is not None:
            parser.error('use --days with --daily-only')
        latest = floor_to(now, DAY)
        end = args.end if args.end is not None else latest
        days = args.days if args.days is not None else 90
        start = args.start if args.start is not None else end - days * DAY
        if start % DAY or end % DAY or not (0 < end - start <= 366 * DAY) or end > latest:
            parser.error('choose up to 366 completed days using UTC midnight as both boundaries')
    else:
        if args.days is not None:
            parser.error('--days requires --daily-only')
        latest = floor_to(now - 5 * MINUTE, MINUTE)
        end = args.end if args.end is not None else latest
        hours = args.hours if args.hours is not None else 72
        start = args.start if args.start is not None else end - hours * HOUR
        if not (0 < end - start <= 7 * DAY) or end > latest:
            parser.error('choose a window up to seven days long ending at least five minutes ago')
    if args.asset:
        try:
            assets = list(dict.fromkeys(Asset(*asset.split(':', 1)) for asset in args.asset))
        except TypeError:
            parser.error('--asset must be stock:SYMBOL, crypto:COINGECKO_ID, commodity:METAL_CODE, or forex:PAIR')
        if any(a.kind not in ('stock', 'crypto', 'commodity', 'forex') or not SYMBOL.fullmatch(a.symbol) for a in assets):
            parser.error('invalid --asset type or symbol')
    else:
        assets = sorted(set(tracked_assets()), key=lambda asset: (asset.kind, asset.symbol))

    print(f'{"Apply" if args.apply else "Preview"} {as_utc(start)} to {as_utc(end)} (end exclusive).', flush=True)
    if not assets:
        print('No tracked stock, ETF, crypto, or metal accounts. Use --asset to test with a public symbol.')
    failed = False
    for asset in assets:
        print(f'{asset.kind}:{asset.symbol}', flush=True)
        if (not SYMBOL.fullmatch(asset.symbol)
                or (asset.kind == 'commodity' and asset.symbol not in METAL_FUTURES)
                or (asset.kind == 'forex' and not re.fullmatch(r'[A-Z]{6}', asset.symbol))):
            print('  Unsupported symbol. No history written.', flush=True)
            failed = True
            continue
        rows, failures = (daily_candidates(asset, start, end) if args.daily_only
                          else candidates(asset, start, end, now))
        counts = write_history(asset, rows, args.apply)
        for name, added in counts.items():
            print(f'  {name}: {len(rows[name])} candidates, {added} {"inserted" if args.apply else "new"}', flush=True)
        failed |= bool(failures)
    return int(failed)


if __name__ == '__main__':
    raise SystemExit(main())
