const assert = require('node:assert/strict');
const { machineTest, devices } = require('./helpers');

machineTest('wait() pauses between lines', async (machine) => {
  const start = Date.now();
  assert.equal(await machine.run('function f() {', 'print(1)', 'wait(300)', 'print(2)', '}', 'f()'),
    '1\n2');
  assert.ok(Date.now() - start >= 300);
});

machineTest('the screen updates while a program waits', async (machine) => {
  await machine.type('function f() {');
  await machine.type('print("first")');
  await machine.type('wait(1500)');
  await machine.type('print("second")');
  await machine.type('}');
  await machine.type('f()');
  await machine.waitFor('\nfirst\n');
  assert.ok(!(await machine.page.textContent('#output')).includes('\nsecond\n'));
  await machine.waitFor('\nsecond\n');
});

// An endless animation: it only ends when it is stopped.
async function startForever(machine) {
  await machine.type('set n = 0');
  await machine.type('while 1 == 1 {');
  await machine.type('set n = n + 1');
  await machine.type('wait(0)');
  await machine.type('}');
  await machine.page.waitForSelector('#stop', { state: 'visible' });
}

for (const [how, stop] of [
  ['the Stop button', (page) => page.click('#stop')],
  ['Escape', (page) => page.keyboard.press('Escape')],
  ['Ctrl+C', (page) => page.keyboard.press('Control+c')],
]) {
  machineTest(how + ' ends an endless loop that waits', async (machine) => {
    await startForever(machine);
    await stop(machine.page);
    await machine.waitFor('Stopped.');
    assert.equal(await machine.page.isVisible('#stop'), false);
    assert.match(await machine.run('n'), /^\d+$/);
  });
}

machineTest('Stop works by touch on a phone', async (machine) => {
  await startForever(machine);
  await machine.page.tap('#stop');
  await machine.waitFor('Stopped.');
}, devices['Pixel 7']);

machineTest('a loop that waits may run more than 10000 lines', async (machine) => {
  await machine.page.evaluate(() => { window.setTimeout = (done) => queueMicrotask(done); });
  assert.equal(await machine.run(
    'set n = 0', 'while n < 6000 {', 'set n = n + 1', 'wait(1)', '}', 'n',
  ), '0\n6000');
});

machineTest('a line typed during a program is kept, not run', async (machine) => {
  await machine.type('wait(800)');
  await machine.type('print("later")');
  await machine.page.waitForSelector('#stop', { state: 'hidden' });
  assert.equal(await machine.page.textContent('#typed'), 'print("later")');
  await machine.page.keyboard.press('Enter');
  await machine.waitFor('\nlater\n');
});

machineTest('bad waits are errors', async (machine) => {
  assert.match(await machine.run('wait(0 - 1)'), /^error: use wait/);
  assert.match(await machine.run('wait("soon")'), /^error: use wait/);
});
