// The functions that come with the machine: print, ls, read, write and so on.
// They live in a scope around the global one, so a program can pass them
// around or replace them with its own.
let cwd = ['home'];

const HELP = [
  'print(value, ...)      show values',
  'ask("question")        wait for an answer (exit stops)',
  'random(1, 10)          a random whole number',
  '',
  'ls("folder")           list a folder',
  'cd("folder")           change folder, cd() goes home',
  'read("file")           the text of a file',
  'write("file", text)    create or replace a file',
  'append("file", text)   add a line to a file',
  'edit("file")           open a file in the editor',
  'run("file")            run a program',
  'mkdir("folder")        create a folder',
  'rm("name")             delete a file or empty folder',
  'reset()                restore the original disk',
  'clear()                empty the screen',
  '',
  'set name = value       5, "text", a sum, [a, b], [1..5]',
  '                       in text: \\n new line, \\" quote, \\\\ backslash',
  '                       name[0] is the first item,',
  '                       name.length counts them',
  'if a = b then ...      also != < > & (and) | (or)',
  'if a = b {             run every line up to "}"',
  'while a < b {          repeat lines while true',
  'for x in array {       repeat lines for each item',
  'break                  leave the loop',
  'continue               skip to the next turn',
  'function f(a, b) {     make a function, end with "}"',
  'return value           give back a result',
  'set f = (a) => a * 2   a short function',
  '',
  'Type cancel to abandon a block you are typing.',
].join('\n');

function print(text) {
  output.textContent += text + '\n';
}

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
textBuiltin('help', [], () => print(HELP));
textBuiltin('clear', [], () => {
  output.textContent = '';
});

textBuiltin('ask', ['question?'], (question = '?') => askUser(question));

textBuiltin('random', ['min', 'max'], (first, last) => {
  const min = Number(first);
  const max = Number(last);
  if (!Number.isInteger(min) || !Number.isInteger(max) || min > max) {
    fail('use random(min, max) with whole numbers');
  }
  return String(min + Math.floor(Math.random() * (max - min + 1)));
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
  await outsideLoops(() => runLines(readFile(path).split('\n')));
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
  globalScope.values.clear();
  cwd = ['home'];
  print('Disk restored.');
});
