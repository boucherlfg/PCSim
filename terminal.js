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

commands.if = async (arg) => {
  const parts = arg.match(/^(.*?)\s*(!=|=|<|>)\s*(.*?)\s+then\s+(.+)$/);
  if (!parts) return 'if: use if <a> = <b> then <command>';
  const [, left, op, right, command] = parts;
  if (compare(expand(left), op, expand(right))) await execute(command);
  return '';
};

// These get their text as typed: "write" and "append" so that programs can
// contain $names, and "if" so that it can expand each part itself.
const UNEXPANDED = ['write', 'append', 'if'];

// A program that runs itself would otherwise never stop.
const MAX_STEPS = 1000;
let steps = 0;

commands.run = async (arg) => {
  if (!arg) return 'run: which file?';
  const program = lookup(resolvePath(cwd, arg));
  if (program === undefined) return 'run: no such file: ' + arg;
  if (typeof program !== 'string') return 'run: that is a folder: ' + arg;
  for (const line of program.split('\n')) {
    if (!line.trim() || line.trim().startsWith('#')) continue;
    if (stopped || steps > MAX_STEPS) return '';
    steps += 1;
    if (steps > MAX_STEPS) return 'run: stopped after ' + MAX_STEPS + ' lines';
    await execute(line);
  }
  return '';
};

async function run(line) {
  output.textContent += promptText() + line + '\n';
  steps = 0;
  stopped = false;
  await execute(line);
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
      promptLabel.textContent = promptText();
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
document.addEventListener('click', () => input.focus({ preventScroll: true }));
// Fires when a phone keyboard opens or closes.
window.visualViewport?.addEventListener('resize', showPrompt);
promptLabel.textContent = promptText();
input.focus();
