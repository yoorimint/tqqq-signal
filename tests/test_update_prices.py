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


if __name__ == "__main__":
    unittest.main()
