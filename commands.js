// Each command gets the text after its name and returns what to print.
let cwd = ['home'];

// Variables last until the page is reloaded.
const variables = new Map();

// Replaces each $name with its value (nothing if it was never set).
// A backslash keeps the dollar sign: \$name stays as the text "$name".
function expand(text) {
  return text.replace(/\\\$|\$([A-Za-z_]\w*)/g, (match, name) =>
    name === undefined ? '$' : variables.get(name) ?? '');
}

// Works out sums such as "(2 + 3) * 4". Other text is returned unchanged.
function calculate(text) {
  const number = '\\d+(?:\\.\\d+)?';
  const tokens = text.match(new RegExp(number + '|\\S', 'g')) ?? [];
  // A lone number stays as typed, so "007" keeps its zeros.
  if (/^\s*-?[\d.]*\s*$/.test(text)) return text;
  let position = 0;
  const take = (...wanted) => (wanted.includes(tokens[position]) ? tokens[position++] : null);

  // * and / bind tighter than + and -, and parentheses come first.
  function sum() {
    let value = product();
    for (let op = take('+', '-'); op; op = take('+', '-')) {
      value = op === '+' ? value + product() : value - product();
    }
    return value;
  }
  function product() {
    let value = single();
    for (let op = take('*', '/'); op; op = take('*', '/')) {
      value = op === '*' ? value * single() : value / single();
    }
    return value;
  }
  function single() {
    if (take('-')) return -single();
    if (take('(')) {
      const value = sum();
      if (!take(')')) throw new Error('missing )');
      return value;
    }
    const token = tokens[position++];
    if (!new RegExp('^' + number + '$').test(token)) throw new Error('not a number');
    return Number(token);
  }

  try {
    const value = sum();
    return position === tokens.length ? String(value) : text;
  } catch {
    return text;
  }
}

// Numbers are compared as numbers, everything else as text.
function compare(a, op, b) {
  if (op === '<' || op === '>') {
    if (a === '' || b === '') return false;
  }
  if (a !== '' && b !== '' && !isNaN(a) && !isNaN(b)) {
    a = Number(a);
    b = Number(b);
  }
  return { '=': a === b, '!=': a !== b, '<': a < b, '>': a > b }[op];
}

// Finds the folder that would hold a path, and the name inside it.
function locate(path) {
  const parts = resolvePath(cwd, path);
  const name = parts.pop();
  return { parts, name, folder: lookup(parts) };
}

// Says why a file cannot be saved at this path, or returns "".
function fileProblem(command, path) {
  const { name, folder } = locate(path);
  if (path.endsWith('/') || typeof lookup(resolvePath(cwd, path)) === 'object') {
    return command + ': that is a folder: ' + path;
  }
  if (typeof folder !== 'object') return command + ': no such folder: ' + path;
  if (name === '__proto__') return command + ': name not allowed';
  return '';
}

// Handles "write" and "append": both take a file name, then the text.
function writeFile(command, arg, append) {
  const [, path, text = ''] = arg.match(/^(\S+)(?:\s+(.*))?$/) ?? [];
  if (!path) return command + ': which file?';
  const problem = fileProblem(command, path);
  if (problem) return problem;
  const { name, folder } = locate(path);
  const old = lookup(resolvePath(cwd, path));
  folder[name] = append && old !== undefined ? old + '\n' + text : text;
  return save();
}

function save() {
  return saveDisk() ? '' : 'Warning: could not save, this change will be lost on reload.';
}

const commands = {
  help: () => [
    'help                 show this list',
    'ls [folder]          list a folder',
    'cd [folder]          change folder (no folder: go home)',
    'cat <file>           show a file',
    'mkdir <folder>       create a folder',
    'write <file> <text>  create or replace a file',
    'append <file> <text> add a line to a file',
    'edit <file>          open a file in the editor',
    'echo <text>          print text',
    'set <name> <value>   store a value, use it as $name',
    '                     sums work: (1 + 2) * 3',
    '                     write \\$name to keep the name itself',
    'random <name> <min> <max>',
    '                     store a random number',
    'ask <name> <question>',
    '                     wait for an answer (exit stops)',
    'if <a> = <b> then <command>',
    '                     also != < >',
    'if <a> = <b> {       run every line up to "}"',
    '                     (cancel abandons it)',
    'while <a> < <b> {    repeat lines while true',
    'for <i> = 1 to 5 {   repeat lines, counting',
    'run <file>           run the commands in a file',
    'rm <name>            delete a file or empty folder',
    'reset                restore the original disk',
    'clear                empty the screen',
  ].join('\n'),

  ls: (arg) => {
    const node = lookup(resolvePath(cwd, arg));
    if (node === undefined) return 'ls: no such file or folder: ' + arg;
    if (typeof node === 'string') return arg;
    return Object.entries(node)
      .map(([name, child]) => (typeof child === 'object' ? name + '/' : name))
      .join('\n');
  },

  cd: (arg) => {
    const target = arg ? resolvePath(cwd, arg) : ['home'];
    const node = lookup(target);
    if (node === undefined) return 'cd: no such folder: ' + arg;
    if (typeof node !== 'object') return 'cd: not a folder: ' + arg;
    cwd = target;
    return '';
  },

  cat: (arg) => {
    if (!arg) return 'cat: which file?';
    const node = lookup(resolvePath(cwd, arg));
    if (node === undefined) return 'cat: no such file: ' + arg;
    if (typeof node !== 'string') return 'cat: that is a folder: ' + arg;
    return node;
  },

  mkdir: (arg) => {
    if (!arg) return 'mkdir: which folder?';
    const { name, folder } = locate(arg);
    if (lookup(resolvePath(cwd, arg)) !== undefined) return 'mkdir: already exists: ' + arg;
    if (typeof folder !== 'object') return 'mkdir: no such folder: ' + arg;
    if (name === '__proto__') return 'mkdir: name not allowed';
    folder[name] = {};
    return save();
  },

  write: (arg) => writeFile('write', arg, false),

  append: (arg) => writeFile('append', arg, true),

  echo: (arg) => arg,

  random: (arg) => {
    const match = arg.match(/^([A-Za-z_]\w*)\s+(-?\d+)\s+(-?\d+)$/);
    const [min, max] = match ? [Number(match[2]), Number(match[3])] : [];
    if (!match || min > max) return 'random: use random <name> <min> <max>';
    variables.set(match[1], String(min + Math.floor(Math.random() * (max - min + 1))));
    return '';
  },

  set: (arg) => {
    const [, name, value = ''] = arg.match(/^([A-Za-z_]\w*)(?:\s+(.*))?$/) ?? [];
    if (!name) return 'set: use set <name> <value>';
    variables.set(name, calculate(value));
    return '';
  },

  rm: (arg) => {
    if (!arg) return 'rm: what should be deleted?';
    const target = resolvePath(cwd, arg);
    const node = lookup(target);
    if (node === undefined) return 'rm: no such file or folder: ' + arg;
    if (target.every((name, i) => cwd[i] === name)) return 'rm: you are inside it: ' + arg;
    if (typeof node === 'object' && Object.keys(node).length) return 'rm: folder is not empty: ' + arg;
    const { name, folder } = locate(arg);
    delete folder[name];
    return save();
  },

  reset: () => {
    resetDisk();
    variables.clear();
    cwd = ['home'];
    return 'Disk restored.';
  },
};
