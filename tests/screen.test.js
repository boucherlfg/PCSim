const assert = require('node:assert/strict');
const { machineTest } = require('./helpers');

// Runs lines on an empty console and returns everything left on it.
async function shows(machine, ...lines) {
  await machine.run(...lines.slice(0, -1));
  return machine.run(lines.at(-1));
}

machineTest('cursor() places text, and writes over what is there', async (machine) => {
  assert.equal(await shows(machine,
    'function draw() {', 'clear()', 'cursor(2, 1)', 'print("abc")', 'cursor(3, 1)', 'print("X")',
    'cursor(0, 0)', 'print("top")', '}', 'draw()'),
  'top\n  aXc');
});

machineTest('after a program, typing continues below what it drew', async (machine) => {
  await machine.type('clear()');
  await machine.type('for i in [1..1] {');
  await machine.type('cursor(0, 5)');
  await machine.type('print("low")');
  await machine.type('cursor(0, 0)');
  await machine.type('}');
  await machine.type('1 + 1');
  await machine.waitFor('/home> 1 + 1\n2');
  const text = await machine.page.textContent('#output');
  assert.ok(text.indexOf('low') < text.indexOf('/home> 1 + 1'), text);
});

machineTest('colors apply to new text, and clear() paints the console', async (machine) => {
  const { page } = machine;
  const background = () => page.evaluate(() => getComputedStyle(document.body).backgroundColor);
  await machine.type('foreground("red")');
  await machine.type('background("blue")');
  await machine.type('print("painted")');
  const style = await page.locator('#output span span', { hasText: /^painted$/ })
    .evaluate((span) => [span.style.color, span.style.backgroundColor]);
  assert.deepEqual(style, ['red', 'blue']);
  assert.equal(await background(), 'rgb(0, 0, 0)');

  await machine.type('clear()');
  assert.equal(await background(), 'rgb(0, 0, 255)');
  await machine.type('resetColor()');
  await machine.type('clear()');
  assert.equal(await background(), 'rgb(0, 0, 0)');
});

machineTest('bad positions and colors are errors', async (machine) => {
  assert.match(await machine.run('cursor(0 - 1, 0)'), /^error: use cursor/);
  assert.match(await machine.run('foreground("sparkly")'), /^error: not a color: sparkly/);
});

machineTest('angle brackets are shown as text', async (machine) => {
  assert.equal(await machine.run('print("<b>no</b>")'), '<b>no</b>');
});

machineTest('put() stays on the line, and print() ends it', async (machine) => {
  assert.equal(await shows(machine,
    'function f() {', 'put("a")', 'put("b", "c")', 'print("!")', 'put("x\\ny")', 'print("z")', '}',
    'f()'),
  'ab c!\nx\nyz');
});

machineTest('an error after put() starts on a new line', async (machine) => {
  assert.equal(await shows(machine, 'function f() {', 'put("half")', 'nope', '}', 'f()'),
    'half\nerror on line 3: no variable called nope (text needs quotes: "nope")\n  nope');
});

machineTest('the line being typed uses the new colors, without repainting the page', async (machine) => {
  const { page } = machine;
  await machine.type('foreground("red")');
  await machine.type('background("blue")');
  await page.keyboard.type('abc');
  const style = await page.locator('#typed')
    .evaluate((span) => [span.style.color, span.style.backgroundColor]);
  assert.deepEqual(style, ['red', 'blue']);
  assert.equal(await page.evaluate(() => getComputedStyle(document.body).backgroundColor),
    'rgb(0, 0, 0)');
});

machineTest('each color is set on its own and can be read back', async (machine) => {
  assert.equal(await machine.run(
    'background("blue")', 'foreground("red")', 'print(foreground(), background())',
  ), 'red blue');
  assert.equal(await machine.run('foreground("lime")', 'background()'), 'blue');
  assert.equal(await machine.run('resetColor()', 'print(foreground() + background() + "-")'), '-');
});
