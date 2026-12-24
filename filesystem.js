// The pretend disk: an object is a folder, a string is a file.
const originalDisk = {
  home: {
    'readme.txt': 'Welcome to PCSim.\nUse ls() to look around, cd("folder") to move and read("file") to read.\nExample programs: ls("examples")',
    documents: {
      'todo.txt': '1. Explore the disk\n2. Find the secret',
    },
    examples: {
      'snake.run': [
        '# Snake. Steer with w a s d. Press Stop or Escape to quit.',
        'set width = 20',
        'set height = 10',
        'set xs = [3, 4, 5]   # the snake, tail first',
        'set ys = [5, 5, 5]',
        'set x = 5            # its head',
        'set y = 5',
        'set dx = 1           # the way it is going',
        'set dy = 0',
        'set score = 0',
        'set foodx = 0',
        'set foody = 0',
        '',
        'function placeFood() {',
        '  while 1 == 1 {',
        '    set foodx = random(1, width)',
        '    set foody = random(1, height)',
        '    set free = 1',
        '    for i in [0..xs.length - 1] {',
        '      if xs[i] == foodx & ys[i] == foody then set free = 0',
        '    }',
        '    if free == 1 then break',
        '  }',
        '  cursor(foodx, foody)',
        '  foreground("red")',
        '  put("*")',
        '  resetColor()',
        '}',
        '',
        '# Draw the walls, the snake and the first food',
        'resetColor()',
        'clear()',
        'set edge = "+"',
        'set middle = "|"',
        'for i in [1..width] {',
        '  set edge = edge + "-"',
        '  set middle = middle + " "',
        '}',
        'print(edge + "+")',
        'for i in [1..height] {',
        '  print(middle + "|")',
        '}',
        'print(edge + "+")',
        'cursor(3, 5)',
        'foreground("lime")',
        'put("ooo")',
        'resetColor()',
        'placeFood()',
        '',
        'while 1 == 1 {',
        '  set k = key()',
        '  # No turning straight back',
        '  if k == "w" & dy == 0 {',
        '    set dx = 0',
        '    set dy = -1',
        '  }',
        '  if k == "s" & dy == 0 {',
        '    set dx = 0',
        '    set dy = 1',
        '  }',
        '  if k == "a" & dx == 0 {',
        '    set dx = -1',
        '    set dy = 0',
        '  }',
        '  if k == "d" & dx == 0 {',
        '    set dx = 1',
        '    set dy = 0',
        '  }',
        '',
        '  set x = x + dx',
        '  set y = y + dy',
        '  if x < 1 | x > width | y < 1 | y > height then break',
        '',
        '  set eating = 0',
        '  if x == foodx & y == foody then set eating = 1',
        '',
        '  # Unless it is eating, the tail moves up',
        '  if eating == 0 {',
        '    cursor(xs[0], ys[0])',
        '    put(" ")',
        '    set restx = []',
        '    set resty = []',
        '    for i in [1..xs.length - 1] {',
        '      set restx = [restx, xs[i]]',
        '      set resty = [resty, ys[i]]',
        '    }',
        '    set xs = restx',
        '    set ys = resty',
        '  }',
        '',
        '  set bitten = 0',
        '  for i in [0..xs.length - 1] {',
        '    if xs[i] == x & ys[i] == y then set bitten = 1',
        '  }',
        '  if bitten == 1 then break',
        '',
        '  set xs = [xs, x]',
        '  set ys = [ys, y]',
        '  cursor(x, y)',
        '  foreground("lime")',
        '  put("o")',
        '  resetColor()',
        '',
        '  if eating == 1 {',
        '    set score = score + 1',
        '    placeFood()',
        '  }',
        '  cursor(0, height + 2)',
        '  put("Score: " + score)',
        '  wait(150)',
        '}',
        '',
        'cursor(0, height + 3)',
        'print("Game over! Score: " + score)',
      ].join('\n'),
      'hello.run': [
        '# Run me with: run("examples/hello.run")',
        '# Open me with: edit("examples/hello.run")',
        '',
        'print("Hello!")   # a comment can also end a line',
        'set name = ask("What is your name?")',
        'print("Nice to meet you, " + name)',
      ].join('\n'),
      'loops.run': [
        '# for goes through an array, here the numbers 1 to 8',
        'for i in [1..8] {',
        '  if i == 3 then continue   # skip 3',
        '  if i == 6 then break      # stop at 6',
        '  print(i)',
        '}',
        '',
        '# while repeats as long as its condition holds',
        'set n = 100',
        'while n > 10 {',
        '  set n = n / 2',
        '}',
        'print("n is now " + n)',
      ].join('\n'),
      'functions.run': [
        'function square(x) {',
        '  return x * x',
        '}',
        '',
        '# A function that calls itself',
        'function factorial(n) {',
        '  if n < 2 then return 1',
        '  return n * factorial(n - 1)',
        '}',
        '',
        '# A short function, kept in a variable',
        'set double = (x) => x * 2',
        '',
        '# Functions can be passed to other functions',
        'function twice(f, value) {',
        '  return f(f(value))',
        '}',
        '',
        'print("square(4) =", square(4))',
        'print("factorial(5) =", factorial(5))',
        'print("twice(double, 3) =", twice(double, 3))',
      ].join('\n'),
      'arrays.run': [
        'set fruits = ["apple", "banana"]',
        'set fruits = [fruits, "cherry"]   # add an item',
        'set fruits[0] = "kiwi"             # change one',
        '',
        'print("There are", fruits.length, "fruits")',
        'print("The first is", fruits[0])',
        '',
        'for fruit in fruits {',
        '  print("- " + fruit)',
        '}',
        '',
        'print([5..1])   # a range can count down',
      ].join('\n'),
      'files.run': [
        'write("scratch.txt", "first line")',
        'append("scratch.txt", "second line")',
        'print(read("scratch.txt"))',
        '',
        'print("In this folder:", ls())',
        'rm("scratch.txt")',
      ].join('\n'),
      'timer.run': [
        '# Counts down in the background while you do other things:',
        '#   set t = async run("examples/timer.run", 10)',
        '# ps() lists it, and kill(t) stops it.',
        'set seconds = 5',
        'if args.length > 0 {',
        '  set seconds = args[0]',
        '}',
        'for i in [1..seconds] {',
        '  wait(1000)',
        '}',
        'print("Time is up!")',
      ].join('\n'),
      'guess.run': [
        '# A number guessing game. Answer exit to give up.',
        'set secret = random(1, 10)',
        'set tries = 0',
        'print("I am thinking of a number from 1 to 10.")',
        '',
        'while 1 == 1 {',
        '  set guess = ask("Your guess?")',
        '  set tries = tries + 1',
        '  if guess == secret then break',
        '  if guess < secret then print("Too low")',
        '  if guess > secret then print("Too high")',
        '}',
        'print("Correct in " + tries + " tries!")',
      ].join('\n'),
    },
  },
  system: {
    bin: {
      'greet.run': [
        '# Programs here can be called by name: greet("Ann", "Bo")',
        'for name in args {',
        '  print("Hello " + name)',
        '}',
        'return args.length',
      ].join('\n'),
    },
    'version.txt': 'PCSim 0.1',
    logs: {
      'boot.log': 'memory ok\ndisk ok\nsecret: you found it',
    },
  },
};

