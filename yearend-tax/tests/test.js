const E = require('./load.js'); const R = E.TAX_RULES;
let fail = 0;
const eq = (name, got, want) => { const ok = got === want; if (!ok) fail++; console.log((ok ? 'PASS ' : 'FAIL ') + name + ' got=' + got + ' want=' + want); };
// 근로소득공제
eq('EID 5000만', E.earnedIncomeDeduction(50e6, R), 12250000);
eq('EID 6000만', E.earnedIncomeDeduction(60e6, R), 12750000);
eq('EID 1억', E.earnedIncomeDeduction(100e6, R), 14750000);
eq('EID 3억 한도', E.earnedIncomeDeduction(300e6, R), 18750000);
eq('EID 1000만', E.earnedIncomeDeduction(10e6, R), 5500000);
// 세율 경계 연속성
for (const b of [14e6, 50e6, 88e6, 150e6, 300e6, 500e6, 1e9]) {
  const lo = E.progressiveTax(b, R), hi = E.progressiveTax(b + 1000, R);
  console.log('bracket', b, lo, hi - lo);
}
eq('tax 3139만', E.progressiveTax(31391332, R), 3448699);
// 근로소득세액공제 한도
eq('EIC limit 5000만', E.earnedIncomeCredit(3448699, 50e6, R), 660000);
eq('EIC limit 3000만', E.earnedIncomeCredit(3e6, 30e6, R), 740000);
eq('EIC low', E.earnedIncomeCredit(1e6, 30e6, R), 550000);
eq('EIC limit 8000만', E.earnedIncomeCredit(9e6, 80e6, R), 500000);
eq('EIC limit 1.3억', E.earnedIncomeCredit(20e6, 130e6, R), 200000);
eq('EIC limit 1.25억', E.earnedIncomeCredit(20e6, 125e6, R), 200000);
eq('EIC limit 1.21억', E.earnedIncomeCredit(20e6, 121e6, R), 200000);
eq('EIC limit 4000만', E.earnedIncomeCredit(9e6, 40e6, R), 684000);
// 사례 A: 5000만 단독
const A = E.computePerson({ gross: 50e6, prepaid: 3000000, self: {} }, R);
eq('A social pension', A.social.pension, 2374992);
eq('A social health', A.social.health, 2033676);
eq('A taxBase', A.result.taxBase, 31391332);
eq('A decided', A.result.decided, 2788699);
eq('A method', A.result.method, 'special');
eq('A alt(standard)', A.alt.decided, 3031251);
eq('A local', A.local, 278869);
eq('A refund total', A.refundTotal, (3000000 - 2788699) + (300000 - 278869));
// 카드: 총급여 5000만, 신용 2000만, 체크 500만
const c1 = E.cardDeduction(50e6, { credit: 20e6, debit: 5e6 }, 0, R);
// 문턱 1250만 → 신용 750만×15%=112.5만 + 체크 500만×30%=150만 = 262.5만 (한도 300 이내)
eq('card c1', c1.deduction, 2625000);
const c2 = E.cardDeduction(50e6, { credit: 30e6, debit: 10e6, market: 2e6, transit: 1e6 }, 2, R);
// 신용 1750만×15=262.5 + 체크300 + 시장80 + 교통40 = 682.5 → 기본 400(자녀2) + 추가 min(282.5,300,120)=120 → 520
eq('card c2', c2.deduction, 5200000);
const c3 = E.cardDeduction(80e6, { credit: 40e6, culture: 1e6, transit: 2e6 }, 3, R);
// 7천 초과: 문화→신용. 문턱 2000만: 신용 4100-2000=2100×15=315, 교통 80 → 395; 기본 250+50=300; 추가 min(95,200,80)=80 → 380
eq('card c3', c3.deduction, 3800000);
eq('card c3 base limit', c3.baseLimit, 3000000);
// 자녀 판정
const ch = by => E.classifyDependent({ relation: 'child', birthYear: by, incomeOk: true }, R);
eq('2016생 자녀세액', ch(2016).childCredit, true);
eq('2017생 자녀세액 제외', ch(2017).childCredit, false);
eq('2018생 자녀세액', ch(2018).childCredit, false);
eq('2006생 기본공제(20세)', ch(2006).basic, true);
eq('2005생 기본공제(21세)', ch(2005).basic, false);
eq('2020생 카드자녀', ch(2020).cardChild, true);
eq('2020생 의료특례(6세)', ch(2020).medicalSpecial, true);
eq('2019생 의료특례(7세)', ch(2019).medicalSpecial, false);
eq('부모 1966생', E.classifyDependent({ relation: 'parent', birthYear: 1966 }, R).basic, true);
eq('부모 1967생', E.classifyDependent({ relation: 'parent', birthYear: 1967 }, R).basic, false);
eq('부모 1956생 경로', E.classifyDependent({ relation: 'parent', birthYear: 1956 }, R).elderly, true);
eq('대학생 소득초과 교육비', E.classifyDependent({ relation: 'child', birthYear: 2004, incomeOk: false, eduType: 'univ' }, R).eduAllowed, true);
// 의료비: 총급여 5000만 문턱 150만
eq('med general only', E.medicalCredit(50e6, { general: 3e6, special: 0, premature: 0, infertility: 0 }, R).credit, 225000);
eq('med shortfall into special', E.medicalCredit(50e6, { general: 1e6, special: 2e6, premature: 0, infertility: 0 }, R).credit, 225000);
eq('med general cap', E.medicalCredit(50e6, { general: 10e6, special: 0, premature: 0, infertility: 1e6 }, R).credit, 1050000 + 300000);
// 기부금
const dn = E.donationCredits(37.75e6, { hometown: 200000, political: 100000 }, R);
eq('hometown 20만', dn.hometown, Math.floor(100000 * 100 / 110 + 100000 * 0.4));
eq('political 10만', dn.political, 90909);
eq('hometown 30만', E.donationCredits(37.75e6, { hometown: 300000 }, R).hometown, Math.floor(90909.0909 + 40000 + 15000));
const dg = E.donationCredits(30e6, { general: 5e6, religious: 5e6 }, R);
// 한도: 300만(10%) + min(600만(20%), 500만) = 800만 → 15%
eq('general religious limit', dg.generalSpecial, 1200000);
eq('general >1천', E.donationCredits(100e6, { general: 12e6 }, R).generalSpecial, 1500000 + 600000);
// 자녀세액공제 금액
const kids = n => Array.from({ length: n }, () => ({ relation: 'child', birthYear: 2012, incomeOk: true }));
for (const [n, w] of [[1, 250000], [2, 550000], [3, 950000], [4, 1350000]]) {
  eq('child credit ' + n, E.computePerson({ gross: 60e6, self: {}, dependents: kids(n) }, R).result.credits.child, w);
}
eq('newborn 2nd', E.computePerson({ gross: 60e6, self: {}, dependents: [{ relation: 'child', birthYear: 2026, newborn: 2 }] }, R).result.credits.newborn, 500000);
// 연금: 5000만 15%, 600 연금저축 + 400 IRP → 900만 × 15%
eq('pension 5000만', E.computePerson({ gross: 50e6, self: {}, pension: { saving: 7e6, irp: 4e6 } }, R).result.credits.pension, 1350000);
eq('pension 8000만', E.computePerson({ gross: 80e6, self: {}, pension: { saving: 3e6, irp: 3e6 } }, R).result.credits.pension, 720000);
// 월세
eq('rent 17%', E.computePerson({ gross: 40e6, self: {}, rent: { amount: 12e6, eligible: true } }, R).result.credits.rent, 1700000);
eq('rent 8100만 불가', E.computePerson({ gross: 81e6, self: {}, rent: { amount: 12e6, eligible: true } }, R).result.credits.rent, 0);
// 청약
const hs = E.housingDeduction(50e6, { homelessHead: true, subscription: 3e6, leaseRepay: 3e6 }, R);
eq('housing sub', hs.subscription, 1200000); eq('housing lease', hs.lease, 1200000);
const hm = E.housingDeduction(50e6, { homelessHead: true, subscription: 3e6, leaseRepay: 3e6, mortgageInterest: 5e6, mortgageLimit: 6e6 }, R);
eq('housing mortgage part', hm.mortgage, 3600000);
// 정책브리핑 사례 재현: 한도 100만 확대 시 과세표준 100만 감소 → 15% 구간 15만원
const noKidLimit = E.cardDeduction(60e6, { debit: 40e6 }, 0, R), twoKid = E.cardDeduction(60e6, { debit: 40e6 }, 2, R);
eq('briefing Δ 6천', twoKid.deduction - noKidLimit.deduction, 1000000);
const hi0 = E.cardDeduction(100e6, { debit: 60e6 }, 0, R), hi2 = E.cardDeduction(100e6, { debit: 60e6 }, 2, R);
eq('briefing Δ 1억', hi2.deduction - hi0.deduction, 500000);
eq('한부모 미체크면 없음', E.computePerson({ gross: 40e6, self: {}, dependents: [{ relation: 'child', birthYear: 2012 }] }, R).personal.total, 3000000);
eq('한부모 체크', E.computePerson({ gross: 40e6, self: { singleParent: true }, dependents: [{ relation: 'child', birthYear: 2012 }] }, R).personal.total, 4000000);
eq('부녀자', E.computePerson({ gross: 40e6, self: { female: true, hasSpouse: true } }, R).personal.total, 2000000);
eq('부녀자 소득초과', E.computePerson({ gross: 50e6, self: { female: true, hasSpouse: true } }, R).personal.total, 1500000);

