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
// Thrown when the answer is "exit", to end the whole program.
class StopSignal {}
// Thrown by "return", to leave the function that is running.
class ReturnSignal {
  constructor(value) {
    this.value = value;
  }
}
// How many function calls are inside one another.
let calls = 0;

commands.ask = async (arg) => {
  const [, name, text = '?'] = arg.match(/^([A-Za-z_]\w*)(?:\s+(.*))?$/) ?? [];
  if (!name) return 'ask: use ask <name> <question>';
  const question = await fillIn(text);
  promptLabel.textContent = question + ' ';
  showPrompt();
  const reply = await new Promise((resolve) => { answer = resolve; });
  answer = null;
  if (reply.trim().toLowerCase() === 'exit') {
    throw new StopSignal();
  }
  scope.set(name, reply.trim());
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
    return async (body) => {
      if (await condition.holds()) await runLines(body);
    };
  }

  const loop = line.trim().match(/^while\s+(.*?)\s*\{$/i);
  const holds = loop && parseCondition(loop[1]);
  if (holds) {
    return async (body) => {
      while (await holds()) await repeat(body);
    };
  }

  const each = line.trim().match(/^for\s+([A-Za-z_]\w*)\s+in\s+(.+?)\s*\{$/i);
  if (each) {
    const [, name, text] = each;
    return async (body) => {
      const items = await evaluate(text);
      if (!Array.isArray(items)) throw new ScriptError('for needs an array: ' + text);
      for (const item of items) {
        scope.set(name, item);
        await repeat(body);
      }
    };
  }

  // "function name(a, b) {"
  const named = line.trim().match(/^function\s+([A-Za-z_]\w*)\s*\(([^()]*)\)\s*\{$/i);
  const namedParams = named && readParams(named[2]);
  if (namedParams) {
    return async (body) => scope.define(named[1], new FunctionValue(namedParams, body, named[1]));
  }

  // "set name = (a, b) => {" or "set name = a => {"
  const arrow = line.trim()
    .match(/^set\s+([A-Za-z_]\w*)\s*=\s*(?:\(([^()]*)\)|([A-Za-z_]\w*))\s*=>\s*\{$/i);
  const arrowParams = arrow && readParams(arrow[2] ?? arrow[3]);
  if (arrowParams) {
    return async (body) => scope.set(arrow[1], new FunctionValue(arrowParams, body));
  }
  return null;
}

// Counts one line, loop turn or call, so that nothing runs forever.
function countStep() {
  steps += 1;
  if (steps > MAX_STEPS) throw new ScriptError('stopped after ' + MAX_STEPS + ' lines');
}

// Runs one turn of a loop.
async function repeat(body) {
  countStep();
  await runLines(body);
}

// Runs a function and returns its result ("" if it returns nothing).
async function callFunction(fn, args) {
  if (!(fn instanceof FunctionValue)) throw new ScriptError('not a function: ' + asText(fn));
  if (args.length !== fn.params.length) {
    throw new ScriptError(asText(fn) + ' takes ' + fn.params.length + ' value(s), not ' + args.length);
  }
  // Pausing here stops deep recursion from overflowing the stack.
  await null;
  countStep();
  const caller = scope;
  scope = new Scope(fn.scope);
  fn.params.forEach((param, i) => scope.define(param, args[i]));
  calls += 1;
  try {
    if (typeof fn.body === 'string') return await evaluate(fn.body);
    await runLines(fn.body);
    return '';
  } catch (signal) {
    if (signal instanceof ReturnSignal) return signal.value;
    throw signal;
  } finally {
    calls -= 1;
    scope = caller;
  }
}

commands.return = async (arg) => {
  if (!calls) throw new ScriptError('return only works inside a function');
  throw new ReturnSignal(arg ? await evaluate(arg) : '');
};

const opensBlock = (line) => parseBlock(line) !== null;
const closesBlock = (line) => line.trim() === '}';

const USAGE = {
  if: 'if: use if <a> = <b> then <command>, or if <a> = <b> {',
  while: 'while: use while <a> < <b> {',
  for: 'for: use for <name> in <array> {',
  function: 'function: use function <name>(a, b) {',
};

// True for an "if", "while", "for" or "function" line that was not written correctly.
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
  if (await condition.holds()) await execute(condition.command);
  return '';
};

// These only work as blocks, so reaching them means the line was wrong.
commands.while = () => USAGE.while;
commands.for = () => USAGE.for;
commands.function = () => USAGE.function;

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
  await runLines(program.split('\n'));
  return '';
};

// Runs the lines of a program, including "{ }" blocks.
async function runLines(lines) {
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    if (!line.trim() || line.trim().startsWith('#')) continue;
    countStep();
    const block = parseBlock(line);
    if (block) {
      const end = findEnd(lines, i);
      if (end === -1) throw new ScriptError('missing }');
      await block(lines.slice(i + 1, end));
      i = end;
    } else if (closesBlock(line)) {
      throw new ScriptError('found } without a {');
    } else if (isBroken(line)) {
      // Stop: the lines meant to be inside would otherwise run just once.
      throw new ScriptError(USAGE[line.trim().split(/\s+/)[0].toLowerCase()]);
    } else {
      await execute(line);
    }
  }
}

// The lines of a block being typed at the prompt, until its "}".
let block = [];

function currentPrompt() {
  return block.length ? '... ' : promptText();
}

async function run(line) {
  output.textContent += currentPrompt() + line + '\n';
  steps = 0;
  calls = 0;
  scope = globalScope;
  try {
    if (block.length && line.trim().toLowerCase() === 'cancel') {
      block = [];
    } else if (block.length || opensBlock(line)) {
      block.push(line);
      if (findEnd(block, 0) === -1) return;
      const lines = block;
      block = [];
      await runLines(lines);
    } else {
      // A call typed at the prompt shows what it returns.
      await execute(line, true);
    }
  } catch (error) {
    if (error instanceof StopSignal) output.textContent += 'Stopped.\n';
    else if (error instanceof ScriptError) output.textContent += 'error: ' + error.message + '\n';
    else throw error;
  }
}

// Runs one command, or a function call, and prints its result.
async function execute(line, typedByUser = false) {
  const [, name, arg = ''] = line.trim().match(/^(\S*)(?:\s+(.*))?$/);
  if (!name) return;
  const command = name.toLowerCase();
  // A call has no space before "(": double(2) or list[0](2)
  const called = line.trim().match(/^([A-Za-z_]\w*)(?:\[[^\]]*\])*\(/)?.[1];
  let result;
  if (called && (scope.has(called) || !Object.hasOwn(commands, called.toLowerCase()))) {
    const value = asText(await evaluate(line));
    result = typedByUser ? value : '';
  } else if (Object.hasOwn(commands, command)) {
    result = await commands[command](arg);
  } else {
    result = 'Unknown command: ' + name;
  }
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
