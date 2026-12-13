# 연말정산 환급 시뮬레이터 (2026년 귀속)

- `index.html` 하나로 동작합니다. 더블클릭해서 브라우저로 열면 됩니다. 서버 없음, 입력값 외부 전송 없음(브라우저 localStorage에만 저장).
- 세법 수치는 `index.html` 안 `<script id="tax-engine">`의 `TAX_RULES` 한 곳에 모여 있습니다. 내년(2027년 귀속)에는 이 객체의 숫자와 `year`만 바꾸면 됩니다.
- 계산 엔진(순수 함수)과 화면 코드(`<script id="ui">`)는 분리돼 있습니다.

## 테스트
```
node tests/test.js    # 손계산 사례 단위 테스트
node tests/cross.js   # 명세(myeongse.kr) 계산 예시와 대조 (남편 6,000만원 사례 결정세액 일치)
```

## GitHub Pages로 올리기
저장소에 `index.html`을 올리고 Settings → Pages에서 브랜치(main, / root)를 고르면 `https://<아이디>.github.io/<저장소>/` 주소로 열립니다.
