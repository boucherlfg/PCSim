// Each command gets the text after its name and returns what to print.
let cwd = ['home'];

// Finds the folder that would hold a path, and the name inside it.
function locate(path) {
  const parts = resolvePath(cwd, path);
  const name = parts.pop();
  return { parts, name, folder: lookup(parts) };
}

// Handles "write" and "append": both take a file name, then the text.
function writeFile(command, arg, append) {
  const [, path, text = ''] = arg.match(/^(\S+)(?:\s+(.*))?$/) ?? [];
  if (!path) return command + ': which file?';
  const { name, folder } = locate(path);
  const old = lookup(resolvePath(cwd, path));
  if (path.endsWith('/') || typeof old === 'object') {
    return command + ': that is a folder: ' + path;
  }
  if (typeof folder !== 'object') return command + ': no such folder: ' + path;
  if (name === '__proto__') return command + ': name not allowed';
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
    'echo <text>          print text',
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
    cwd = ['home'];
    return 'Disk restored.';
  },
};
