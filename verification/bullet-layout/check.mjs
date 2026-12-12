import assert from 'node:assert/strict';
import { bulletContent, changeBulletLevel, remapBulletParents, validBulletParents } from '../../bullets.js';

// Reference state: explicit parent identities, not text positions or inferred padding.
const ids = ['A', 'B', 'C', 'D', 'E'];
const raw = { A: '- A', B: '    - B', C: ' • C', D: 'plain D', E: '- E' };
const bullet = id => id !== 'D';
const body = rows => rows.map(id => raw[id]).join('\n');

function reference(rows, requested) {
  const accepted = new Map();
  let current = null;
  for (const id of rows) {
    if (!bullet(id)) current = null;
    else if (current !== null && current === requested.get(id)) accepted.set(id, current);
    else current = id;
  }
  return accepted;
}

function lower(rows, parents, index) {
  const id = rows[index];
  const previous = rows[index - 1];
  const links = new Map(parents);
  if (previous !== undefined && bullet(id) && bullet(previous)
      && !links.has(id) && ![...links.values()].includes(id)) {
    links.set(id, links.get(previous) ?? previous);
  }
  return reference(rows, links);
}

function raise(rows, parents, index) {
  const links = new Map(parents);
  links.delete(rows[index]);
  return reference(rows, links);
}

function indices(rows, parents) {
  return rows.flatMap((id, i) => parents.has(id) ? [[i, rows.indexOf(parents.get(id))]] : []);
}

function assertPolicy(rows, got, expected, label) {
  assert.deepEqual(got, indices(rows, expected), label);
  assert.deepEqual(validBulletParents(body(rows), got), got, 'canonical projection is idempotent');
  for (const [child, parent] of got) {
    assert.ok(parent >= 0 && parent < child);
    assert.ok(!got.some(([row]) => row === parent), 'no grandchild');
    assert.ok(bullet(rows[parent]) && bullet(rows[child]));
  }
}

const queue = [{ rows: [], parents: new Map() }];
const keys = new Set(['[[],[]]']);
function record(rows, parents) {
  const key = JSON.stringify([rows, indices(rows, parents)]);
  if (!keys.has(key)) {
    keys.add(key);
    queue.push({ rows, parents });
  }
}
let transitions = 0;
for (let i = 0; i < queue.length; i++) {
  const { rows, parents } = queue[i];
  const input = body(rows);
  const links = indices(rows, parents);
  const check = (next, got, expected, desc) => {
    transitions++;
    assertPolicy(next, got, expected, desc);
    record(next, expected);
  };
  for (let j = 0; j < rows.length; j++) {
    check(rows, changeBulletLevel(input, links, j, true), lower(rows, parents, j), 'indent');
    check(rows, changeBulletLevel(input, links, j, false), raise(rows, parents, j), 'outdent');
    const next = rows.filter((_, k) => k !== j);
    const at = rows.slice(0, j).reduce((n, id) => n + raw[id].length + 1, 0);
    const start = j === rows.length - 1 && j > 0 ? at - 1 : at;
    const end = at + raw[rows[j]].length + (j < rows.length - 1 ? 1 : 0);
    check(next, remapBulletParents(input, body(next), links, { start, end, type: 'deleteContentBackward' }),
      reference(next, parents), 'delete (no adopted orphan)');
  }
  for (const id of ids.filter(id => !rows.includes(id))) for (let j = 0; j <= rows.length; j++) {
    const next = rows.toSpliced(j, 0, id);
    const at = j === rows.length ? input.length : rows.slice(0, j).reduce((n, row) => n + raw[row].length + 1, 0);
    check(next, remapBulletParents(input, body(next), links, { start: at, end: at, type: 'insertFromPaste' }),
      reference(next, parents), 'insert (no inferred hierarchy)');
  }
}
const controls = [
  () => assertPolicy(['A', 'B'], [[1, 0]], new Map(), 'whitespace implies hierarchy'),
  () => assertPolicy(['A', 'C'], [[1, 0]], new Map(), 'adopt orphan after deleting B'),
  () => assertPolicy(['A', 'B', 'C'], [[1, 0], [2, 1]], new Map([['B', 'A'], ['C', 'A']]), 'grandchild'),
  () => assertPolicy(['A', 'D', 'C'], [[2, 0]], new Map(), 'cross prose paragraph'),
  () => assertPolicy(['A', 'B'], [], new Map([['B', 'A']]), 'drop intentional child'),
];
for (const bad of controls) assert.throws(bad, { name: 'AssertionError' });
console.log(`${keys.size} reachable states, ${transitions} transitions, ${controls.length} invalid controls rejected`);

