/* 비트코인 추세+사이클 반반 신호 (index.html의 '비트코인' 카드)

규칙 — 계좌를 두 개로 나눠 각 계좌가 자기 신호만 따른다.
  추세 계좌    : 업비트 일봉 종가가 120일선 위이고 30일 전 종가보다 높으면 보유, 아니면 현금.
                 한국시간 오전 9시에 마감한 일봉으로 판단한다.
  사이클 계좌  : 다음 반감기 52,560블록(10분 기준 약 12개월) 전부터 보유,
                 반감기 날짜 + 18개월이 지나면 매도. 그 사이는 현금.
  각 계좌: 신호가 켜졌는데 현금이 있으면 현금으로 전부 매수, 꺼졌는데 BTC가 있으면 전부 매도.
  사고팔고 '저장'을 누르면 그 계좌의 현금·BTC 수량이 바뀐다. 두 계좌에 같은 돈을 넣으면 반반 전략과 같다.

데이터 — 페이지가 열릴 때 업비트(일봉)와 mempool.space(블록 높이)를 직접 받는다.
  실패하면 data/prices.json 의 btc (GitHub Actions가 매일 저장)를 쓴다.
  블록 높이를 못 받으면 마지막 저장값에서 평균 블록 시간으로 추정한다.
  반감기·매수 예상일은 '지난 반감기 이후 평균 블록 시간'으로 계산한다(최근 2주 평균은 채굴 속도 변화에 흔들림).

숫자를 바꾸려면 아래 BTC 설정만 고치면 된다.
*/
(() => {
'use strict';

const BTC = {
  maDays: 120,              // 추세: 이동평균 일수
  momDays: 30,              // 추세: N일 전 종가보다 높아야 보유
  halvingBlocks: 210000,    // 반감기 간격(블록)
  buyBeforeBlocks: 52560,   // 사이클 매수: 반감기 이만큼 블록 전 (10분 × 52,560 = 365일)
  sellAfterMonths: 18,      // 사이클 매도: 반감기 날짜 + N개월
  halvings: { 210000: '2012-11-28', 420000: '2016-07-09', 630000: '2020-05-11', 840000: '2024-04-20' },  // UTC 날짜
  fee: 0.0005,              // 업비트 원화마켓 수수료
  minOrder: 5000,           // 업비트 최소 주문 금액(원)
  unit: 1000,               // 매수 금액은 1,000원 단위로 내림
  staleDays: 2,             // 완성 일봉이 이만큼 이상 빠지면 '갱신 멈춤'
  key: 'tqqq-signal-btc-v2',   // { trend: {cash, btc}, cycle: {cash, btc} }
  timeoutMs: 12000,
  live: {
    candles: 'https://api.upbit.com/v1/candles/days?market=KRW-BTC&count=200',
    tip: 'https://mempool.space/api/blocks/tip/height',
    difficulty: 'https://mempool.space/api/v1/difficulty-adjustment',
    hashAt: (h) => `https://mempool.space/api/block-height/${h}`,
    block: (hash) => `https://mempool.space/api/block/${hash}`,
  },
};
const DAY = 86400000;

/* ───────────── 계산 (화면과 무관, 자동 검증용으로 내보냄) ───────────── */

/** 업비트 일봉(최신순) → 완성 일봉 [[UTC 날짜, 종가]] 오래된 순 + 지금 가격. todayUtc 날짜 봉은 진행 중이라 뺀다. */
function parseUpbit(candles, todayUtc) {
  const rows = candles.map((c) => [c.candle_date_time_utc.slice(0, 10), Number(c.trade_price)])
    .sort((a, b) => (a[0] < b[0] ? -1 : 1));
  return { candles: rows.filter(([d]) => d < todayUtc), price: rows.at(-1)[1] };
}

/** 종가 배열 → 날마다 추세 보유 여부(그날 종가 기준). 백테스트와 같은 식: 종가 > 120일 평균 && 종가 > 30일 전 종가 */
function trendSeries(closes) {
  const n = closes.length, on = new Array(n).fill(false), ma = new Array(n).fill(NaN);
  let sum = 0;
  for (let i = 0; i < n; i++) {
    sum += closes[i];
    if (i >= BTC.maDays) sum -= closes[i - BTC.maDays];
    if (i >= BTC.maDays - 1) ma[i] = sum / BTC.maDays;
    on[i] = i >= BTC.maDays - 1 && i >= BTC.momDays && closes[i] > ma[i] && closes[i] > closes[i - BTC.momDays];
  }
  return { on, ma };
}

/** 'YYYY-MM-DD'(UTC) + N개월 → Date (월말 넘침은 그 달 말일로) */
function addMonths(day, months) {
  const [y, m, d] = day.split('-').map(Number);
  const first = new Date(Date.UTC(y, m - 1 + months, 1));
  const last = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();
  return new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth(), Math.min(d, last)));
}

