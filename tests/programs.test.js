const assert = require('node:assert/strict');
const { machineTest } = require('./helpers');

// Writes a program made of the lines.
const file = (path, ...lines) => `write("${path}", ${JSON.stringify(lines.join('\n'))})`;

machineTest('a program gets arguments and returns a result', async (machine) => {
  await machine.run(file('p', 'print(args, args.length)', 'return args[0] + 1'));
  assert.equal(await machine.run('set r = run("p", 4, "b")'), '4, b 2\n5');
  assert.equal(await machine.run('run("p", 1)'), '1 1\n2');
});

machineTest('programs in /system/bin are called by name, from any folder', async (machine) => {
  assert.equal(await machine.run('cd("documents")', 'set n = greet("Ann", "Bo")'),
    'Hello Ann\nHello Bo\n2');
  assert.match(await machine.run('help()'), /\ngreet\(\.\.\.args\)$/);
  await machine.run(file('/system/bin/twice.run', 'return args[0] * 2'));
  assert.equal(await machine.run('print(twice(4) + 1)'), '9');
});

machineTest('a program started from the prompt has its own variables', async (machine) => {
  await machine.run('set x = "mine"', file('p', 'set x = "theirs"', 'set y = 1'));
  assert.equal(await machine.run('run("p")', 'x'), 'mine');
  assert.match(await machine.run('y'), /no variable called y/);
  await machine.run(file('q', 'print(x)'));
  assert.match(await machine.run('run("q")'), /no variable called x/);
});

machineTest('a program called by a program shares its variables, not its args', async (machine) => {
  await machine.run(
    file('child', 'set shared = shared + 1', 'set made = args[0]'),
    file('parent', 'set shared = 1', 'run("child", "c")', 'print(shared, made, args[0])'),
  );
  assert.equal(await machine.run('run("parent", "p")'), '2 c p');
});
