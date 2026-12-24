// Each command gets the text after its name and returns what to print.
let cwd = ['home'];

const commands = {
  help: () => [
    'help         show this list',
    'ls [folder]  list a folder',
    'cd [folder]  change folder (no folder: go home)',
    'cat <file>   show a file',
    'clear        empty the screen',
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
};