const utcDay = (date) => date.toISOString().slice(0, 10);

/** 사이클 계좌 상태. prevDay: 지난 반감기 UTC 날짜(모르면 추정해서 넣는다) */
function cycleState({ height, avgBlockMs, now, prevDay }) {
  const prevHeight = Math.floor(height / BTC.halvingBlocks) * BTC.halvingBlocks;
  const nextHeight = prevHeight + BTC.halvingBlocks;
  const buyHeight = nextHeight - BTC.buyBeforeBlocks;
  const sellDate = addMonths(prevDay, BTC.sellAfterMonths);           // 지난 반감기 기준 매도일
  const holdAfter = now < sellDate.getTime();
  const holdBefore = height >= buyHeight;
  const halvingEta = new Date(now + (nextHeight - height) * avgBlockMs);
  const buyEta = new Date(now + Math.max(0, buyHeight - height) * avgBlockMs);
  return {
    on: holdAfter || holdBefore, holdAfter, holdBefore,
    prevHeight, prevDay, nextHeight, buyHeight, sellDate, halvingEta, buyEta,
    nextSellDate: addMonths(utcDay(halvingEta), BTC.sellAfterMonths),  // 다음 사이클 매도 예상일
  };
}

/** 한 계좌의 주문. 신호 켜짐 + 현금 → 현금 전부로 매수(수수료 제외), 신호 꺼짐 + BTC → 전부 매도, 아니면 없음 */
function accountOrder(acct, on, price) {
  if (on) {
    const krw = Math.floor(acct.cash / (1 + BTC.fee) / BTC.unit) * BTC.unit;
    return krw >= BTC.minOrder ? { side: 'buy', krw, qty: krw / price } : null;
  }
  return acct.btc * price >= BTC.minOrder ? { side: 'sell', qty: acct.btc, krw: acct.btc * price } : null;
}

/** 주문대로 사고팔았다고 저장: 산 만큼 BTC 늘고 현금 줄고, 판 만큼 현금(수수료 뺀 금액)이 들어온다 */
function applyOrder(acct, order, price) {
  const out = { ...acct };
  if (order.side === 'buy') { out.btc += order.qty; out.cash -= order.krw * (1 + BTC.fee); }
  else { out.btc -= order.qty; out.cash += order.qty * price * (1 - BTC.fee); }
  out.btc = Math.max(0, Math.round(out.btc * 1e8) / 1e8);
  out.cash = Math.max(0, Math.round(out.cash));
  return out;
}

/** last 다음 날부터 today 전날까지 날 수 (주말 포함) */
function missingDays(last, today) {
  return Math.max(0, Math.round((Date.parse(`${today}T00:00:00Z`) - Date.parse(`${last}T00:00:00Z`)) / DAY) - 1);
}

/* ───────────── 데이터 ───────────── */
async function getJson(url, text = false) {
  const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), BTC.timeoutMs);
  try {
    const res = await fetch(url, { cache: 'no-store', signal: ctl.signal });
    if (!res.ok) throw new Error(`${res.status}`);
    return text ? res.text() : res.json();
  } finally { clearTimeout(timer); }
}

async function liveCandles(todayUtc) {
  try {
    const out = parseUpbit(await getJson(BTC.live.candles), todayUtc);
    return out.candles.length > BTC.maDays + 1 ? { ...out, source: '업비트 (페이지가 직접 받음)' } : null;
  } catch { return null; }
}

async function liveChain() {
  try {
    const [tip, diff] = await Promise.all([getJson(BTC.live.tip, true), getJson(BTC.live.difficulty)]);
    const height = parseInt(tip, 10);
    if (!Number.isFinite(height)) return null;
    return { height, avgBlockMs: Number(diff.timeAvg) || 600000, at: new Date().toISOString(), live: true };
  } catch { return null; }
}

/** 지난 반감기 날짜. 표에 없으면(2028년 이후) 블록 시각을 받아오고, 그것도 안 되면 추정 */
async function prevHalvingDay(prevHeight, chain, now) {
  if (BTC.halvings[prevHeight]) return { day: BTC.halvings[prevHeight], estimated: false };
  try {
    const hash = (await getJson(BTC.live.hashAt(prevHeight), true)).trim();
    const block = await getJson(BTC.live.block(hash));
    return { day: utcDay(new Date(block.timestamp * 1000)), estimated: false };
  } catch {
    return { day: utcDay(new Date(now - (chain.height - prevHeight) * chain.avgBlockMs)), estimated: true };
  }
}

