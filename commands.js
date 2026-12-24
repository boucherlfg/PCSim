// Each command gets the text after its name and returns what to print.
let cwd = ['home'];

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
async function writeFile(command, arg, append) {
  const [, path, text = ''] = arg.match(/^(\S+)(?:\s+(.*))?$/) ?? [];
  if (!path) return command + ': which file?';
  const problem = fileProblem(command, path);
  if (problem) return problem;
  const { name, folder } = locate(path);
  const old = lookup(resolvePath(cwd, path));
  const line = await fillIn(text);
  folder[name] = append && old !== undefined ? old + '\n' + line : line;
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
    'set <name> = <value> store a value: 5, "text", a sum',
    'set <name> = [a, b]  store an array',
    'set <name> = [1..5]  store a range of numbers',
    '                     name[0] is the first item,',
    '                     name.length counts them',
    'variables            write the name to use its value,',
    '                     "name" for the word itself',
    '                     echo "a" + name joins them',
    'random <name> <min> <max>',
    '                     store a random number',
    'ask <name> <question>',
    '                     wait for an answer (exit stops)',
    'if <a> = <b> then <command>',
    '                     also != < > & (and) | (or)',
    'if <a> = <b> {       run every line up to "}"',
    '                     (cancel abandons it)',
    'while <a> < <b> {    repeat lines while true',
    'for <x> in <array> { repeat lines for each item',
    'function f(a, b) {   make a function, end with "}"',
    'return <value>       give back a result',
    'set f = (a) => a * 2 a short function',
    'f(1, 2)              call a function',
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

  echo: (arg) => fillIn(arg),

  random: async (arg) => {
    const [, name, first, last] = arg.match(/^([A-Za-z_]\w*)\s+(\S+)\s+(\S+)$/) ?? [];
    const min = name && Number(asText(await evaluate(first)));
    const max = name && Number(asText(await evaluate(last)));
    if (!Number.isInteger(min) || !Number.isInteger(max) || min > max) {
      return 'random: use random <name> <min> <max>';
    }
    scope.set(name, String(min + Math.floor(Math.random() * (max - min + 1))));
    return '';
  },

  set: async (arg) => {
    const [, name, index, raw] = arg.match(/^([A-Za-z_]\w*)\s*(?:\[(.*?)\])?\s*=\s*(.*)$/) ?? [];
    if (!name) {
      // Stop a program here, before later lines use a value that was never set.
      throw new ScriptError('use set <name> = <value>');
    }
    const value = await evaluate(raw);

    if (index === undefined) {
      scope.set(name, value);
      return '';
    }
    // "set name[2] = value" changes one item of an array.
    const items = scope.get(name);
    if (!Array.isArray(items)) throw new ScriptError('not an array: ' + name);
    const position = Number(asText(await evaluate(index)));
    if (!Number.isInteger(position) || position < 0 || position > items.length) {
      throw new ScriptError('no such position: ' + index);
    }
    if (Array.isArray(value)) throw new ScriptError('an item cannot be a list');
    items[position] = value;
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
    globalScope.values.clear();
    cwd = ['home'];
    return 'Disk restored.';
  },
};
