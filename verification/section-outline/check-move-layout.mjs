import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const css = readFileSync(new URL('../../style.css', import.meta.url), 'utf8');
function rule(selector) {
  const line = css.split('\n').find(line => line.startsWith(selector + '{'));
  assert.ok(line, selector);
  return Object.fromEntries(line.slice(selector.length + 1, line.indexOf('}')).split(';')
    .filter(Boolean).map(decl => decl.split(':').map(part => part.trim())));
}
const panel = rule('.outline-move-panel:not(:empty)');
const label = rule('.outline-move-panel label');
const select = rule('.outline-move-panel select');
const framed = rule('input,textarea,select');
assert.equal(rule('*')['box-sizing'], 'border-box');
assert.equal(framed.width, '100%');
assert.equal(panel.display, 'grid');
assert.equal(rule('label').display, 'grid');
const frame = 2 * (Number.parseInt(panel.padding) + Number.parseInt(panel.border));
const selectFrame = 2 * (Number.parseInt(framed.padding.split(' ')[1]) + Number.parseInt(framed.border));
assert.ok(frame > 0 && selectFrame > 0);

const boundedTrack = declarations =>
  declarations['grid-template-columns'] === 'minmax(0,1fr)' && declarations['min-width'] === '0';
const constraints = {
  panel: boundedTrack(panel),
  label: boundedTrack(label),
  wraps: label['overflow-wrap'] === 'anywhere',
  select: select['min-width'] === '0' && select['max-width'] === '100%',
};

// One-column grid abstraction. Treat intrinsic text widths as independent
// inputs, not as string lengths or assumptions about the installed font.
function fits(available, title, option, c) {
  const panelBox = c.panel ? available : Math.max(available, frame + title, frame + option);
  const inner = panelBox - frame;
  const labelBox = c.label ? inner : Math.max(inner, title, option);
  const text = c.wraps ? Math.min(title, labelBox) : title;
  const control = c.select ? labelBox : Math.max(labelBox, option);
  return panelBox <= available && labelBox <= inner && text <= labelBox && control <= inner;
}

let states = 0;
for (let available = frame + selectFrame; available <= 900; available++) {
  const inner = available - frame;
  const widths = [0, 1, inner - 1, inner, inner + 1, 1024, 4096];
  for (const title of widths) {
    for (const option of widths) {
      assert.ok(fits(available, title, option, constraints), JSON.stringify({ available, title, option, constraints }));
      states++;
    }
  }
}
for (const removed of Object.keys(constraints)) {
  assert.equal(fits(284, 4096, 4096, { ...constraints, [removed]: false }), false, removed);
}
console.log(`${states} width states fit; four omitted-constraint controls rejected.`);
