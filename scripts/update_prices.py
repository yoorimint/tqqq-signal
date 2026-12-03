"""QQQ·TQQQ·SGOV 수정 종가를 받아 data/prices.json을 만든다. GitHub Actions가 매일 실행한다.

1순위: 야후 파이낸스(yfinance)
2순위: 공개 GitHub 가격 파일(야후가 막히거나 실패할 때)
두 곳 모두 실패하면 기존 파일을 그대로 두고 오류로 끝낸다(잘못된 신호를 만들지 않기 위해).
"""
import csv
import io
import json
import sys
import urllib.request
from datetime import datetime, timezone
from pathlib import Path

OUT = Path(__file__).resolve().parent.parent / "data" / "prices.json"
QQQ_START = "1999-03-10"
RECENT_START = "2024-01-01"
FALLBACK_URL = "https://raw.githubusercontent.com/culolom/culolom-backtest/HEAD/data/{}.csv"
MIN_QQQ_ROWS = 6000   # 1999년부터면 약 7,000거래일. 이보다 적으면 잘린 데이터로 본다.


def from_yahoo():
    import yfinance as yf
    out = {}
    for ticker, start in (("QQQ", QQQ_START), ("TQQQ", RECENT_START), ("SGOV", RECENT_START)):
        df = yf.download(ticker, start=start, auto_adjust=True, progress=False, threads=False)
        close = df["Close"].squeeze().dropna()
        out[ticker] = [[d.strftime("%Y-%m-%d"), round(float(v), 4)] for d, v in close.items()]
    return out, "Yahoo Finance (수정 종가)"


def from_github():
    out = {}
    for ticker, start in (("QQQ", QQQ_START), ("TQQQ", RECENT_START), ("SGOV", RECENT_START)):
        with urllib.request.urlopen(FALLBACK_URL.format(ticker), timeout=60) as resp:
            rows = csv.DictReader(io.StringIO(resp.read().decode("utf-8")))
            data = sorted([r["Date"], round(float(r["Close"]), 4)] for r in rows if r.get("Close") and r["Date"] >= start)
        out[ticker] = data
    return out, "github.com/culolom/culolom-backtest (수정 종가)"


def valid(prices):
    if len(prices.get("QQQ", [])) < MIN_QQQ_ROWS:
        return False, f"QQQ 행 수 부족: {len(prices.get('QQQ', []))}"
    last = {t: prices[t][-1][0] for t in ("QQQ", "TQQQ", "SGOV") if prices.get(t)}
    if len(last) != 3 or len(set(last.values())) != 1:
        return False, f"종목별 마지막 날짜 불일치: {last}"
    return True, ""


def main():
    errors = []
    for fetch in (from_yahoo, from_github):
        try:
            prices, source = fetch()
            ok, why = valid(prices)
            if ok:
                break
            errors.append(f"{fetch.__name__}: {why}")
        except Exception as exc:  # 네트워크·형식 오류는 다음 출처로 넘어간다
            errors.append(f"{fetch.__name__}: {exc}")
    else:
        sys.exit("가격을 받지 못했다 → 기존 파일 유지\n" + "\n".join(errors))

    if OUT.exists():
        old = json.loads(OUT.read_text(encoding="utf-8"))
        if old.get("QQQ") and old["QQQ"][-1][0] > prices["QQQ"][-1][0]:
            sys.exit(f"받은 데이터({prices['QQQ'][-1][0]})가 기존({old['QQQ'][-1][0]})보다 오래됐다 → 기존 파일 유지")

    prices["source"] = source
    prices["updated"] = datetime.now(timezone.utc).isoformat(timespec="seconds")
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(prices, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print(f"저장: {source}, 마지막 날짜 {prices['QQQ'][-1][0]}, QQQ {prices['QQQ'][-1][1]}")
    for e in errors:
        print("참고:", e)


if __name__ == "__main__":
    main()
