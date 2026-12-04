"""가격 갱신 멈춤 판정 테스트 (python3 -m unittest discover -s tests)"""
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "scripts"))
import update_prices as U  # noqa: E402


class MissingWeekdays(unittest.TestCase):
    def test_normal_days(self):
        self.assertEqual(U.missing_weekdays("2026-12-02", "2026-12-03"), 0)   # 수 종가, 목 아침
        self.assertEqual(U.missing_weekdays("2026-12-04", "2026-12-08"), 1)   # 금 종가, 화요일(월 하루 빠짐)
        self.assertEqual(U.missing_weekdays("2026-12-04", "2026-12-07"), 0)   # 금 종가, 월요일 아침

    def test_stale(self):
        data = {"QQQ": [["2026-12-02", 1.0]], "sox": {"prices": [["2026-11-27", 1.0]]}}
        self.assertEqual(U.stale_groups(data, "2026-12-03"), {"sox": "2026-11-27"})   # 11/30~12/2 평일 3일 빠짐
        self.assertEqual(U.stale_groups({}, "2026-12-03"), {"main": None, "sox": None})


class Btc(unittest.TestCase):
    def test_parse_upbit_drops_today(self):
        raw = [  # 업비트는 최신순, 오늘 봉은 진행 중
            {"candle_date_time_utc": "2026-12-05T00:00:00", "trade_price": 75000000.0},
            {"candle_date_time_utc": "2026-12-04T00:00:00", "trade_price": 74000000.0},
            {"candle_date_time_utc": "2026-12-03T00:00:00", "trade_price": 80000000.0},
        ]
        done, price = U.parse_upbit(raw, "2026-12-05")
        self.assertEqual(done, [["2026-12-03", 80000000.0], ["2026-12-04", 74000000.0]])
        self.assertEqual(price, 75000000.0)   # 지금 가격은 진행 중인 봉

    def test_missing_days_counts_weekends(self):
        self.assertEqual(U.missing_days("2026-12-04", "2026-12-05"), 0)   # 어제 봉까지 있음 = 정상
        self.assertEqual(U.missing_days("2026-12-03", "2026-12-05"), 1)
        self.assertEqual(U.missing_days("2026-12-05", "2026-12-05"), 0)

    def test_btc_stale_only_when_saved(self):
        base = {"QQQ": [["2026-12-04", 1.0]], "sox": {"prices": [["2026-12-04", 1.0]]}}
        self.assertEqual(U.stale_groups(base, "2026-12-05"), {})
        ok = {**base, "btc": {"candles": [["2026-12-04", 1.0]]}}
        self.assertEqual(U.stale_groups(ok, "2026-12-05"), {})
        old = {**base, "btc": {"candles": [["2026-12-02", 1.0]]}}
        self.assertEqual(U.stale_groups(old, "2026-12-05"), {"btc": "2026-12-02"})   # 12/3·12/4 이틀 빠짐


if __name__ == "__main__":
    unittest.main()
