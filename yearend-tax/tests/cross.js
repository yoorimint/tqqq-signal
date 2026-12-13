const E = require('./load.js'); const R = E.TAX_RULES;
const show = (n, p) => { const r = E.computePerson(p, R); const x = r.result;
  console.log(n, { social: r.social, card: r.card.deduction, taxBase: x.taxBase, calcTax: x.calcTax, credits: Object.fromEntries(Object.entries(x.credits).filter(e => e[1])), decided: x.decided, refund: r.refund, method: x.method }); return r; };
const h = show('남편(명세 6000만)', { gross: 60e6, prepaid: 2400000, self: { hasSpouse: true },
  dependents: [{ relation: 'child', birthYear: 2012, eduType: 'school', education: 3e6 }, { relation: 'child', birthYear: 2015, eduType: 'school', education: 3e6 }],
  card: { credit: 18e6, debit: 6e6 + 1.2e6, market: 0.6e6, transit: 0.8e6 }, pension: { saving: 3e6 }, insuranceGeneral: 720000 });
const w = show('아내(명세 4000만)', { gross: 40e6, prepaid: 900000, self: { female: false, hasSpouse: true },
  card: { credit: 12e6, debit: 5e6, market: 0.4e6, transit: 0.6e6 }, insuranceGeneral: 600000, selfMedical: 3e6 });
console.log('expected: 남편 taxBase 33,749,572 calc 3,802,435 decided 1,246,035 / 아내 taxBase 21,163,068 calc 1,914,460 decided 888,460');
