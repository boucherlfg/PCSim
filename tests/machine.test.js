const assert = require('node:assert/strict');
const { machineTest, devices } = require('./helpers');

machineTest('files and folders', async (machine) => {
  assert.equal(await machine.run(
    'mkdir("d")', 'write("d/f", "one")', 'append("d/f", "two")', 'read("d/f")', 'ls("d")',
    'rm("d")', 'rm("d/f")', 'rm("d")', 'read("d/f")',
  ), 'one\ntwo\nf\nerror: folder is not empty: d\nerror: no such file or folder: d/f');
});

machineTest('files survive a reload, and reset restores the disk', async (machine) => {
  await machine.run('write("keep", "yes")');
  await machine.page.reload();
  assert.equal(await machine.run('read("keep")'), 'yes');
  await machine.run('reset()');
  assert.match(await machine.run('read("keep")'), /no such file/);
});

machineTest('an older saved disk gets the examples and keeps its files', async (machine) => {
  await machine.page.evaluate(() => {
    localStorage.clear();
    localStorage.setItem('pcsim.disk', JSON.stringify({ home: { mine: 'keep me' } }));
  });
  await machine.page.reload();
  assert.equal(await machine.run('read("mine")', 'ls()'), 'keep me\nmine, examples/');
});

machineTest('help lists the functions, including your own', async (machine) => {
  await machine.run('function mine(a) {', '}');
  const help = await machine.run('help()');
  assert.match(help, /^print\(\.\.\.values\)\n/);
  assert.match(help, /\nmine\(a\)\ngreet\(\.\.\.args\)$/);
  for (const line of help.split('\n')) assert.match(line, /^\w+\([\w.?, ]*\)$/);
  assert.match(await machine.run('help("syntax")'), /while a < b/);
});

for (const [example, last] of [
  ['loops', 'n is now 6.25'],
  ['functions', 'twice(double, 3) = 12'],
  ['arrays', '5, 4, 3, 2, 1'],
  ['files', 'In this folder: readme.txt, documents/, examples/, scratch.txt'],
]) {
  machineTest('the ' + example + ' example runs', async (machine) => {
    const printed = await machine.run('run("examples/' + example + '.run")');
    assert.ok(!printed.includes('error:'), printed);
    assert.ok(printed.endsWith(last), printed);
  });
}

machineTest('a program can ask questions', async (machine) => {
  await machine.type('run("examples/hello.run")');
  await machine.waitFor('Hello!');
  await machine.type('Sam');
  await machine.waitFor('Nice to meet you, Sam');
});

machineTest('the guessing game can be won', async (machine) => {
  await machine.type('run("examples/guess.run")');
  for (let guess = 1; guess <= 10; guess += 1) {
    if (!(await machine.prompt()).startsWith('Your guess?')) break;
    await machine.type(String(guess));
  }
  await machine.waitFor('Correct in');
});

machineTest('exit stops a program that is asking', async (machine) => {
  await machine.type('run("examples/hello.run")');
  await machine.waitFor('Hello!');
  await machine.type('exit');
  await machine.waitFor('Stopped.');
});

machineTest('arrow keys recall earlier lines', async (machine) => {
  await machine.type('1 + 1');
  await machine.page.keyboard.press('ArrowUp');
  assert.equal(await machine.page.textContent('#typed'), '1 + 1');
});

for (const [size, options] of [['desktop', {}], ['phone', devices['Pixel 7']]]) {
  machineTest('the editor saves and cancels on a ' + size, async (machine) => {
    const { page } = machine;
    await machine.type('edit("note")');
    await page.fill('#editor-text', 'print("saved")');
    await page.click('#editor-save');
    assert.equal(await machine.run('run("note")'), 'saved');

    page.on('dialog', (dialog) => dialog.accept());
    await machine.type('edit("note")');
    await page.fill('#editor-text', 'changed');
    await page.click('#editor-cancel');
    assert.equal(await machine.run('read("note")'), 'print("saved")');
  }, options);

  machineTest('the prompt stays in view on a ' + size, async (machine) => {
    for (let i = 0; i < 5; i += 1) await machine.type('help()');
    await machine.page.evaluate(() => scrollTo(0, 0));
    await machine.page.keyboard.type('x');
    const visible = await machine.page.evaluate(() => {
      const line = document.getElementById('line').getBoundingClientRect();
      return line.top >= 0 && line.bottom <= innerHeight + 1;
    });
    assert.ok(visible);
  }, options);
}
