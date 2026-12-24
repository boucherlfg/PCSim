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
  const [, name, text = '?'] = arg.match(/^([A-Za-z_]\w*)(?:\s+(.*))?$/) ?? [];
  if (!name) return 'ask: use ask <name> <question>';
  const question = fillIn(text);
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

// Reads "if <condition> then command", or "if <condition> {" which starts a block.
function parseIf(line) {
  const text = line.trim();
  // Searching the masked text ignores "then" and "{" inside quotes.
  const masked = mask(text);
  const head = masked.match(/^if\s+/i);
  if (!head) return null;
  const opening = masked.match(/(?:\s+then)?\s*\{$/i);
  const then = masked.match(/\s+then(?:\s+|$)/i);
  const block = opening !== null && (!then || then.index >= opening.index);
  if (!block && !then) return null;
  const holds = parseCondition(text.slice(head[0].length, block ? opening.index : then.index));
  if (!holds) return null;
  return { holds, command: block ? undefined : text.slice(then.index + then[0].length), block };
}

// Each of these reads the first line of a block and says how to run its body.
function parseBlock(line) {
  const condition = parseIf(line);
  if (condition?.block) {
    return async (body) => (condition.holds() ? runLines(body) : '');
  }

  const loop = line.trim().match(/^while\s+(.*?)\s*\{$/i);
  const holds = loop && parseCondition(loop[1]);
  if (holds) {
    return async (body) => {
      while (holds()) {
        const message = await repeat(body);
        if (message !== null) return message;
      }
      return '';
    };
  }

  const each = line.trim().match(/^for\s+([A-Za-z_]\w*)\s+in\s+(.+?)\s*\{$/i);
  if (each) {
    const [, name, text] = each;
    return async (body) => {
      const items = readList(text) ?? evaluate(text);
      if (!Array.isArray(items)) throw new ScriptError('for needs an array: ' + text);
      for (const item of items) {
        variables.set(name, item);
        const message = await repeat(body);
        if (message !== null) return message;
      }
      return '';
    };
  }
  return null;
}

// Counts one line or loop turn. Returns null to carry on, or why not to.
function countStep() {
  if (stopped || steps > MAX_STEPS) return '';
  steps += 1;
  return steps > MAX_STEPS ? 'stopped after ' + MAX_STEPS + ' lines' : null;
}

// Runs one turn of a loop. Returns null to carry on looping.
async function repeat(body) {
  const limit = countStep();
  if (limit !== null) return limit;
  const message = await runLines(body);
  if (message) output.textContent += message + '\n';
  return null;
}

const opensBlock = (line) => parseBlock(line) !== null;
const closesBlock = (line) => line.trim() === '}';

const USAGE = {
  if: 'if: use if <a> = <b> then <command>, or if <a> = <b> {',
  while: 'while: use while <a> < <b> {',
  for: 'for: use for <name> in <array> {',
};

// True for an "if", "while" or "for" line that was not written correctly.
function isBroken(line) {
  const word = line.trim().split(/\s+/)[0].toLowerCase();
  return Object.hasOwn(USAGE, word) && !opensBlock(line) && !parseIf(line)?.command;
}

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
  if (!condition?.command) return USAGE.if;
  if (condition.holds()) await execute(condition.command);
  return '';
};

// Loops only work as blocks, so reaching these means the line was wrong.
commands.while = () => USAGE.while;
commands.for = () => USAGE.for;


// An endless loop or a program that runs itself would otherwise never stop.
const MAX_STEPS = 10000;
let steps = 0;

commands.run = async (arg) => {
  // Pausing here stops a program that runs itself from overflowing the stack.
  await null;
  if (!arg) return 'run: which file?';
  const program = lookup(resolvePath(cwd, arg));
  if (program === undefined) return 'run: no such file: ' + arg;
  if (typeof program !== 'string') return 'run: that is a folder: ' + arg;
  return runLines(program.split('\n'));
};

// Runs the lines of a program, including "{ }" blocks.
async function runLines(lines) {
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    if (!line.trim() || line.trim().startsWith('#')) continue;
    const limit = countStep();
    if (limit !== null) return limit;
    let message = '';
    const block = parseBlock(line);
    if (block) {
      const end = findEnd(lines, i);
      if (end === -1) return 'missing }';
      message = await block(lines.slice(i + 1, end));
      i = end;
    } else if (closesBlock(line)) {
      message = 'found } without a {';
    } else if (isBroken(line)) {
      // Stop: the lines meant to be inside would otherwise run just once.
      stopped = true;
      return USAGE[line.trim().split(/\s+/)[0].toLowerCase()];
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
  try {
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
  } catch (error) {
    if (!(error instanceof ScriptError)) throw error;
    output.textContent += 'error: ' + error.message + '\n';
  }
}

// Runs one command and prints its result.
async function execute(line) {
  const [, name, arg = ''] = line.trim().match(/^(\S*)(?:\s+(.*))?$/);
  if (!name) return;
  const command = name.toLowerCase();
  const result = Object.hasOwn(commands, command)
    ? await commands[command](arg)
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
