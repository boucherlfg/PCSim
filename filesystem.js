// The pretend disk: an object is a folder, a string is a file.
const originalDisk = {
  home: {
    'readme.txt': 'Welcome to PCSim.\nUse ls() to look around, cd("folder") to move and read("file") to read.',
    documents: {
      'todo.txt': '1. Explore the disk\n2. Find the secret',
    },
    games: {
      'hello.run': [
        '# Try: run("games/hello.run")',
        'print("Hello from a program!")',
        'print("Files here:", ls())',
      ].join('\n'),
      'guess.run': [
        '# A number guessing game. Start it with: run("games/guess.run")',
        'set secret = random(1, 10)',
        'print("I am thinking of a number from 1 to 10.")',
        'run("/home/games/turn.run")',
      ].join('\n'),
      'turn.run': [
        'set guess = ask("Your guess?")',
        'if guess < secret then print("Too low")',
        'if guess > secret then print("Too high")',
        'if guess = secret then print("Correct!")',
        'if guess != secret then run("/home/games/turn.run")',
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

function loadDisk() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY));
    if (saved && typeof saved === 'object') return saved;
  } catch {
    // Storage is blocked or the data is damaged: start fresh.
  }
  return structuredClone(originalDisk);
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
