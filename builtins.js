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
  'if a == b then ... else ...',
  '                          also != < > <= >= & (and) | (or)',
  'if a == b {               run every line up to "}"',
  '} else if a == c {        otherwise, try this',
  '} else {                  otherwise',
  'while a < b {             repeat lines while true',
  'for x in array {          repeat lines for each item',
  'break, continue           leave a loop, or skip to the next turn',
  'function f(a, b) {        make a function, end with "}"',
  'return value              give back a result',
  'args                      what a program was given: run("file", a, b)',
  '/system/bin/x.run         a program that can be called as x(a, b)',
  'set p = async run("file") run in the background; ps(), kill(p)',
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
  const bin = lookup(['system', 'bin']);
  const programs = Object.keys(typeof bin === 'object' ? bin : {})
    .filter((name) => name.endsWith('.run'))
    .map((name) => name.slice(0, -4) + '(...args)');
  return [
    ...[...builtinScope.values.values(), ...globalScope.values.values()]
      .filter((value) => value instanceof FunctionValue && value.name)
      .map((value) => asText(value).replace('function ', '')),
    ...programs,
  ];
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
textBuiltin('clear', [], () => {
  job.placed = false;
  clearScreen();
});

textBuiltin('cursor', ['column', 'row'], (column, row) => {
  const x = Number(column);
  const y = Number(row);
  if (!Number.isInteger(x) || !Number.isInteger(y) || x < 0 || y < 0
      || x > MAX_COLUMN || y > MAX_ROW) {
    fail('use cursor(column, row), from (0, 0) to (' + MAX_COLUMN + ', ' + MAX_ROW + ')');
  }
  job.placed = true;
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

textBuiltin('edit', ['file'], (path) => {
  if (job !== shell) fail('a background process cannot open the editor');
  return openEditor(path);
});

// The path of the program called "name", if there is one in /system/bin.
function findProgram(name) {
  const path = '/system/bin/' + name + '.run';
  return typeof lookup(resolvePath(cwd, path)) === 'string' ? path : null;
}

// Runs a file of commands. Started from the prompt it gets variables of its
// own; started by a program it shares that program's. Either way "args" holds
// what it was given, and "return" hands back a result.
async function runProgram(path, args) {
  // Pausing here stops a program that runs itself from overflowing the stack.
  await null;
  const lines = readFile(path).split('\n');
  countStep();
  const caller = scope;
  const fromProgram = program;
  if (fromProgram) {
    scope = new SharedScope(caller, args);
  } else {
    scope = new Scope(builtinScope);
    scope.define('args', args);
  }
  program = true;
  calls += 1;
  try {
    await outsideLoops(() => runLines(lines, { file: path, line: 1 }));
    return '';
  } catch (signal) {
    if (signal instanceof ReturnSignal) return signal.value;
    throw signal;
  } finally {
    calls -= 1;
    scope = caller;
    program = fromProgram;
  }
}

builtin('run', ['file', '...args'], (file, ...args) => runProgram(asText(file), args));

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

// These change the array they are given, as the methods of a C# List do.
function needArray(value) {
  if (!Array.isArray(value)) fail('not an array: ' + asText(value));
  return value;
}

// A position in an array or text, from 0 up to and including "last".
function needPosition(value, last) {
  const position = Number(asText(value));
  if (!Number.isInteger(position) || position < 0 || position > last) {
    fail('no such position: ' + asText(value));
  }
  return position;
}

function grow(array, position, values) {
  needArray(array);
  if (array.length + values.length > MAX_ITEMS) fail('that list is too long');
  array.splice(position, 0, ...values);
  return array;
}

// Where an item is in an array, or a piece of text in a text. -1 if nowhere.
function position(within, value) {
  if (Array.isArray(within)) return within.findIndex((item) => compare(item, '==', value));
  return asText(within).indexOf(asText(value));
}

builtin('length', ['value'], (value) => {
  if (!isList(value)) fail('not an array or text: ' + asText(value));
  return String(value.length);
});
builtin('push', ['array', '...values'], (array, ...values) =>
  grow(array, needArray(array).length, values));
builtin('pop', ['array'], (array) => {
  if (!needArray(array).length) fail('the array is empty');
  return array.pop();
});
builtin('insert', ['array', 'position', 'value'], (array, at, value) =>
  grow(array, needPosition(at, needArray(array).length), [value]));
builtin('removeAt', ['array', 'position'], (array, at) =>
  array.splice(needPosition(at, needArray(array).length - 1), 1)[0]);
// Removes the first item equal to the value. Gives 1 if there was one, else 0.
builtin('remove', ['array', 'value'], (array, value) => {
  const at = position(needArray(array), value);
  if (at === -1) return '0';
  array.splice(at, 1);
  return '1';
});
builtin('indexOf', ['value', 'item'], (within, value) => String(position(within, value)));
builtin('contains', ['value', 'item'], (within, value) =>
  (position(within, value) === -1 ? '0' : '1'));

builtin('join', ['array', 'separator?'], (array, separator = '') =>
  needArray(array).map(asText).join(asText(separator)));
textBuiltin('split', ['text', 'separator?'], (text, separator = ' ') => {
  const parts = separator === '' ? Array.from(text) : text.split(separator);
  if (parts.length > MAX_ITEMS) fail('that list is too long');
  return parts;
});
textBuiltin('substring', ['text', 'start', 'count?'], (text, start, count) => {
  const from = needPosition(start, text.length);
  const length = count === undefined ? text.length - from : needPosition(count, text.length - from);
  return text.slice(from, from + length);
});
textBuiltin('replace', ['text', 'old', 'new'], (text, old, replacement) => {
  if (old === '') fail('replace needs some text to look for');
  return text.split(old).join(replacement);
});
textBuiltin('upper', ['text'], (text) => text.toUpperCase());
textBuiltin('lower', ['text'], (text) => text.toLowerCase());
textBuiltin('trim', ['text'], (text) => text.trim());

// The processes started with "async run(...)".
textBuiltin('ps', [], () => [...processes].map(([id, { name }]) => id + ' ' + name));
builtin('kill', ['process'], (which) => {
  const id = which instanceof ProcessValue ? which.job.id : Number(asText(which));
  if (!killProcess(id)) fail('no such process: ' + asText(which));
});

textBuiltin('reset', [], () => {
  for (const id of [...processes.keys()]) killProcess(id);
  resetDisk();
  nextRandom = unseeded;
  globalScope.values.clear();
  cwd = ['home'];
  print('Disk restored.');
});
