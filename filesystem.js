// The pretend disk: an object is a folder, a string is a file.
const originalDisk = {
  home: {
    'readme.txt': 'Welcome to PCSim.\nUse ls() to look around, cd("folder") to move and read("file") to read.\nExample programs: ls("examples")',
    documents: {
      'todo.txt': '1. Explore the disk\n2. Find the secret',
    },
    examples: {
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
        '  if i = 3 then continue   # skip 3',
        '  if i = 6 then break      # stop at 6',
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
      'guess.run': [
        '# A number guessing game. Answer exit to give up.',
        'set secret = random(1, 10)',
        'set tries = 0',
        'print("I am thinking of a number from 1 to 10.")',
        '',
        'while 1 = 1 {',
        '  set guess = ask("Your guess?")',
        '  set tries = tries + 1',
        '  if guess = secret then break',
        '  if guess < secret then print("Too low")',
        '  if guess > secret then print("Too high")',
        '}',
        'print("Correct in " + tries + " tries!")',
      ].join('\n'),
    },
  },
  system: {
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
      return saved;
    }
    // A new disk already has the examples.
    localStorage.setItem(EXAMPLES_KEY, 'added');
  } catch {
    // Storage is blocked or the data is damaged: start fresh.
  }
  return structuredClone(originalDisk);
}

// Gives a disk saved before there were examples a copy of them, once,
// without touching anything else on it.
function addExamples(saved) {
  if (localStorage.getItem(EXAMPLES_KEY)) return;
  if (saved.home && !saved.home.examples) {
    saved.home.examples = structuredClone(originalDisk.home.examples);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(saved));
  }
  localStorage.setItem(EXAMPLES_KEY, 'added');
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
