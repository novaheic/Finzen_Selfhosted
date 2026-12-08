import importlib.util
from pathlib import Path
import sys
import unittest
from unittest.mock import patch

spec = importlib.util.spec_from_file_location('price_backfill', Path(__file__).with_name('price-backfill.py'))
backfill = importlib.util.module_from_spec(spec)
sys.modules[spec.name] = backfill
spec.loader.exec_module(backfill)


class PriceBackfillTest(unittest.TestCase):
    def test_yahoo_metals_use_the_futures_symbol_and_keep_its_source(self):
        data = {'chart': {'result': [{'meta': {'currency': 'USD'}, 'timestamp': [60, 120, 180],
                                     'indicators': {'quote': [{'close': [101, None, 102]}]}}]}}
        with patch.object(backfill, 'read_json', return_value=data) as request:
            bars = backfill.yahoo_bars(backfill.Asset('commodity', 'XAU'), 60, 180, '1m')
        self.assertIn('GC%3DF', request.call_args.args[0])
        self.assertEqual(bars, [backfill.Bar(60, 101, 'USD', 'yahoo-futures-backfill')])

    def test_forex_uses_the_yahoo_pair_and_checks_quote_currency(self):
        data = {'chart': {'result': [{'meta': {'currency': 'EUR'}, 'timestamp': [60],
                                     'indicators': {'quote': [{'close': [0.85]}]}}]}}
        with patch.object(backfill, 'read_json', return_value=data) as request:
            bars = backfill.yahoo_bars(backfill.Asset('forex', 'USDEUR'), 60, 120, '1m')
            self.assertIn('USDEUR%3DX?', request.call_args.args[0])
            with self.assertRaisesRegex(ValueError, 'quote currency'):
                backfill.yahoo_bars(backfill.Asset('forex', 'EURUSD'), 60, 120, '1m')
        self.assertEqual(bars, [backfill.Bar(60, 0.85, 'EUR', 'yahoo-fx-backfill')])

    def test_duplicates_do_not_inflate_rollup_sample_count(self):
        bars = [backfill.Bar(60, 100, 'USD', 'test'), backfill.Bar(61, 110, 'USD', 'test'),
                backfill.Bar(120, 130, 'USD', 'test')]
        results = backfill.aggregate(bars, 60, 600, 0, 600, None)
        self.assertEqual(results, {0: (120, 2, 'USD', 'test')})

    def test_rollups_respect_range_and_retention(self):
        bars = [backfill.Bar(60, 10, 'USD', 'test'), backfill.Bar(660, 20, 'USD', 'test'),
                backfill.Bar(1260, 30, 'USD', 'test')]
        self.assertEqual(backfill.aggregate(bars, 60, 600, 60, 1390, 600), {600: (20, 1, 'USD', 'test')})

    def test_does_not_mix_sources_or_currencies_in_one_recovered_bucket(self):
        for currency, source in [('EUR', 'test'), ('USD', 'alternative')]:
            with self.subTest(currency=currency, source=source):
                bars = [backfill.Bar(60, 10, 'USD', 'test'), backfill.Bar(120, 20, currency, source)]
                self.assertEqual(backfill.aggregate(bars, 60, 600, 0, 600, None), {})

    def test_daily_closes_do_not_create_intraday_values(self):
        daily = backfill.Bar(backfill.DAY + 60, 90, 'USD', 'yahoo-backfill-daily-close')
        with patch.object(backfill, 'yahoo_bars', side_effect=[[], [daily]]):
            rows, errors = backfill.candidates(backfill.Asset('stock', 'SPY'), backfill.DAY, 2 * backfill.DAY,
                                               2 * backfill.DAY + 3600)
        self.assertEqual(errors, 0)
        self.assertEqual(rows['daily'], {backfill.DAY: (90, 1, 'USD', 'yahoo-backfill-daily-close')})
        self.assertTrue(all(not rows[name] for name in ('minute', '10min', 'hourly')))

    def test_daily_only_uses_one_crypto_observation_per_day(self):
        start = backfill.DAY
        bars = [backfill.Bar(start + 60, 10, 'USD', 'defillama-backfill-1d'),
                backfill.Bar(start + 120, 11, 'USD', 'defillama-backfill-1d'),
                backfill.Bar(3 * backfill.DAY + 60, 30, 'USD', 'defillama-backfill-1d')]
        asset = backfill.Asset('crypto', 'bitcoin')
        with patch.object(backfill, 'crypto_bars', return_value=(bars, 0)) as fetch:
            rows, errors = backfill.daily_candidates(asset, start, 4 * backfill.DAY)
        fetch.assert_called_once_with(asset, start, 4 * backfill.DAY, backfill.DAY)
        self.assertEqual(errors, 0)
        self.assertEqual(rows['daily'], {start: (11, 1, 'USD', 'defillama-backfill-1d'),
                                         3 * backfill.DAY: (30, 1, 'USD', 'defillama-backfill-1d')})
        self.assertTrue(all(not rows[name] for name in ('minute', '10min', 'hourly')))

    def test_daily_only_uses_provider_closes_for_metals(self):
        asset = backfill.Asset('commodity', 'XAU')
        start = backfill.DAY
        bars = [backfill.Bar(start + 60, 100, 'USD', 'yahoo-futures-backfill-daily-close')]
        with patch.object(backfill, 'yahoo_bars', return_value=bars) as fetch:
            rows, errors = backfill.daily_candidates(asset, start, 2 * backfill.DAY)
        fetch.assert_called_once_with(asset, start, 2 * backfill.DAY, '1d')
        self.assertEqual(errors, 0)
        self.assertEqual(rows['daily'], {start: (100, 1, 'USD', 'yahoo-futures-backfill-daily-close')})

    def test_preview_uses_a_read_and_apply_preserves_existing_rows(self):
        asset = backfill.Asset('stock', 'SPY')
        rows = {name: {} for name in backfill.TIMEFRAMES}
        rows['minute'][60] = (100, 1, 'USD', 'yahoo-backfill')
        with patch.object(backfill, 'psql', return_value='1\n0\n0\n0\n') as psql:
            self.assertEqual(backfill.write_history(asset, rows, False)['minute'], 1)
            self.assertNotIn('INSERT INTO public.', psql.call_args.args[0])
            self.assertTrue(psql.call_args.args[0].endswith('ROLLBACK;\n'))
            backfill.write_history(asset, rows, True)
            self.assertIn('ON CONFLICT (asset_type, symbol, bucket) DO NOTHING', psql.call_args.args[0])
            self.assertTrue(psql.call_args.args[0].endswith('COMMIT;\n'))


if __name__ == '__main__':
    unittest.main()
