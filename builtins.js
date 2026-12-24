// The functions that come with the machine: print, ls, read, write and so on.
// They live in a scope around the global one, so a program can pass them
// around or replace them with its own.
let cwd = ['home'];

// help("syntax") returns this.
const SYNTAX = [
  '# comment                 ignored, also at the end of a line',
  'set name = value          5, "text", a sum, [a, b], [1..5]',
  'name[0], name.length      an item of an array, and how many',
  '"a\\nb"                    in text: \\n new line, \\" quote, \\\\ backslash',
  'if a == b then ...        also != < > & (and) | (or)',
  'if a == b {               run every line up to "}"',
  'while a < b {             repeat lines while true',
  'for x in array {          repeat lines for each item',
  'break, continue           leave a loop, or skip to the next turn',
  'function f(a, b) {        make a function, end with "}"',
  'return value              give back a result',
  'set f = (a) => a * 2      a short function',
  'async function f() {      several can run at the same time',
  'await task                wait for one, or an array of them, to finish',
  'cancel                    abandon a block you are typing',
];

function fail(message) {
  throw new ScriptError(message);
}

// Finds the folder that would hold a path, and the name inside it.
function locate(path) {
  const parts = resolvePath(cwd, path);
  const name = parts.pop();
  return { name, folder: lookup(parts) };
}

// Returns what is at a path, or stops with an error.
function find(path) {
  const node = lookup(resolvePath(cwd, path));
  if (node === undefined) fail('no such file or folder: ' + path);
  return node;
}

function readFile(path) {
  const node = find(path);
  if (typeof node !== 'string') fail('that is a folder: ' + path);
  return node;
}

// Stops with an error if a file cannot be saved at this path.
function checkFile(path) {
  const { name, folder } = locate(path);
  if (path.endsWith('/') || typeof lookup(resolvePath(cwd, path)) === 'object') {
    fail('that is a folder: ' + path);
  }
  if (typeof folder !== 'object') fail('no such folder: ' + path);
  if (name === '' || name === '__proto__') fail('name not allowed: ' + path);
}

function save() {
  if (!saveDisk()) print('Warning: could not save, this change will be lost on reload.');
}

function writeFile(path, text) {
  checkFile(path);
  const { name, folder } = locate(path);
  folder[name] = text;
  save();
}

// name, the parameters (a "?" marks an optional one) and what it does.
function builtin(name, params, action) {
  builtinScope.define(name, new BuiltinFunction(name, params, action));
}

// Most of these only take text, so values are turned into text first.
function textBuiltin(name, params, action) {
  builtin(name, params, (...args) => action(...args.map(asText)));
}

textBuiltin('print', ['...values'], (...values) => print(values.join(' ')));
textBuiltin('help', ['topic?'], (topic) => {
  if (topic === 'syntax') return [...SYNTAX];
  if (topic !== undefined) fail('use help() or help("syntax")');
  // Every function that can be called: the built-in ones, then your own.
  return [...builtinScope.values.values(), ...globalScope.values.values()]
    .filter((value) => value instanceof FunctionValue && value.name)
    .map((value) => asText(value).replace('function ', ''));
});

textBuiltin('put', ['...values'], (...values) => put(values.join(' ')));
// The last key pressed since the previous call, or "".
textBuiltin('key', [], () => readKey());

textBuiltin('wait', ['milliseconds'], async (text) => {
  const milliseconds = Number(text);
  if (!(milliseconds >= 0 && milliseconds <= 60000)) {
    fail('use wait(milliseconds), from 0 to 60000');
  }
  await pause(milliseconds);
});
textBuiltin('clear', [], () => clearScreen());

textBuiltin('cursor', ['column', 'row'], (column, row) => {
  const x = Number(column);
  const y = Number(row);
  if (!Number.isInteger(x) || !Number.isInteger(y) || x < 0 || y < 0
      || x > MAX_COLUMN || y > MAX_ROW) {
    fail('use cursor(column, row), from (0, 0) to (' + MAX_COLUMN + ', ' + MAX_ROW + ')');
  }
  moveCursor(x, y);
});

