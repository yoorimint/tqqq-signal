"""가격을 받아 data/prices.json을 만든다. GitHub Actions가 매일 실행한다.

묶음 두 개를 따로 갱신한다.
- main: QQQ·TQQQ·SGOV (TQQQ 신호판)
- sox : SOXX (IRP 필반 연봉 신호)

묶음마다 두 출처(야후 파이낸스, 공개 GitHub 가격 파일)를 모두 받아 마지막 날짜가 가장 최신인 쪽을 쓴다.
- 새 날짜가 없으면(휴장·출처 지연) 그 묶음은 그대로 두고 다음 실행이 다시 시도한다.
- 한 묶음의 두 출처가 모두 실패하면 그 묶음은 기존 값을 유지하고, 다른 묶음은 갱신한 뒤 오류로 끝낸다
  (Actions 실패 알림이 간다).
- 출처가 오류 없이 옛 날짜만 계속 주면(출처 중단) 평일 STALE_WEEKDAYS일 이상 빠진 시점부터 오류로 끝낸다.
  페이지(index.html)도 같은 기준으로 '가격 갱신 멈춤' 경고를 띄운다.
"""
import csv
import io
import json
import sys
import urllib.request
from datetime import date, datetime, timedelta, timezone
from pathlib import Path

OUT = Path(__file__).resolve().parent.parent / "data" / "prices.json"
STALE_WEEKDAYS = 2   # 마지막 종가 다음 날부터 오늘 전날까지 빠진 평일 수가 이만큼이면 '멈춤'(휴장 하루는 넘어감)

GROUPS = {
    "main": {
        "tickers": {"QQQ": "1999-03-10", "TQQQ": "2024-01-01", "SGOV": "2024-01-01"},
        "yahoo": {"QQQ": "QQQ", "TQQQ": "TQQQ", "SGOV": "SGOV"},
        "github": {t: f"https://raw.githubusercontent.com/culolom/culolom-backtest/HEAD/data/{t}.csv" for t in ("QQQ", "TQQQ", "SGOV")},
        "github_name": "github.com/culolom/culolom-backtest (수정 종가)",
        "min_rows": {"QQQ": 6000},       # 1999년부터면 약 7,000거래일
    },
    "sox": {
        "tickers": {"SOXX": "2024-01-01"},
        "yahoo": {"SOXX": "SOXX"},
        "github": {"SOXX": "https://raw.githubusercontent.com/yennanliu/finance_data/HEAD/data/prices/soxx.csv"},
        "github_name": "github.com/yennanliu/finance_data (SOXX)",
        "min_rows": {"SOXX": 400},       # 2024년부터면 약 730거래일
    },
}


def rows_from_csv(url, start):
    with urllib.request.urlopen(url, timeout=60) as resp:
        reader = csv.DictReader(io.StringIO(resp.read().decode("utf-8")))
        out = []
        for row in reader:
            day = (row.get("Date") or row.get("date") or "")[:10]
            close = row.get("Close") or row.get("close")
            if day >= start and close:
                out.append([day, round(float(close), 4)])
    return sorted(out)


def from_yahoo(group):
    import yfinance as yf
    out = {}
    for ticker, start in group["tickers"].items():
        df = yf.download(group["yahoo"][ticker], start=start, auto_adjust=True, progress=False, threads=False)
        close = df["Close"].squeeze().dropna()
        out[ticker] = [[d.strftime("%Y-%m-%d"), round(float(v), 4)] for d, v in close.items()]
    return out, "Yahoo Finance (수정 종가)"


def from_github(group):
    out = {t: rows_from_csv(group["github"][t], start) for t, start in group["tickers"].items()}
    return out, group["github_name"]


def valid(group, prices):
    for t in group["tickers"]:
        if not prices.get(t):
            return False, f"{t} 데이터 없음"
        if len(prices[t]) < group["min_rows"].get(t, 1):
            return False, f"{t} 행 수 부족: {len(prices[t])}"
    last = {t: prices[t][-1][0] for t in group["tickers"]}
    if len(set(last.values())) != 1:
        return False, f"종목별 마지막 날짜 불일치: {last}"
    return True, ""


def freshest(name, group):
    """(마지막 날짜, 출처, 가격) 중 가장 최신. 모두 실패하면 None"""
    candidates = []
    for fetch in (from_yahoo, from_github):
        try:
            prices, source = fetch(group)
        except Exception as exc:  # 네트워크·형식 오류는 다른 출처로 대신한다
            print(f"[{name}] 참고: {fetch.__name__}: {exc}")
            continue
        ok, why = valid(group, prices)
        if not ok:
            print(f"[{name}] 참고: {fetch.__name__}: {why}")
            continue
        last = next(iter(prices.values()))[-1][0]
        print(f"[{name}] {source}: 마지막 날짜 {last}")
        candidates.append((last, source, prices))
    return max(candidates, key=lambda c: c[0]) if candidates else None   # 같은 날짜면 먼저 받은 야후


def missing_weekdays(last_day, today):
    """last_day 다음 날부터 today 전날까지의 평일 수 (둘 다 'YYYY-MM-DD' 또는 date)"""
    d = date.fromisoformat(last_day) if isinstance(last_day, str) else last_day
    end = date.fromisoformat(today) if isinstance(today, str) else today
    n, d = 0, d + timedelta(days=1)
    while d < end:
        n += d.weekday() < 5
        d += timedelta(days=1)
    return n


def stale_groups(data, today):
    """갱신이 멈춘 묶음 이름과 마지막 날짜"""
    lasts = {"main": (data.get("QQQ") or [[None]])[-1][0], "sox": ((data.get("sox") or {}).get("prices") or [[None]])[-1][0]}
    return {k: v for k, v in lasts.items() if v is None or missing_weekdays(v, today) >= STALE_WEEKDAYS}


def main():
    old = json.loads(OUT.read_text(encoding="utf-8")) if OUT.exists() else {}
    new, failed, changed = dict(old), [], False
    now = datetime.now(timezone.utc).isoformat(timespec="seconds")

    best = freshest("main", GROUPS["main"])
    if best is None:
        failed.append("main")
    else:
        last, source, prices = best
        old_last = old.get("QQQ", [[""]])[-1][0]
        if last > old_last:
            new.update(prices)
            new["source"], new["updated"], changed = source, now, True
            print(f"[main] 저장: {source}, {last}")
        else:
            print(f"[main] 새 날짜 없음 (받은 {last}, 기존 {old_last})")

    best = freshest("sox", GROUPS["sox"])
    if best is None:
        failed.append("sox")
    else:
        last, source, prices = best
        old_last = (old.get("sox") or {}).get("prices", [[""]])[-1][0]
        if last > old_last:
            new["sox"] = {"ticker": "SOXX", "source": source, "updated": now, "prices": prices["SOXX"]}
            changed = True
            print(f"[sox] 저장: {source}, {last}")
        else:
            print(f"[sox] 새 날짜 없음 (받은 {last}, 기존 {old_last})")

    if changed:
        OUT.parent.mkdir(parents=True, exist_ok=True)
        OUT.write_text(json.dumps(new, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    problems = []
    if failed:
        problems.append(f"출처가 모두 실패한 묶음: {', '.join(failed)} → 그 묶음은 기존 값 유지")
    stale = stale_groups(new, datetime.now(timezone.utc).date())
    if stale:
        problems.append(f"가격 갱신 멈춤(평일 {STALE_WEEKDAYS}일 이상): {stale}")
    if problems:
        sys.exit(" / ".join(problems))


if __name__ == "__main__":
    main()
