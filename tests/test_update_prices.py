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



class FillLagging(unittest.TestCase):
    """2026-12-17: 야후가 SGOV만 하루 늦게 줘서 QQQ·TQQQ 새 종가까지 버려졌던 일"""
    G = U.GROUPS["main"]

    def prices(self, sgov_last):
        days = ["2026-12-15", "2026-12-16", "2026-12-17"]
        sgov = [[d, 100.0 + i] for i, d in enumerate(days) if d <= sgov_last]
        return {"QQQ": [[d, 500.0] for d in days], "TQQQ": [[d, 50.0] for d in days], "SGOV": sgov}

    def test_sgov_one_day_late_is_filled(self):
        out, filled = U.fill_lagging(self.G, self.prices("2026-12-16"))
        self.assertEqual(out["SGOV"][-1], ["2026-12-17", 101.0])
        self.assertEqual(filled, ["SGOV 2026-12-17~2026-12-17"])
        self.assertEqual(U.valid({**self.G, "min_rows": {}}, out), (True, ""))

    def test_same_day_untouched(self):
        p = self.prices("2026-12-17")
        self.assertEqual(U.fill_lagging(self.G, p), (p, []))

    def test_too_late_not_filled(self):
        p = self.prices("2026-12-15")
        p["SGOV"] = p["SGOV"][:0] + [["2026-12-12", 99.0]]   # 3거래일 늦음 → 채우지 않고 불일치로 거른다
        out, filled = U.fill_lagging(self.G, p)
        self.assertEqual(filled, [])
        self.assertFalse(U.valid({**self.G, "min_rows": {}}, out)[0])

    def test_qqq_tqqq_mismatch_still_rejected(self):
        p = self.prices("2026-12-17")
        p["TQQQ"] = p["TQQQ"][:-1]
        out, _ = U.fill_lagging(self.G, p)
        self.assertFalse(U.valid({**self.G, "min_rows": {}}, out)[0])


if __name__ == "__main__":
    unittest.main()
