const assert = require('node:assert/strict');
const { machineTest } = require('./helpers');

const GRADE = ['function grade(n) {', 'if n >= 90 {', 'return "A"', '} else if n >= 80 {', 'return "B"',
  '} else {', 'return "C"', '}', '}'];

machineTest('<= and >=', async (machine) => {
  assert.equal(await machine.run(
    'if 2 <= 2 then print("a")', 'if 3 <= 2 then print("b")', 'if 2 >= 2 then print("c")',
    'if "10" >= 9 then print("d")',
  ), 'a\nc\nd');
});

machineTest('else if and else choose one part', async (machine) => {
  await machine.run(...GRADE);
  assert.equal(await machine.run('print(grade(95), grade(90), grade(85), grade(1))'), 'A A B C');
});

machineTest('else may be on its own line in a file', async (machine) => {
  await machine.run(String.raw`write("p", "set n = 2\nif n == 1 {\n  print(1)\n}\n# comment\nelse if n == 2 {\n  if n > 5 {\n  }\n  else {\n    print(\"two\")\n  }\n} # end\nelse {\n  print(3)\n}\nprint(\"after\")")`);
  assert.equal(await machine.run('run("p")'), 'two\nafter');
});

machineTest('else on one line', async (machine) => {
  assert.equal(await machine.run(
    'if 1 == 2 then print("no") else print("yes")',
    'if 1 == 1 then print("first") else print("no")',
    'if 1 == 2 then print(1) else if 1 == 1 then print("second") else print(3)',
    'print("a else b")',
  ), 'yes\nfirst\nsecond\na else b');
});

machineTest('mistakes around else are reported', async (machine) => {
  assert.match(await machine.run('else {'), /^error: write } else \{/);
  assert.match(await machine.run('while 1 == 2 {', '} else {', '}'), /"else" only works after "if"/);
  assert.match(await machine.run('if 1 == 1 {', '} else {', '} else {', '}'), /"else" must come last/);
  assert.match(await machine.run(String.raw`write("p", "if 1 == 1 {\n} else if x == 1 {\n}")`, 'run("p")'), /^$/);
  assert.match(await machine.run(String.raw`write("q", "if 1 == 2 {\n} else if x == 1 {\n}")`, 'run("q")'),
    /error in q, line 2: no variable called x/);
});

machineTest('push, pop, insert, remove and removeAt change the array', async (machine) => {
  await machine.run('set a = [1, 2]', 'set b = a');
  assert.equal(await machine.run(
    'push(a, 3, 4)', 'pop(a)', 'insert(a, 0, "z")', 'removeAt(a, 1)', 'remove(a, 3)', 'remove(a, 9)',
    'b', 'length(a)', 'indexOf(a, 2)', 'contains(a, "z")',
  ), '1, 2, 3, 4\n4\nz, 1, 2, 3\n1\n1\n0\nz, 2\n2\n1\n1');
  assert.match(await machine.run('removeAt(a, 5)'), /^error: no such position: 5/);
  assert.match(await machine.run('set e = []', 'pop(e)'), /error: the array is empty/);
  assert.match(await machine.run('push("text", 1)'), /^error: not an array/);
});

machineTest('a loop over an array does not see what it adds', async (machine) => {
  assert.equal(await machine.run('set a = [1, 2]', 'for x in a {', 'push(a, x)', '}', 'a'),
    '1, 2\n1, 2, 1, 2');
});

machineTest('text functions', async (machine) => {
  await machine.run('set s = "Hello world"');
  assert.equal(await machine.run(
    'length(s)', 's.length', 's[0]', 'split(s)', 'join(split(s), "-")', 'join(split("abc", ""), ".")',
    'upper(s)', 'lower(s)', 'substring(s, 6)', 'substring(s, 0, 5)', 'replace(s, "o", "0")',
    'indexOf(s, "world")', 'contains(s, "xyz")', '"[" + trim("  x  ") + "]"',
  ), ['11', '11', 'H', 'Hello, world', 'Hello-world', 'a.b.c', 'HELLO WORLD', 'hello world',
    'world', 'Hello', 'Hell0 w0rld', '6', '0', '[x]'].join('\n'));
});
