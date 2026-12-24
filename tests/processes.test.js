const assert = require('node:assert/strict');
const { machineTest } = require('./helpers');

const file = (path, ...lines) => `write("${path}", ${JSON.stringify(lines.join('\n'))})`;
const screen = (machine) => machine.page.locator('#output').textContent();
const TICKER = file('t', 'while 1 == 1 {', 'wait(20)', 'print("tick")', '}');

machineTest('a process goes on after the line, and can be listed and killed', async (machine) => {
  await machine.run(TICKER);
  assert.equal(await machine.run('set p = async run("t")'), 'process 1');
  assert.equal(await machine.run('ps()'), '1 t');
  await machine.page.waitForFunction(() => /tick\n(.*\n)*tick/.test(output.textContent));
  assert.doesNotMatch(await machine.run('kill(p)', 'ps()'), /1 t/);
  await machine.page.evaluate(() => clearScreen());
  await machine.page.waitForTimeout(100);
  assert.equal(await screen(machine), '');
  assert.match(await machine.run('kill(p)'), /no such process: process 1/);
});

machineTest('await gives the result of a process, or says it was killed', async (machine) => {
  await machine.run(file('p', 'wait(20)', 'return args[0] + 1'));
  assert.equal(await machine.run('set p = async run("p", 1)', 'print(await p)'), 'process 1\n2');
  await machine.run(TICKER, 'set q = async run("t")', 'kill(2)');
  assert.match(await machine.run('await q'), /error: process 2 was killed/);
});

machineTest('functions and programs in bin can be processes', async (machine) => {
  await machine.run('function late(x) {', 'wait(10)', 'print(x)', '}');
  assert.equal(await machine.run('set a = async late("f")', 'set b = async greet("g")', 'await [a, b]'),
    'process 1\nHello g\nprocess 2\nf\n, 1');
});

machineTest('a process reports its errors', async (machine) => {
  await machine.run(file('bad', 'wait(10)', 'print(nothing)'), 'async run("bad")');
  await machine.waitFor('process 1: error in bad, line 2: no variable called nothing');
});

machineTest('a process has its own folder and colors, and cannot ask', async (machine) => {
  await machine.run(file('p', 'cd("/system")', 'foreground("red")', 'wait(30)', 'ask()'));
  await machine.run('set p = async run("p")');
  assert.equal(await machine.page.evaluate(() => promptText()), '/home> ');
  assert.equal(await machine.page.locator('#prompt').evaluate((el) => el.style.color), '');
  await machine.waitFor('a background process cannot ask');
});

machineTest('Stop ends the program at the prompt and not the processes', async (machine) => {
  await machine.run(TICKER, 'set p = async run("t")');
  await machine.type('wait(60000)');
  await machine.page.keyboard.press('Escape');
  await machine.waitFor('Stopped.');
  assert.match(await machine.run('ps()'), /1 t/);
  await machine.run('reset()');
  assert.doesNotMatch(await machine.run('ps()'), /1 t/);
});
