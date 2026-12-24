const assert = require('node:assert/strict');
const { machineTest } = require('./helpers');

// Each case is: the lines typed, and everything they should print.
function prints(name, lines, expected) {
  machineTest(name, async (machine) => {
    assert.equal(await machine.run(...lines), expected);
  });
}

prints('sums follow the order of operations',
  ['1 + 2 * 3', '(1 + 2) * 3', '-(2 - 5) * 2', '7 / 2'],
  '7\n9\n6\n3.5');

prints('text and variables',
  ['set name = "Bob"', 'set n = 2', '"Hi " + name', 'n + 1', 'print(name, n, "n")'],
  'Bob\n2\nHi Bob\n3\nBob 2 n');

prints('escapes and both kinds of quote',
  [String.raw`print("say \"hi\"")`, String.raw`print('it\'s')`, String.raw`print("a\nb")`,
    String.raw`print("c:\dir \\n")`],
  'say "hi"\nit\'s\na\nb\nc:\\dir \\n');

prints('comments, but not inside quotes',
  ['# nothing', 'print("#1") # one', 'if 1 == 1 { # open', 'print(2)', '} # close'],
  '#1\n2');

prints('mistakes are reported',
  ['nope', 'set x = $y', 'set x 5', 'print(', 'echo "hi"', '"x" * 2'],
  [
    'error: no variable called nope (text needs quotes: "nope")',
    'error: variables are written without $',
    'error: use set <name> = <value>',
    'error: cannot read: print(',
    'error: write it as a function: print(...)',
    'error: not a number: x',
  ].join('\n'));

prints('arrays and ranges',
  ['set a = ["x", "y"]', 'set a = [a, "z"]', 'set a[0] = "w"', 'a', 'a[2]', 'a.length',
    '[3..1, 10]', 'a[5]'],
  'x, y\nx, y, z\nw\nw, y, z\nz\n3\n3, 2, 1, 10\nerror: there is no item 5');

prints('conditions with and, or and parentheses',
  ['set a = 1', 'if a == 1 & a < 2 then print("and")', 'if a == 2 | a == 1 then print("or")',
    'if a == 2 & (a == 2 | a == 1) then print("wrong")', 'if a == 2 & a == 2 | a == 1 then print("first and")'],
  '1\nand\nor\nfirst and');

prints('if blocks can be nested',
  ['if 1 == 1 {', 'if 1 == 2 {', 'print("no")', '}', 'print("yes")', '}'],
  'yes');

prints('an abandoned block does not run',
  ['if 1 == 1 {', 'print("no")', 'cancel', 'print("after")'],
  'after');

prints('loops with break and continue',
  ['for i in [1..6] {', 'if i == 2 then continue', 'if i == 4 then break', 'print(i)', '}',
    'set n = 0', 'while n < 3 {', 'set n = n + 1', '}', 'n'],
  '1\n3\n0\n3');

prints('break cannot leave a function',
  ['function f() {', 'break', '}', 'for i in [1..2] {', 'f()', '}'],
  'error on line 2: break only works inside a loop\n  break');

prints('endless loops and recursion stop',
  ['while 1 == 1 {', '}', 'function f() {', 'f()', '}', 'f()'],
  [
    'error on line 1: stopped after 10000 lines\n  while 1 == 1 {',
    'error on line 2: stopped after 10000 lines\n  f()',
  ].join('\n'));

prints('functions and recursion',
  ['function fact(n) {', 'if n < 2 then return 1', 'return n * fact(n - 1)', '}', 'fact(5)',
    'fact()'],
  '120\nerror: function fact(n) cannot take 0 value(s)');

prints('lambdas are values',
  ['set double = (x) => x * 2', 'function apply(f, v) {', 'return f(v)', '}', 'apply(double, 4)',
    'apply(x => { return x + 1 }, 4)', 'set list = [double]', 'list[0](5)', 'double'],
  '(x) => x * 2\n8\n5\n(x) => x * 2\n10\n(x) => x * 2');

prints('closures remember their variables',
  ['function adder(n) {', 'return x => x + n', '}', 'set add5 = adder(5)', 'add5(1)'],
  '(x) => x + n\n6');

prints('variables made in a function stay there',
  ['set total = 0', 'function f() {', 'set total = 1', 'set own = 2', '}', 'f()', 'total', 'own'],
  '0\n1\nerror: no variable called own (text needs quotes: "own")');

machineTest('random() is between 0 and 1, random(min, max) is a whole number', async (machine) => {
  for (let i = 0; i < 20; i += 1) {
    const fraction = Number(await machine.run('random()'));
    assert.ok(fraction >= 0 && fraction < 1, String(fraction));
    assert.match(await machine.run('random(1, 3)'), /^[123]$/);
  }
  assert.match(await machine.run('random(5)'), /^error: use random\(\)/);
});

prints('== compares, and a lone = in a condition is explained',
  ['set a = 1', 'if a == 1 then print("yes")', 'if a = 1 then print("no")'],
  '1\nyes\nerror: use if <a> == <b> then ..., or if <a> == <b> { (compare with ==, not =)');

machineTest('set gives back the value', async (machine) => {
  assert.equal(await machine.run('set x = 2'), '2');
  assert.equal(await machine.run('set a = [1, 2]'), '1, 2');
  assert.equal(await machine.run('set a[0] = "z"'), 'z');
  assert.equal(await machine.run('print(set y = x + 1)'), '3');
  assert.equal(await machine.run('set p = set q = 7'), '7');
  assert.equal(await machine.run('p + q + y'), '17');
});

machineTest('set in a program or one-line if shows nothing', async (machine) => {
  assert.equal(await machine.run('if 1 == 1 then set x = 2'), '');
  assert.equal(await machine.run('if 1 == 1 {', 'set x = 3', '}'), '');
});

machineTest('the same seed gives the same random numbers', async (machine) => {
  const draw = () => machine.run('print(random(), random(1, 100), random(1, 100))');
  await machine.run('seed(42)');
  const first = await draw();
  const next = await draw();
  assert.notEqual(next, first);
  await machine.run('seed(42)');
  assert.equal(await draw(), first);
  assert.equal(await draw(), next);
  await machine.run('seed(43)');
  assert.notEqual(await draw(), first);
  await machine.run('seed()');
  assert.notEqual(await draw(), await draw());
});
