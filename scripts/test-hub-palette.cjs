const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { runInNewContext } = require('node:vm');
const { standard, swatches, validLook, luminance, frameColors } = require('../dist/hub/palette');

assert.ok(validLook(JSON.parse(JSON.stringify(standard))));
for (const value of [null, undefined, [], {}, 'red', 0]) assert.equal(validLook(value), false);
for (const [key, values] of Object.entries({
  color: ['#fff', '#fffffff', '#ff00gg', '#000000;opacity:0', '#eeeeee\n', null],
  size: [13, 15.2, 21, Infinity, '16'],
  radius: [-1, 3, 25, 10.1],
  opacity: [69, 101, NaN, '92%'],
})) {
  for (const value of values) assert.equal(validLook({ ...standard, [key]: value }), false);
}
const colors = [...swatches.map(([, color]) => color), '#ffdd11'];
for (let i = 0; i < 512; i++) {
  colors.push('#' + [0, 3, 6].map(n =>
    Math.round(((i >> n) & 7) * 255 / 7).toString(16).padStart(2, '0')).join(''));
}
const contrast = (lighter, darker) => (luminance(lighter) + .05) / (luminance(darker) + .05);
for (const color of colors) {
  const { light, dark, solid } = frameColors({ ...standard, color });
  assert.ok(contrast('#edf0f5', light) >= 4.5, color + ' day');
  assert.ok(contrast(dark, '#292f38') >= 4.5, color + ' night');
  assert.ok(contrast('#ffffff', solid) >= 4.5, color + ' button');
}

// Check that only the containing window may set a frame's visual variables.
let receive;
const parent = {}, vars = new Map();
runInNewContext(readFileSync('ui/hub/workbench/palette.js', 'utf8'), {
  window: { parent, addEventListener: (name, callback) => { if (name === 'message') receive = callback; } },
  document: { documentElement: { style: { setProperty: (name, value) => vars.set(name, value) } } },
});
const data = { type: 'hub-palette', ...frameColors(standard) };
receive({ source: {}, data });
receive({ source: parent, data: { ...data, size: 0 } });
receive({ source: parent, data: { ...data, solid: 'var(--unsafe)' } });
assert.equal(vars.size, 0);
receive({ source: parent, data });
assert.equal(vars.size, 5);
assert.equal(vars.get('--button'), data.solid);
assert.equal(vars.get('--font-base'), '16px');
console.log('PASS palette validation, frame scope and contrast for', colors.length, 'colors');