/* ───────────── 화면 ───────────── */
const $ = (id) => document.getElementById(id);
const won = (v) => `${Math.round(v).toLocaleString('ko-KR')}원`;
const pct = (v, d = 1) => `${v >= 0 ? '+' : ''}${(v * 100).toFixed(d)}%`;
const kstDay = (date) => new Date(date.getTime() + 9 * 3600000).toISOString().slice(0, 10);
const dday = (date, now) => { const n = Math.ceil((date.getTime() - now) / DAY); return n > 0 ? `D-${n}` : '오늘'; };
const ACCOUNTS = [['trend', '추세 계좌'], ['cycle', '사이클 계좌']];
const account = { trend: { cash: 0, btc: 0 }, cycle: { cash: 0, btc: 0 } };
let view = null;

function showAccount() {
  for (const [k] of ACCOUNTS) { $(`b-${k}-cash`).value = account[k].cash; $(`b-${k}-btc`).value = account[k].btc; }
}
function loadAccount() {
  try {
    const saved = JSON.parse(localStorage.getItem(BTC.key)) || {};
    for (const [k] of ACCOUNTS) Object.assign(account[k], saved[k] || {});
  } catch { /* 저장 불가 */ }
  showAccount();
}
function saveAccount() { try { localStorage.setItem(BTC.key, JSON.stringify(account)); } catch { /* 저장 불가 */ } }

function rule(parent, title, text, on) {
  const div = document.createElement('div'); div.className = `rule${on ? ' now' : ''}`;
  const b = document.createElement('b'); b.textContent = title;
  const s = document.createElement('span'); s.textContent = text;
  div.append(b, s); parent.append(div);
}

function facts(rows) {
  const box = $('b-facts'); box.replaceChildren();
  for (const [k, v] of rows) {
    const row = document.createElement('div'); row.className = 'fact';
    const a = document.createElement('span'); a.className = 'k'; a.textContent = k;
    const b = document.createElement('span'); b.className = 'v'; b.textContent = v;
    row.append(a, b); box.append(row);
  }
}

