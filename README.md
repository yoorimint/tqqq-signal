# TQQQ 매매 신호판

QQQ 추세(200일선 ±3%)와 변동성(60일)으로 다음 거래일 TQQQ/SGOV 목표 비중을 계산하는 페이지.

- `index.html` — 신호판(브라우저에서 계산)
- `data/prices.json` — 가격 데이터(매일 자동 갱신)
- `scripts/update_prices.py` — 가격 받기: 야후 → 실패 시 공개 GitHub 가격 파일
- `.github/workflows/update-prices.yml` — 한국시간 화~토 07:37·09:37 자동 실행, Actions 탭에서 수동 실행 가능

규칙
1. QQQ가 200일선보다 3% 넘게 내려가면 TQQQ 전량 매도, 3% 넘게 올라와야 재매수.
2. 보유 중 TQQQ 비중 = 60% ÷ (3 × QQQ 60일 변동성), 최대 100%, 25% 단위.
3. 나머지는 SGOV.

과거 백테스트 결과이며 미래 수익을 보장하지 않는다.
