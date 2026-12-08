#!/usr/bin/env python3
"""Collect prices through the private Pi Price Hub and update local rollups."""

import json
import subprocess
from urllib.request import build_opener, ProxyHandler, Request

from setup import ENV_FILE, read_settings

SQL = '''BEGIN;
SET LOCAL TIME ZONE 'UTC';
SELECT pg_catalog.pg_advisory_xact_lock(80430122);
'''
ROLLUPS = (
    ('minute', '10min', '10 minutes', '62 minutes'),
    ('10min', 'hourly', '1 hour', '3 days'),
    ('hourly', 'daily', '1 day', '3 days'),
)


def collect(secret):
    http = build_opener(ProxyHandler({}))
    request = Request('http://127.0.0.1:3000/functions/v1/price-hub',
                      headers={'x-cron-secret': secret})
    with http.open(request, timeout=42) as result:
        data = json.load(result)
    if not isinstance(data, dict):
        raise ValueError('Unexpected response from Price Hub')
    for warning in data.get('warnings', []):
        print(f'Price Hub warning: {warning}', flush=True)
    print('Price Hub request completed.', flush=True)


def roll_up():
    sql = SQL
    for source, target, step, lookback in ROLLUPS:
        sql += f'''
INSERT INTO public.price_history_{target} (asset_type, symbol, bucket, avg, samples, currency, source)
SELECT asset_type, symbol, date_bin(interval '{step}', bucket, timestamptz '2000-01-01'),
       sum(avg * samples) / nullif(sum(samples), 0), sum(samples), min(currency),
       CASE WHEN count(DISTINCT source) <= 1 THEN min(source) ELSE 'mixed' END
FROM public.price_history_{source}
WHERE bucket >= date_bin(interval '{step}', now() - interval '{lookback}', timestamptz '2000-01-01')
  AND bucket < date_bin(interval '{step}', now(), timestamptz '2000-01-01')
GROUP BY 1, 2, 3
HAVING sum(samples) > 0 AND count(DISTINCT currency) = 1
    AND (asset_type <> 'commodity' OR count(DISTINCT source) <= 1)
ON CONFLICT (asset_type, symbol, bucket) DO NOTHING;
'''
    sql += '''
DELETE FROM public.price_history_minute WHERE bucket < now() - interval '62 minutes';
DELETE FROM public.price_history_10min WHERE bucket < now() - interval '3 days';
DELETE FROM public.price_history_hourly WHERE bucket < now() - interval '100 days';
COMMIT;
'''
    subprocess.run(['docker', 'compose', 'exec', '-T', 'db', 'sh', '-c',
                    'PGPASSWORD="$POSTGRES_PASSWORD" exec psql -X -h 127.0.0.1 -U postgres -d postgres -v ON_ERROR_STOP=1 -q'],
                   input=sql, text=True, cwd=ENV_FILE.parent, check=True)


def main():
    if not ENV_FILE.exists():
        raise SystemExit('Run python3 setup.py to generate the local Price Hub secret.')
    secret = read_settings(ENV_FILE.read_text(encoding='utf-8')).get('PRICE_HUB_CRON_SECRET')
    if not secret:
        raise SystemExit('Run python3 setup.py to generate the local Price Hub secret.')
    failed = False
    try:
        collect(secret)
    except (OSError, ValueError) as error:
        print(f'Price Hub request failed: {error}', flush=True)
        failed = True
    roll_up()
    return int(failed)


if __name__ == '__main__':
    raise SystemExit(main())
