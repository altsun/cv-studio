import assert from 'node:assert/strict';
import { matchingSectionIndices, planSectionMove } from '../../model.js';

function verify(planner) {
  let cases = 0;
  for (let n = 0; n <= 7; n++) {
    for (let from = -1; from <= n; from++) {
      for (let to = -1; to <= n; to++) {
        for (let mask = 0; mask < 2 ** n; mask++) {
          const expanded = Array.from({ length: n }, (_, i) => i).filter(i => mask & (1 << i));
          const prior = [...expanded];
          const actual = planner(n, from, to, expanded);
          assert.deepEqual(expanded, prior, 'planner mutated its input');
          if (from < 0 || to < 0 || from >= n || to >= n || from === to) {
            assert.equal(actual, null);
          } else {
            const location = i => {
              if (i === from) return to;
              if (from < i && i <= to) return i - 1;
              if (to <= i && i < from) return i + 1;
              return i;
            };
            assert.equal(actual.order.length, n);
            for (let source = 0; source < n; source++) assert.equal(actual.order[location(source)], source);
            const expectedOpen = [...new Set([...prior, from].map(location))].sort((a, b) => a - b);
            assert.deepEqual(actual.opened, expectedOpen);
          }
          cases++;
        }
      }
    }
  }
  assert.deepEqual(matchingSectionIndices(['Kinh nghiệm', 'Dự án', 'Dự án', 'Đào tạo'], ' du an '), [1, 2]);
  assert.deepEqual(matchingSectionIndices(['Đào tạo', 'Projects'], 'dao tao'), [0]);
  return cases;
}

console.log('Move states verified:', verify(planSectionMove));
for (const [label, breakPlan] of [
  ['move lands one slot early', plan => ({ ...plan, order: [...plan.order.slice(1), plan.order[0]] })],
  ['expanded sections lost', plan => ({ ...plan, opened: [] })],
]) {
  assert.throws(() => verify((...args) => {
    const plan = planSectionMove(...args);
    return plan && breakPlan(plan);
  }), { name: 'AssertionError' });
  console.log('Rejected control:', label);
}
