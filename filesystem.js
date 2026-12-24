// The pretend disk: an object is a folder, a string is a file.
const disk = {
  home: {
    'readme.txt': 'Welcome to PCSim.\nUse ls to look around, cd to move and cat to read.',
    documents: {
      'todo.txt': '1. Explore the disk\n2. Find the secret',
    },
    games: {},
  },
  system: {
    'version.txt': 'PCSim 0.1',
    logs: {
      'boot.log': 'memory ok\ndisk ok\nsecret: you found it',
    },
  },
};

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
