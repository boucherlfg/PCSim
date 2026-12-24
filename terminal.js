// Reads the keyboard, runs commands and draws the screen.
const output = document.getElementById('output');
const promptLabel = document.getElementById('prompt');
const typed = document.getElementById('typed');
const input = document.getElementById('input');

const history = [];
let historyIndex = 0;

commands.clear = () => { output.textContent = ''; return ''; };

function promptText() {
  return '/' + cwd.join('/') + '> ';
}

// Keeps the line being typed visible, above any on-screen keyboard.
function showPrompt() {
  document.getElementById('line').scrollIntoView({ block: 'nearest' });
}

// Set while "ask" is waiting: calling it hands over the answer.
let answer = null;
let stopped = false;

commands.ask = async (arg) => {
  const [, name, question = '?'] = arg.match(/^([A-Za-z_]\w*)(?:\s+(.*))?$/) ?? [];
  if (!name) return 'ask: use ask <name> <question>';
  promptLabel.textContent = question + ' ';
  showPrompt();
  const reply = await new Promise((resolve) => { answer = resolve; });
  answer = null;
  if (reply.trim().toLowerCase() === 'exit') {
    stopped = true;
    return 'Stopped.';
  }
  variables.set(name, reply.trim());
  return '';
};

// Reads "if a = b then command", or "if a = b {" which starts a block.
function parseIf(line) {
  const start = '^if\\s+(.*?)\\s*(!=|=|<|>)\\s*(.*?)';
  const single = line.trim().match(new RegExp(start + '\\s+then(?:\\s+(.*))?$', 'i'));
  let parts = single;
  let command = single?.[4];
  if (!command || command === '{') {
    const opening = line.trim().match(new RegExp(start + '(?:\\s+then)?\\s*\\{$', 'i'));
    parts = opening ?? single;
    command = undefined;
  }
  if (!parts) return null;
  const [, left, op, right] = parts;
  return {
    holds: () => compare(expand(left), op, expand(right)),
    command,
    block: !command && line.trim().endsWith('{'),
  };
}

const opensBlock = (line) => parseIf(line)?.block === true;
const closesBlock = (line) => line.trim() === '}';
const USAGE = 'if: use if <a> = <b> then <command>, or if <a> = <b> {';

// Finds the "}" that matches the block opened at lines[start], or -1.
function findEnd(lines, start) {
  let depth = 0;
  for (let i = start; i < lines.length; i += 1) {
    if (opensBlock(lines[i])) depth += 1;
    else if (closesBlock(lines[i])) depth -= 1;
    if (depth === 0) return i;
  }
  return -1;
}

commands.if = async (arg) => {
  const condition = parseIf('if ' + arg);
  if (!condition?.command) return USAGE;
  if (condition.holds()) await execute(condition.command);
  return '';
};

// "if" gets its text as typed, so that it can expand each part itself.
const UNEXPANDED = ['if'];

// A program that runs itself would otherwise never stop.
const MAX_STEPS = 1000;
let steps = 0;

commands.run = async (arg) => {
  if (!arg) return 'run: which file?';
  const program = lookup(resolvePath(cwd, arg));
  if (program === undefined) return 'run: no such file: ' + arg;
  if (typeof program !== 'string') return 'run: that is a folder: ' + arg;
  return runLines(program.split('\n'));
};

// Runs the lines of a program, including "if ... { }" blocks.
async function runLines(lines) {
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    if (!line.trim() || line.trim().startsWith('#')) continue;
    if (stopped || steps > MAX_STEPS) return '';
    steps += 1;
    if (steps > MAX_STEPS) return 'run: stopped after ' + MAX_STEPS + ' lines';
    let message = '';
    if (opensBlock(line)) {
      const end = findEnd(lines, i);
      if (end === -1) return 'if: missing }';
      if (parseIf(line).holds()) message = await runLines(lines.slice(i + 1, end));
      i = end;
    } else if (closesBlock(line)) {
      message = '}: no matching if';
    } else if (parseIf(line) && !parseIf(line).command) {
      // Stop: the lines meant to be inside would otherwise always run.
      return USAGE;
    } else {
      await execute(line);
    }
    if (message) output.textContent += message + '\n';
  }
  return '';
}

// The lines of a block being typed at the prompt, until its "}".
let block = [];

function currentPrompt() {
  return block.length ? '... ' : promptText();
}

async function run(line) {
  output.textContent += currentPrompt() + line + '\n';
  steps = 0;
  stopped = false;
  if (block.length && line.trim().toLowerCase() === 'cancel') {
    block = [];
  } else if (block.length || opensBlock(line)) {
    block.push(line);
    if (findEnd(block, 0) === -1) return;
    const lines = block;
    block = [];
    const message = await runLines(lines);
    if (message) output.textContent += message + '\n';
  } else {
    await execute(line);
  }
}

// Runs one command and prints its result.
async function execute(line) {
  const [, name, arg = ''] = line.trim().match(/^(\S*)(?:\s+(.*))?$/);
  if (!name) return;
  const command = name.toLowerCase();
  const result = Object.hasOwn(commands, command)
    ? await commands[command](UNEXPANDED.includes(command) ? arg : expand(arg))
    : 'Unknown command: ' + name;
  if (result) output.textContent += result + '\n';
}

function setInput(value) {
  input.value = typed.textContent = value;
}

input.addEventListener('input', () => {
  typed.textContent = input.value;
  showPrompt();
});
input.addEventListener('keydown', (e) => {
  // Otherwise the Enter that runs "edit" would also type a line in the editor.
  if (e.key === 'Enter') e.preventDefault();
  if (e.key === 'Enter' && answer) {
    output.textContent += promptLabel.textContent + input.value + '\n';
    const reply = input.value;
    setInput('');
    promptLabel.textContent = promptText();
    answer(reply);
  } else if (e.key === 'Enter') {
    const line = input.value;
    if (line.trim()) history.push(line);
    historyIndex = history.length;
    setInput('');
    run(line).then(() => {
      promptLabel.textContent = currentPrompt();
      showPrompt();
    });
  } else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
    e.preventDefault();
    const step = e.key === 'ArrowUp' ? -1 : 1;
    historyIndex = Math.max(0, Math.min(history.length, historyIndex + step));
    setInput(history[historyIndex] ?? '');
  } else {
    return;
  }
  showPrompt();
});
// Keep the cursor at the end, since the real one is hidden.
input.addEventListener('selectionchange', () => {
  input.setSelectionRange(input.value.length, input.value.length);
});
document.addEventListener('click', () => {
  if (editor.hidden) input.focus({ preventScroll: true });
});
// Fires when a phone keyboard opens or closes.
window.visualViewport?.addEventListener('resize', showPrompt);
promptLabel.textContent = promptText();
input.focus();
