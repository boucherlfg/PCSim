const assert = require('node:assert/strict');
const { machineTest } = require('./helpers');

machineTest('an error in a file names the file and the line', async (machine) => {
  await machine.run(String.raw`write("p", "# comment\n\nset a = 1\nprint(gess)  # oops")`);
  assert.equal(await machine.run('run("p")'),
    'error in p, line 4: no variable called gess (text needs quotes: "gess")\n  print(gess)');
});

machineTest('the innermost line of a block is reported', async (machine) => {
  await machine.run(String.raw`write("p", "set n = 0\nwhile n < 3 {\n  set n = n + 1\n  if n == 2 {\n    nope\n  }\n}")`);
  assert.match(await machine.run('run("p")'), /^error in p, line 5: no variable called nope.*\n  nope$/);
});

machineTest('a mistake in a condition is on the line of the condition', async (machine) => {
  await machine.run(String.raw`write("p", "print(1)\nif x == 1 {\n}")`);
  assert.match(await machine.run('run("p")'), /error in p, line 2: no variable called x.*\n  if x == 1 \{$/);
});

machineTest('an error in a function names the file that defines it', async (machine) => {
  await machine.run(String.raw`write("lib", "\nfunction f() {\n  return nope\n}")`);
  await machine.run(String.raw`write("main", "run(\"lib\")\nf()")`);
  assert.match(await machine.run('run("main")'), /^error in lib, line 3: .*\n  return nope$/);
});

machineTest('a typed block counts its own lines', async (machine) => {
  assert.match(await machine.run('if 1 == 1 {', 'print("a")', 'nope', '}'),
    /a\nerror on line 3: .*\n  nope$/);
});

machineTest('a single typed line needs no line number', async (machine) => {
  assert.match(await machine.run('nope'), /^error: no variable/);
});