// 칸별 공제 안내 / 카드 결론 (fieldGuides / cardAdvice)
eq('man 만원', E.man(39166667), '3,916.7만원'); eq('man 억', E.man(120000000), '1억 2,000만원'); eq('man 소액', E.man(49500), '49,500원');
const kidsDeps = [{ relation: 'child', birthYear: 2015 }, { relation: 'child', birthYear: 2020 }];
const st = (gross, card) => ({ gross, self: {}, dependents: kidsDeps, card, pension: {}, housing: {}, donation: {}, rent: {}, spouse: {} });
const check = (name, gross, card, key, test, want) => {
  const kids = E.computePerson(st(gross, card), R).childCardCount;
  const need = E.extraSpendUntil(gross, card, kids, key, test, R);
  eq(name + ' 추가액', need, want);
  if (need) {   // 안내한 만큼 쓰면 꽉 차고, 1만원 덜 쓰면 안 찬다
    const at = x => E.cardDeduction(gross, Object.assign({}, card, { [key]: (card[key] || 0) + x }), kids, R);
    eq(name + ' 꽉 참', test(at(need)), true); eq(name + ' 1만원 덜', test(at(need - 10000)), false);
  }
};
const full = r => r.baseDed >= r.baseLimit;
// 사례 1: 총급여 1억5천, 자녀 2, 신용카드 2,000만 → 문턱 3,750만까지 1,750만 + 체크 1,000만 = 2,750만
check('1.5억 체크', 150e6, { credit: 20e6 }, 'debit', full, 27500000);
const A1 = E.cardAdvice(st(150e6, { credit: 20e6 }), R);
eq('1.5억 신용 최대', A1[0].startsWith('신용카드는 3,750만원(총급여 25%)까지만'), true);
eq('1.5억 체크 더', A1[1].includes('체크카드·현금영수증으로 2,750만원 더 쓰면 기본한도 300만원이 꽉 차요'), true);
eq('1.5억 문턱 남음', A1[1].includes('이 중 1,750만원(문턱까지)은 신용카드로'), true);
eq('1.5억 추가한도', A1[2].includes('전통시장·대중교통으로 500만원 더 쓰면 추가한도 200만원'), true);
// 사례 2: 5천만, 자녀 2, 신용 1,500 + 체크 500 + 문화 30 + 시장 50 + 교통 70
const card2 = { credit: 15e6, debit: 5e6, culture: 3e5, market: 5e5, transit: 7e5 };
check('5천 체크', 50e6, card2, 'debit', full, 5190000);
const A2 = E.cardAdvice(st(50e6, card2), R);
eq('5천 신용 초과 안내', A2[1].includes('신용카드는 이미 문턱보다 250만원 더 썼으니'), true);
eq('5천 추가한도 조사', A2[2].includes('전통시장·대중교통·문화로 750만원'), true);
// 사례 3: 기본한도 이미 꽉 참 (5천만, 신용 1,250 + 체크 2,000)
const A3 = E.cardAdvice(st(50e6, { credit: 12.5e6, debit: 20e6 }), R);
eq('꽉 참 안내', A3[1].includes('기본한도 400만원이 다 찼어요'), true);
eq('꽉 참 후 시장', A3[2].includes('750만원 더 쓰면 추가한도 300만원'), true);
eq('총급여 없음', E.cardAdvice(st(0, {}), R).length, 1);
// 칸 바로 아래 목표 (fieldGuides)
const F1 = E.fieldGuides(st(150e6, { credit: 20e6 }), R);
eq('칸 신용 최대', F1['card.credit'].goal, '신용카드 최대 3,750만원\n→ 1,750만원 더 써도 됨');
eq('칸 체크 최대', F1['card.debit'].goal, '체크카드·현금영수증 최대 2,750만원');
eq('칸 체크 신용 몫', F1['card.debit'].note.includes('이 중 1,750만원은 신용카드로'), true);
const F1b = E.fieldGuides(st(150e6, { credit: 20e6, debit: 10e6 }), R);
eq('칸 체크 입력 후', F1b['card.debit'].goal, '체크카드·현금영수증 최대 2,750만원\n→ 1,750만원 더 쓰면 꽉 참');
eq('칸 체크 더', F1b['card.debit'].note.startsWith('기본한도 300만원 기준. 세금 115.5만원 줄어요'), true);
const F1c = E.fieldGuides(st(150e6, { credit: 40e6 }), R);
eq('칸 신용 초과', F1c['card.credit'].goal, '신용카드 최대 3,750만원\n→ 250만원 넘게 씀');
const F3 = E.fieldGuides(st(50e6, { credit: 12.5e6, debit: 20e6 }), R);
eq('칸 체크 꽉 참', F3['card.debit'].goal.startsWith('기본한도 꽉 참'), true);
eq('칸 시장 최대', F3['card.market'].goal, '전통시장 최대 750만원');
eq('칸 시장 계산식', F3['card.market'].note.startsWith('추가한도 300만원 ÷ 40% = 750만원.'), true);
// 기본한도가 덜 찬 경우: 기본 채우는 돈 + 추가한도 ÷ 40%, 그만큼 쓰면 실제로 한도가 꽉 차야 한다
const cM = { credit: 30e6, debit: 10e6 };
const F4 = E.fieldGuides(st(150e6, cM), R);
eq('칸 시장 기본 덜 참', F4['card.market'].goal, '전통시장 최대 1,063만원');
eq('칸 시장 계산식 2', F4['card.market'].note.startsWith('기본한도 채우는 데 563만원 + 추가한도 200만원 ÷ 40% = 500만원.'), true);
const kM = st(150e6, cM).dependents.filter(d => d.relation === 'child').length;
const fM = E.cardDeduction(150e6, Object.assign({}, cM, { market: 10.63e6 }), kM, R);
eq('칸 시장 그만큼 쓰면 꽉 참', fM.deduction >= fM.baseLimit + fM.extraLimit, true);
const F5 = E.fieldGuides(st(50e6, { credit: 12.5e6, debit: 20e6 }), R);
eq('칸 문화 계산식', F5['card.culture'].note.startsWith('추가한도 300만원 ÷ 30% = 1,000만원.'), true);
const P1 = E.fieldGuides(Object.assign(st(50e6, {}), { pension: { saving: 3e6 } }), R);
eq('칸 연금저축 최대', P1['pension.saving'].goal, '연금저축은 최대 600만원까지\n→ 300만원 더 넣으면 꽉 참');
eq('칸 IRP 최대', P1['pension.irp'].goal, 'IRP는 최대 600만원까지');
eq('칸 9천 월세', E.fieldGuides(st(90e6, {}), R)['rent.amount'].goal.includes('초과라'), true);
// 각 칸의 '세금 X 줄어요'는 실제로 그만큼 넣고 다시 계산한 차이와 같아야 한다
const base1 = Object.assign(st(50e6, {}), { pension: { saving: 3e6 } });
const tax = s => E.computeCouple(s, null, R).me.totalTax;
const gainIrp = tax(base1) - tax(Object.assign({}, base1, { pension: { saving: 3e6, irp: 6e6 } }));
eq('칸 IRP 절세액 일치', P1['pension.irp'].note.includes(`세금 ${E.man(gainIrp)} 줄어요`), true);
console.log(fail ? `\n${fail} FAILED` : '\nALL PASS');
