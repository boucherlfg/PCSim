const assert = require('node:assert/strict');
const { machineTest } = require('./helpers');

machineTest('key() is "" when nothing was pressed', async (machine) => {
  assert.equal(await machine.run('print("[" + key() + "]")'), '[]');
});

machineTest('key() reads typing while a program runs', async (machine) => {
  for (const line of ['function f() {', 'set k = ""', 'while k == "" {', 'set k = key()', 'wait(20)',
    '}', 'print("got " + k)', '}', 'f()']) {
    await machine.type(line);
  }
  await machine.page.waitForSelector('#stop', { state: 'visible' });
  await machine.page.keyboard.type('W');
  await machine.waitFor('got w');
  assert.equal(await machine.page.textContent('#typed'), '');
});

async function startSnake(machine) {
  await machine.type('run("examples/snake.run")');
  await machine.waitFor('Score:');
}

machineTest('snake runs until it hits a wall', async (machine) => {
  await startSnake(machine);
  await machine.waitFor('Game over! Score:');
  const text = await machine.page.textContent('#output');
  assert.ok(!text.includes('error'), text);
});

machineTest('snake is steered with wasd', async (machine) => {
  // Keep the food away from the rows that are checked.
  await machine.page.evaluate(() => { Math.random = () => 0.9; });
  await startSnake(machine);
  await machine.page.keyboard.type('w');
  await machine.waitFor('Game over!');
  // The head ends on the top row, straight above where it turned.
  const rows = (await machine.page.textContent('#output')).split('\n');
  assert.match(rows[1], /^\| +o +\|$/);
});

machineTest('a saved disk gets new examples but keeps its own files', async (machine) => {
  await machine.page.evaluate(() => {
    localStorage.clear();
    localStorage.setItem('pcsim.disk', JSON.stringify({
      home: { examples: { 'hello.run': 'print("mine")' } },
    }));
    localStorage.setItem('pcsim.examples', 'added');
  });
  await machine.page.reload();
  assert.equal(await machine.run('ls("examples")', 'run("examples/hello.run")'),
    'hello.run, snake.run, timer.run\nmine');
  await machine.run('rm("examples/snake.run")');
  await machine.page.reload();
  assert.equal(await machine.run('ls("examples")'), 'hello.run, timer.run');
});

machineTest('snake grows and scores when it eats', async (machine) => {
  // The first food is just ahead of the snake, the next one out of its way.
  await machine.page.evaluate(() => {
    const numbers = [0.3, 0.45, 0.9, 0.9];
    Math.random = () => numbers.shift() ?? 0.9;
  });
  await startSnake(machine);
  await machine.waitFor('Game over! Score: 1');
  const text = await machine.page.textContent('#output');
  assert.match(text, /oooo\|/);
});

machineTest('unedited examples that compared with = are updated', async (machine) => {
  await machine.page.evaluate(() => {
    const old = originalDisk.home.examples['guess.run'].replaceAll(' == ', ' = ');
    localStorage.clear();
    localStorage.setItem('pcsim.disk', JSON.stringify({
      home: { examples: { 'guess.run': old, 'loops.run': 'if 1 = 1 then print("edited")' } },
    }));
    localStorage.setItem('pcsim.examples', 'added');
  });
  await machine.page.reload();
  assert.match(await machine.run('read("examples/guess.run")'), /if guess == secret then break/);
  assert.match(await machine.run('read("examples/loops.run")'), /if 1 = 1 then/);
});
