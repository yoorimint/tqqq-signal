"""QQQ·TQQQ·SGOV 수정 종가를 받아 data/prices.json을 만든다. GitHub Actions가 매일 실행한다.

두 출처(야후 파이낸스, 공개 GitHub 가격 파일)를 모두 받아 마지막 날짜가 가장 최신인 쪽을 쓴다.
- 새 날짜가 없으면(휴장·출처 지연) 파일을 그대로 두고 정상 종료 → 다음 실행이 다시 시도한다.
- 두 출처 모두 실패하면 기존 파일을 그대로 두고 오류로 끝낸다(Actions 실패 알림이 간다).
"""
import csv
import io
import json
import sys
import urllib.request
from datetime import datetime, timezone
from pathlib import Path

OUT = Path(__file__).resolve().parent.parent / "data" / "prices.json"
TICKERS = (("QQQ", "1999-03-10"), ("TQQQ", "2024-01-01"), ("SGOV", "2024-01-01"))
FALLBACK_URL = "https://raw.githubusercontent.com/culolom/culolom-backtest/HEAD/data/{}.csv"
MIN_QQQ_ROWS = 6000   # 1999년부터면 약 7,000거래일. 이보다 적으면 잘린 데이터로 본다.


def from_yahoo():
    import yfinance as yf
    out = {}
    for ticker, start in TICKERS:
        df = yf.download(ticker, start=start, auto_adjust=True, progress=False, threads=False)
        close = df["Close"].squeeze().dropna()
        out[ticker] = [[d.strftime("%Y-%m-%d"), round(float(v), 4)] for d, v in close.items()]
    return out, "Yahoo Finance (수정 종가)"


def from_github():
    out = {}
    for ticker, start in TICKERS:
        with urllib.request.urlopen(FALLBACK_URL.format(ticker), timeout=60) as resp:
            rows = csv.DictReader(io.StringIO(resp.read().decode("utf-8")))
            out[ticker] = sorted([r["Date"], round(float(r["Close"]), 4)]
                                 for r in rows if r.get("Close") and r["Date"] >= start)
    return out, "github.com/culolom/culolom-backtest (수정 종가)"


def valid(prices):
    if len(prices.get("QQQ", [])) < MIN_QQQ_ROWS:
        return False, f"QQQ 행 수 부족: {len(prices.get('QQQ', []))}"
    last = {t: prices[t][-1][0] for t, _ in TICKERS if prices.get(t)}
    if len(last) != len(TICKERS) or len(set(last.values())) != 1:
        return False, f"종목별 마지막 날짜 불일치: {last}"
    return True, ""


def collect():
    """각 출처에서 받은 (마지막 날짜, 출처 이름, 가격) 목록과 실패 사유 목록"""
    candidates, errors = [], []
    for fetch in (from_yahoo, from_github):
        try:
            prices, source = fetch()
        except Exception as exc:  # 네트워크·형식 오류는 다른 출처로 대신한다
            errors.append(f"{fetch.__name__}: {exc}")
            continue
        ok, why = valid(prices)
        if ok:
            candidates.append((prices["QQQ"][-1][0], source, prices))
        else:
            errors.append(f"{fetch.__name__}: {why}")
    return candidates, errors


def main():
    candidates, errors = collect()
    for last_date, source, _ in candidates:
        print(f"{source}: 마지막 날짜 {last_date}")
    for e in errors:
        print("참고:", e)
    if not candidates:
        sys.exit("두 출처 모두 실패 → 기존 파일 유지")

    last_date, source, prices = max(candidates, key=lambda c: c[0])   # 같은 날짜면 먼저 받은 야후
    if OUT.exists():
        old_date = json.loads(OUT.read_text(encoding="utf-8"))["QQQ"][-1][0]
        if last_date <= old_date:
            print(f"새 날짜 없음 (받은 최신 {last_date}, 기존 {old_date}) → 그대로 둠")
            return

    prices["source"] = source
    prices["updated"] = datetime.now(timezone.utc).isoformat(timespec="seconds")
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(prices, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print(f"저장: {source}, 마지막 날짜 {last_date}, QQQ {prices['QQQ'][-1][1]}")


if __name__ == "__main__":
    main()