// Keep preview opt-out narrow: the branch being published must be disabled,
// without disabling main or using global deployment rules.
const { readFileSync } = await import('node:fs');
const config = JSON.parse(readFileSync(new URL('../../vercel.json', import.meta.url), 'utf8'));
const previewBranch = 'fix/consistent-cv-indentation-20261212';
function previewPolicy(value) {
  const rules = value.git?.deploymentEnabled;
  assert.equal(rules?.[previewBranch], false);
  for (const [pattern, enabled] of Object.entries(rules)) {
    assert.ok(!/[*?\[\]{}()!]/u.test(pattern), 'no overlapping glob rules');
    assert.ok(enabled === false ? pattern !== 'main' : pattern !== previewBranch);
  }
}
previewPolicy(config);
for (const [key, value] of [[previewBranch, true], ['*', true], ['main', false]]) {
  const weakened = structuredClone(config);
  weakened.git.deploymentEnabled[key] = value;
  assert.throws(() => previewPolicy(weakened), { name: 'AssertionError' });
}

const { measurableOffset } = await import('../../tests/preview-offset.mjs');
let samples = 0;
for (const width of [0, 24]) for (const pageWidth of [0, 180]) {
  for (const label of ['Previous', 'Stale']) for (const left of [0, 17, NaN]) {
    const input = { width, pageWidth, label, expected: 'Previous', left, pageLeft: 0 };
    const usable = width > 0 && pageWidth > 0 && label === 'Previous' && !Number.isNaN(left);
    assert.equal(measurableOffset(input), usable ? left : null);
    samples++;
  }
}
for (const invalid of [
  { width: 0, pageWidth: 0, label: 'Previous', expected: 'Previous', left: 0, pageLeft: 0 },
  { width: 24, pageWidth: 180, label: 'Stale', expected: 'Previous', left: 17, pageLeft: 0 },
]) {
  assert.throws(() => assert.equal(invalid.left - invalid.pageLeft, measurableOffset(invalid)), assert.AssertionError);
}
console.log(`${samples} layout samples verified; zero-size and stale-label controls rejected`);

let formatCases = 0;
for (const text of ['- Previous\n- Parent\n- Child', '- Previous\n    • Parent\n  - Child']) {
  const links = [[2, 1]];
  for (const label of ['Parent', 'Child']) {
    const start = text.indexOf(label);
    const end = start + label.length;
    const format = { start, end, type: 'formatBold' };
    const splice = value => text.slice(0, start) + value + text.slice(end);
    assert.deepEqual(remapBulletParents(text, splice(`**${label}**`), links, format), links);
    assert.deepEqual(remapBulletParents(text, splice('**Replacement**'), links, format), []);
    assert.deepEqual(remapBulletParents(text, splice(`**${label}**`), links, { ...format, type: 'insertText' }), []);
    assert.deepEqual(remapBulletParents(text, splice(''), links, { ...format, type: 'deleteContentBackward' }), []);
    formatCases += 4;
  }
}
console.log(`${formatCases} format/replacement cases checked`);


const horizontal = ['\t', ' ', '\u00a0', '\u1680', ...Array.from({ length: 11 }, (_, i) =>
  String.fromCodePoint(0x2000 + i)), '\u202f', '\u205f', '\u3000'];
const boundary = ['', '\n', '\r', '\v', '\f', '\u0085', '\u2028', '\u2029', '\u200b'];
let separatorCases = 0;
for (const marker of ['-', '•']) for (const indent of ['', '\u2007', '\t']) {
  for (const separator of [...horizontal, ...boundary]) {
    const content = indent + marker + separator + 'Child';
    const allowed = horizontal.includes(separator);
    assert.equal(bulletContent(content), allowed ? 'Child' : null);
    const body = '- Parent\n' + content;
    if (!/[\r\n]/u.test(separator)) {
      assert.deepEqual(validBulletParents(body, []), []);
      assert.deepEqual(changeBulletLevel(body, [], 1, true), allowed ? [[1, 0]] : []);
    }
    separatorCases++;
  }
}
// Both shortcuts would incorrectly change the accepted language.
assert.throws(() => assert.equal(/^[ \t]*[-•][ \t]+(.+)$/u.test('-\u00a0Child'), true), assert.AssertionError);
assert.throws(() => assert.equal(/^\s*[-•]\s+(.+)$/u.test('-\nChild'), false), assert.AssertionError);
console.log(separatorCases + ' separator cases; ASCII-only and newline-accepting controls rejected');