function renderSignal() {
  const { closes, dates, price, t, c, chain, stale, source, now, prevEstimated } = view;
  const i = closes.length - 1, ma = t.ma[i], ago = closes[i - BTC.momDays];
  const trendOn = t.on[i], trendPrev = t.on[i - 1], w = (trendOn ? 0.5 : 0) + (c.on ? 0.5 : 0);
  view.on = { trend: trendOn, cycle: c.on };

  $('btc-card').style.setProperty('--state', w === 1 ? 'var(--go)' : w ? 'var(--part)' : 'var(--wait)');
  $('b-headline').textContent = w === 1 ? 'BTC 100% 보유' : w ? 'BTC 50% 보유' : '현금 대기';
  $('b-split').textContent = `추세 계좌 ${trendOn ? '보유' : '현금'} · 사이클 계좌 ${c.on ? '보유' : '현금'} (두 계좌 같은 금액 기준)`;
  $('b-asof').textContent = `업비트 ${dates[i]} 일봉(한국 ${dates[i]} 09:00 ~ 다음 날 09:00) 종가 기준`;
  $('b-change').textContent = trendOn !== trendPrev ? `오늘 추세 신호가 바뀌었습니다 (${trendPrev ? '보유 → 현금' : '현금 → 보유'}).` : '';

  const buy = $('b-buy'), sell = $('b-sell');
  buy.replaceChildren(); sell.replaceChildren();
  const below = (line) => `지금보다 ${((1 - line / closes[i]) * 100).toFixed(1)}% 낮음`;
  if (trendOn) {
    rule(buy, '추세 계좌: 보유 중', '이미 들고 있습니다.', true);
    const near = Math.max(ma, ago);
    rule(sell, '추세 계좌: 이렇게 되면 매도',
      `일봉 종가가 120일선 ${won(ma)}(${below(ma)}) 또는 30일 전 종가 ${won(ago)}(${below(ago)}) 중 하나라도 밑으로 마감하면 다음 날 9시에 추세 계좌 전부 매도. ` +
      `가장 가까운 매도선 ${won(near)}`, false);
  } else {
    const need = Math.max(ma, ago);
    rule(buy, '추세 계좌: 이렇게 되면 매수',
      `일봉 종가가 120일선 ${won(ma)} 위, 그리고 30일 전 종가 ${won(ago)} 위로 마감하면 다음 날 9시에 매수. ` +
      `둘 다 넘으려면 ${won(need)} 이상 (지금보다 ${pct(need / closes[i] - 1)})`, false);
    rule(sell, '추세 계좌: 보유 안 함', '매수한 뒤부터 매도 조건을 봅니다.', false);
  }
  const blocksLeft = c.buyHeight - chain.height;
  if (c.on) {
    const until = c.holdAfter ? c.sellDate : c.nextSellDate;
    rule(buy, '사이클 계좌: 보유 중', c.holdAfter ? `지난 반감기(${c.prevDay}) 이후 구간` : `다음 반감기 전 1년 구간 (반감기 예상 ${kstDay(c.halvingEta)})`, true);
    rule(sell, '사이클 계좌: 이 날짜에 매도',
      `${c.holdAfter ? '' : '예상 '}${kstDay(until)} (${dday(until, now)}). 반감기 ${c.holdAfter ? c.prevDay : `예상일 ${kstDay(c.halvingEta)}`} + ${BTC.sellAfterMonths}개월. 그 전에는 가격이 빠져도 팔지 않습니다.`, false);
  } else {
    rule(buy, '사이클 계좌: 이때 매수',
      `블록 ${c.buyHeight.toLocaleString('ko-KR')} 도달 시 (남은 ${blocksLeft.toLocaleString('ko-KR')}블록) · 예상 ${kstDay(c.buyEta)} (${dday(c.buyEta, now)}). ` +
      `다음 반감기(블록 ${c.nextHeight.toLocaleString('ko-KR')}) 예상 ${kstDay(c.halvingEta)}의 약 1년 전`, false);
    rule(sell, '사이클 계좌: 보유 안 함', `다음 매도는 반감기 18개월 뒤, 예상 ${kstDay(c.nextSellDate)}`, false);
  }

  facts([
    ['기준 일봉 종가', won(closes[i])],
    ['지금 가격', won(price)],
    ['120일선', `${won(ma)} (종가 대비 ${pct(closes[i] / ma - 1)})`],
    ['30일 전 종가', `${won(ago)} (30일 수익률 ${pct(closes[i] / ago - 1)})`],
    ['블록 높이', `${chain.height.toLocaleString('ko-KR')}${chain.live ? '' : ' (추정)'}`],
    ['평균 블록 시간 (지난 반감기 이후)', `${(chain.avgBlockMs / 60000).toFixed(2)}분`],
    ['다음 반감기', `블록 ${c.nextHeight.toLocaleString('ko-KR')} · 예상 ${kstDay(c.halvingEta)}`],
    ['지난 반감기', `${c.prevDay}${prevEstimated ? ' (추정)' : ''}`],
  ]);
  $('b-source').textContent = `가격: ${source}. 블록: ${chain.live ? 'mempool.space (페이지가 직접 받음)' : '마지막 저장값에서 추정'}.`;
  $('b-stale').hidden = !stale;
  $('b-stale').textContent = stale ? `업비트 일봉이 ${stale} 이후 갱신되지 않았습니다. 이 신호로 매매하지 마세요. 새로고침하거나 잠시 뒤 다시 열어 보세요.` : '';
  renderPlan();
}

function renderPlan() {
  if (!view) return;
  const { price, stale, on } = view, box = $('b-todos');
  box.replaceChildren();
  let total = 0;
  for (const [k, name] of ACCOUNTS) {
    const acct = account[k], order = stale ? null : accountOrder(acct, on[k], price);
    total += acct.cash + acct.btc * price;
    const div = document.createElement('div'); div.className = 'btodo';
    const who = document.createElement('div'); who.className = 'who'; who.textContent = `${name} · 신호 ${on[k] ? '보유' : '현금'}`;
    const todo = document.createElement('p'); todo.className = `todo${order || stale ? ' act' : ''}`;
    div.append(who, todo);
    if (stale) todo.textContent = '가격 갱신이 멈춰 매매 보류.';
    else if (!order) {
      todo.textContent = acct.cash === 0 && acct.btc === 0 ? '아래에 이 계좌에 쓸 현금을 넣으세요.'
        : on[k] ? `할 일 없음. BTC ${acct.btc.toFixed(8)}개 보유 유지.` : '할 일 없음. 현금으로 기다립니다.';
    } else {
      todo.textContent = '오전 9시 이후 이렇게 하세요.';
      const ol = document.createElement('ol'); ol.className = 'orders num';
      const li = document.createElement('li'); li.className = order.side;
      li.textContent = order.side === 'buy' ? `BTC ${won(order.krw)}어치 사기` : `BTC ${order.qty.toFixed(8)}개 전부 팔기`;
      const small = document.createElement('small'); small.textContent = order.side === 'buy' ? `약 ${order.qty.toFixed(8)}개` : `약 ${won(order.krw)}`;
      li.append(small); ol.append(li);
      const btn = document.createElement('button'); btn.type = 'button'; btn.className = 'done';
      btn.textContent = order.side === 'buy' ? '샀어요 · 저장' : '팔았어요 · 저장';
      btn.addEventListener('click', () => { account[k] = applyOrder(acct, order, price); saveAccount(); showAccount(); renderPlan(); });
      div.append(ol, btn);
    }
    box.append(div);
  }
  // 맨 위 요약 칸
  const sum = window.setSummary, anyOrder = !stale && ACCOUNTS.some(([k]) => accountOrder(account[k], on[k], price));
  const emptyAll = ACCOUNTS.every(([k]) => account[k].cash === 0 && account[k].btc === 0);
  const changed = Boolean($('b-change').textContent), held = $('b-headline').textContent;
  if (sum) {
    if (stale) sum('btc', 'hold', '보류', '가격 멈춤');
    else if (anyOrder) sum('btc', 'act', '할 일 있음', held);
    else if (emptyAll) sum('btc', changed ? 'act' : 'info', changed ? '신호 바뀜' : '계좌 입력', held);
    else sum('btc', 'ok', '할 일 없음', held);
  }
  $('b-status').textContent = total ? `두 계좌 평가액 약 ${won(total)} · 계산 가격 ${won(price)}(지금 가격), 수수료 ${BTC.fee * 100}% 반영` : '';
}