// Changes are saved in the browser, so they survive a reload.
const STORAGE_KEY = 'pcsim.disk';
const EXAMPLES_KEY = 'pcsim.examples';

function loadDisk() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY));
    if (saved && typeof saved === 'object') {
      addExamples(saved);
      addPrograms(saved);
      return saved;
    }
    // A new disk already has the examples.
    localStorage.setItem(EXAMPLES_KEY, JSON.stringify(Object.keys(originalDisk.home.examples)));
  } catch {
    // Storage is blocked or the data is damaged: start fresh.
  }
  return structuredClone(originalDisk);
}

// The examples that came before this list of them was kept.
const FIRST_EXAMPLES = ['hello.run', 'loops.run', 'functions.run', 'arrays.run', 'files.run',
  'guess.run'];

// Conditions once compared with "=". A saved example that was never edited is
// the old version exactly, and is replaced by the one that uses "==".
function updateExamples(saved, examples) {
  let changed = false;
  for (const [name, code] of Object.entries(examples)) {
    if (saved.home?.examples?.[name] === code.replaceAll(' == ', ' = ') && code.includes(' == ')) {
      saved.home.examples[name] = code;
      changed = true;
    }
  }
  if (changed) localStorage.setItem(STORAGE_KEY, JSON.stringify(saved));
}

// Copies examples that are new since the disk was saved onto it, each of them
// once, without touching anything already there.
function addExamples(saved) {
  const stored = localStorage.getItem(EXAMPLES_KEY);
  let given = [];
  if (stored === 'added') given = FIRST_EXAMPLES;
  else if (stored) given = JSON.parse(stored);
  const examples = originalDisk.home.examples;
  updateExamples(saved, examples);
  const fresh = Object.keys(examples).filter((name) => !given.includes(name));
  if (!fresh.length) return;
  if (saved.home) {
    saved.home.examples ??= {};
    for (const name of fresh) saved.home.examples[name] ??= examples[name];
    localStorage.setItem(STORAGE_KEY, JSON.stringify(saved));
  }
  localStorage.setItem(EXAMPLES_KEY, JSON.stringify([...given, ...fresh]));
}

// A disk saved before there was /system/bin gets it.
function addPrograms(saved) {
  if (typeof saved.system !== 'object' || saved.system.bin !== undefined) return;
  saved.system.bin = structuredClone(originalDisk.system.bin);
  localStorage.setItem(STORAGE_KEY, JSON.stringify(saved));
}

// Returns false if the browser refused to store the disk.
function saveDisk() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(disk));
    return true;
  } catch {
    return false;
  }
}

function resetDisk() {
  disk = structuredClone(originalDisk);
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Nothing was stored.
  }
}

let disk = loadDisk();

// Turns a path such as "../logs" into a list of names from the root.
function resolvePath(cwd, path) {
  const parts = path.startsWith('/') ? [] : [...cwd];
  for (const name of path.split('/')) {
    if (name === '..') parts.pop();
    else if (name && name !== '.') parts.push(name);
  }
  return parts;
}

// Returns the folder or file at those names, or undefined.
function lookup(parts) {
  let node = disk;
  for (const name of parts) {
    if (typeof node !== 'object' || !Object.hasOwn(node, name)) return undefined;
    node = node[name];
  }
  return node;
}