// Like Console.ForegroundColor, BackgroundColor and ResetColor in C#: each
// color is set on its own. Without a value, the current one is returned.
function checkColor(color) {
  if (color !== '' && !CSS.supports('color', color)) fail('not a color: ' + color);
}

textBuiltin('foreground', ['color?'], (color) => {
  if (color === undefined) return textColor;
  checkColor(color);
  setColors(color, backgroundColor);
});

textBuiltin('background', ['color?'], (color) => {
  if (color === undefined) return backgroundColor;
  checkColor(color);
  setColors(textColor, color);
});

textBuiltin('resetColor', [], () => setColors('', ''));

textBuiltin('ask', ['question?'], (question = '?') => askUser(question));

// Gives the next number, from 0 up to (not including) 1.
const unseeded = () => Math.random();
let nextRandom = unseeded;

// The same seed always gives the same numbers ("mulberry32").
function seededRandom(seed) {
  // Turn any text into a starting number.
  let state = 2166136261;
  for (const char of seed) state = Math.imul(state ^ char.codePointAt(0), 16777619);
  return () => {
    state = (state + 0x6D2B79F5) | 0;
    let n = Math.imul(state ^ (state >>> 15), state | 1);
    n ^= n + Math.imul(n ^ (n >>> 7), n | 61);
    return ((n ^ (n >>> 14)) >>> 0) / 4294967296;
  };
}

// seed(42) makes random() repeatable; seed() makes it unpredictable again.
textBuiltin('seed', ['value?'], (value) => {
  nextRandom = value === undefined ? unseeded : seededRandom(value);
});

// random() is from 0 up to (not including) 1; random(1, 6) is a whole number.
textBuiltin('random', ['min?', 'max?'], (first, last) => {
  if (first === undefined) return String(nextRandom());
  const min = Number(first);
  const max = Number(last);
  if (!Number.isInteger(min) || !Number.isInteger(max) || min > max) {
    fail('use random() or random(min, max) with whole numbers');
  }
  return String(min + Math.floor(nextRandom() * (max - min + 1)));
});

// An array of the names in a folder. Folder names end in "/".
textBuiltin('ls', ['folder?'], (path = '.') => {
  const node = find(path);
  if (typeof node === 'string') return [path];
  return Object.entries(node)
    .map(([name, child]) => (typeof child === 'object' ? name + '/' : name));
});

textBuiltin('cd', ['folder?'], (path) => {
  const target = path === undefined ? ['home'] : resolvePath(cwd, path);
  const node = lookup(target);
  if (node === undefined) fail('no such folder: ' + path);
  if (typeof node !== 'object') fail('not a folder: ' + path);
  cwd = target;
});

textBuiltin('read', ['file'], readFile);
textBuiltin('write', ['file', 'text'], writeFile);
textBuiltin('append', ['file', 'text'], (path, text) => {
  const old = lookup(resolvePath(cwd, path));
  writeFile(path, typeof old === 'string' ? old + '\n' + text : text);
});

textBuiltin('edit', ['file'], (path) => openEditor(path));

textBuiltin('run', ['file'], async (path) => {
  // Pausing here stops a program that runs itself from overflowing the stack.
  await null;
  const lines = readFile(path).split('\n');
  await outsideLoops(() => runLines(lines, { file: path, line: 1 }));
});

textBuiltin('mkdir', ['folder'], (path) => {
  if (lookup(resolvePath(cwd, path)) !== undefined) fail('already exists: ' + path);
  const { name, folder } = locate(path);
  if (typeof folder !== 'object') fail('no such folder: ' + path);
  if (name === '__proto__') fail('name not allowed: ' + path);
  folder[name] = {};
  save();
});

textBuiltin('rm', ['name'], (path) => {
  const target = resolvePath(cwd, path);
  const node = find(path);
  if (target.every((name, i) => cwd[i] === name)) fail('you are inside it: ' + path);
  if (typeof node === 'object' && Object.keys(node).length) fail('folder is not empty: ' + path);
  const { name, folder } = locate(path);
  delete folder[name];
  save();
});

textBuiltin('reset', [], () => {
  resetDisk();
  nextRandom = unseeded;
  globalScope.values.clear();
  cwd = ['home'];
  print('Disk restored.');
});