async function start() {
  const now = Date.now(), todayUtc = utcDay(new Date(now));
  let saved = {};
  try {
    const res = await fetch(`data/prices.json?t=${now}`, { cache: 'no-store' });
    if (res.ok) saved = (await res.json()).btc || {};
  } catch { /* 저장본 없음 */ }
  const [live, liveCh] = await Promise.all([liveCandles(todayUtc), liveChain()]);
  const savedLast = saved.candles?.at(-1)?.[0] || '';
  const useLive = live && live.candles.at(-1)[0] >= savedLast;
  const series = useLive ? live.candles : saved.candles;
  if (!series?.length) throw new Error('BTC 가격을 받지 못했습니다');
  let chain = liveCh;
  if (!chain && saved.chain) {   // 저장된 높이 + 지난 시간 ÷ 평균 블록 시간
    chain = { ...saved.chain, live: false };
    chain.height += Math.floor((now - Date.parse(saved.chain.at)) / saved.chain.avgBlockMs);
  }
  if (!chain) throw new Error('블록 높이를 받지 못했습니다');
  const prevHeight = Math.floor(chain.height / BTC.halvingBlocks) * BTC.halvingBlocks;
  const prev = await prevHalvingDay(prevHeight, chain, now);
  // 1년 넘게 앞을 내다보므로 최근 2주 평균(채굴 속도 일시 변화에 흔들림) 대신 지난 반감기 이후 평균 블록 시간을 쓴다
  const mined = chain.height - prevHeight;
  if (mined >= 2016 && !prev.estimated) chain.avgBlockMs = (now - Date.parse(`${prev.day}T00:00:00Z`)) / mined;
  const dates = series.map(([d]) => d), closes = series.map(([, p]) => p);
  const last = dates.at(-1);
  view = {
    dates, closes, now, chain,
    price: useLive ? live.price : (saved.price || closes.at(-1)),
    t: trendSeries(closes),
    c: cycleState({ height: chain.height, avgBlockMs: chain.avgBlockMs, now, prevDay: prev.day }),
    prevEstimated: prev.estimated,
    stale: missingDays(last, todayUtc) >= BTC.staleDays ? last : null,
    source: useLive ? live.source : `${saved.source || '저장본'} (GitHub Actions 저장본)`,
  };
  renderSignal();
}

window.__btc = { BTC, parseUpbit, trendSeries, addMonths, cycleState, accountOrder, applyOrder, missingDays };   // 자동 검증용

if (typeof document !== 'undefined' && document.getElementById('btc-card')) {
  loadAccount();
  for (const [k] of ACCOUNTS) {
    for (const f of ['cash', 'btc']) {
      const el = $(`b-${k}-${f}`);
      el.addEventListener('input', () => { account[k][f] = Math.max(0, Number(el.value) || 0); saveAccount(); renderPlan(); });
    }
  }
  start().catch((e) => { window.setSummary?.('btc', 'hold', '오류', '새로고침'); $('b-error').hidden = false; $('b-error').textContent = `비트코인 신호를 불러오지 못했습니다: ${e.message}. 잠시 뒤 새로고침 해 주세요.`; });
}
})();
