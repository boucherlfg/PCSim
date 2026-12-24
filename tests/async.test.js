const assert = require('node:assert/strict');
const { machineTest } = require('./helpers');

const COUNT = ['async function count(name, pause) {', 'for i in [1..3] {', 'wait(pause)',
  'print(name + i)', '}', 'return name + " done"', '}'];

// Defines the functions, then returns what the last line prints.
async function after(machine, setup, last) {
  await machine.run(...setup);
  return machine.run(last);
}

machineTest('async functions run at the same time', async (machine) => {
  await machine.run(...COUNT);
  assert.equal(await after(machine, ['function main() {', 'set a = count("a", 100)',
    'set b = count("b", 140)', 'print(await [a, b])', '}'], 'main()'),
  'a1\nb1\na2\nb2\na3\nb3\na done, b done');
});

machineTest('a task runs at once until it pauses', async (machine) => {
  assert.equal(await after(machine, ['async function f() {', 'print(1)', 'wait(20)', 'print(3)',
    'return 4', '}', 'function main() {', 'set t = f()', 'print(2)', 'print(await t)', '}'], 'main()'),
  '1\n2\n3\n4');
});

machineTest('each task keeps its own variables', async (machine) => {
  assert.equal(await after(machine, ['async function f(x) {', 'set mine = x', 'wait(20)',
    'print(x, mine)', '}', 'function main() {', 'f("a")', 'f("b")', '}'], 'main()'),
  'a a\nb b');
});

machineTest('the program ends after tasks nothing waits for', async (machine) => {
  await machine.run(...COUNT);
  assert.equal(await machine.run('count("x", 10)'), 'task\nx1\nx2\nx3');
});

machineTest('async lambdas, and await in a sum', async (machine) => {
  assert.equal(await machine.run(
    'set double = async (x) => x * 2', 'await double(4) + 1', 'set f = async x => {',
    'wait(10)', 'return x', '}', 'print(await f("late"))', 'await 5',
  ), 'async (x) => x * 2\n9\nlate\n5');
});

machineTest('await passes on the error of a task', async (machine) => {
  assert.match(await after(machine, ['async function f() {', 'wait(10)', 'nope', '}',
    'function main() {', 'await f()', 'print("not reached")', '}'], 'main()'),
  /^error on line 3: no variable called nope.*\n  nope$/);
});

machineTest('an error in a task nothing waits for is still reported', async (machine) => {
  assert.match(await after(machine, ['async function f() {', 'wait(10)', 'nope', '}',
    'function main() {', 'f()', 'print("on")', '}'], 'main()'),
  /^on\nerror on line 3: no variable called nope/);
});

machineTest('Stop ends every task', async (machine) => {
  for (const line of ['async function f() {', 'while 1 == 1 {', 'wait(10)', '}', '}',
    'function main() {', 'set a = f()', 'f()', 'await a', '}', 'main()']) {
    await machine.type(line);
  }
  await machine.page.click('#stop');
  await machine.waitFor('Stopped.');
  await machine.page.waitForSelector('#stop', { state: 'hidden' });
  const text = await machine.page.textContent('#output');
  assert.equal(text.match(/Stopped\./g).length, 1);
  assert.equal(await machine.run('1 + 1'), '2');
});

machineTest('tasks ask their questions one after the other', async (machine) => {
  for (const line of ['async function f(q) {', 'print(q, ask(q))', '}',
    'function main() {', 'f("one?")', 'f("two?")', '}', 'main()']) {
    await machine.type(line);
  }
  await machine.type('x');
  await machine.waitFor('one? x');
  await machine.type('y');
  await machine.waitFor('two? y');
});
