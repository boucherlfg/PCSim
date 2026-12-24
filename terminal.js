// Reads the keyboard, runs programs and draws the screen.
const promptLabel = document.getElementById('prompt');
const typed = document.getElementById('typed');
const input = document.getElementById('input');

const history = [];
let historyIndex = 0;

function promptText() {
  return '/' + (shell?.folder ?? cwd).join('/') + '> ';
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
// Thrown by "break" and "continue".
class BreakSignal {}
class ContinueSignal {}
// How many function calls, and loops, are running inside one another.
let calls = 0;
let loops = 0;
// True inside a program, false for what is typed at the prompt.
let program = false;

const stopButton = document.getElementById('stop');
// True while a line, and any program it starts, is being run.
let running = false;

// Once a program calls key(), what is typed goes to it and not to the prompt.
let readingKeys = false;
let lastKey = '';

function readKey() {
  // The keyboard belongs to the program at the prompt.
  if (job !== shell) return '';
  if (!readingKeys) {
    readingKeys = true;
    lastKey = '';
    setInput('');
  }
  const key = lastKey;
  lastKey = '';
  return key;
}

async function pause(milliseconds) {
  if (job === shell) stopButton.hidden = false;
  await suspend(new Promise((resolve) => setTimeout(resolve, milliseconds)));
  // A loop that pauses is not a runaway one, and can be stopped by hand.
  job.steps = 0;
}

function stopProgram() {
  shell?.stop();
  answer = null;
}

// Questions are asked one after the other, even by tasks running together.
let lastQuestion = Promise.resolve();

function inTurn(action) {
  const result = lastQuestion.then(action);
  lastQuestion = result.catch(() => {});
  return result;
}

async function askUser(question) {
  if (job !== shell) throw new ScriptError('a background process cannot ask');
  const reply = await suspend(inTurn(async () => {
    promptLabel.textContent = question + ' ';
    showPrompt();
    const text = await new Promise((resolve) => { answer = resolve; });
    answer = null;
    return text;
  }));
  if (reply.trim().toLowerCase() === 'exit') throw new StopSignal();
  return reply.trim();
}

// Reads "if <condition> then statement", or "if <condition> {" which starts a block.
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
    return async (body, origin) => {
      if (await condition.holds()) await runLines(body, origin);
    };
  }

  const loop = line.trim().match(/^while\s+(.*?)\s*\{$/i);
  const holds = loop && parseCondition(loop[1]);
  if (holds) {
    return async (body, origin) => {
      while (await holds()) {
        if (!await repeat(body, origin)) break;
      }
    };
  }

  const each = line.trim().match(/^for\s+([A-Za-z_]\w*)\s+in\s+(.+?)\s*\{$/i);
  if (each) {
    const [, name, text] = each;
    return async (body, origin) => {
      const items = await evaluate(text);
      if (!Array.isArray(items)) throw new ScriptError('for needs an array: ' + text);
      for (const item of [...items]) {
        scope.set(name, item);
        if (!await repeat(body, origin)) break;
      }
    };
  }

  // "function name(a, b) {", with "async" in front or not
  const named = line.trim()
    .match(/^(async\s+)?function\s+([A-Za-z_]\w*)\s*\(([^()]*)\)\s*\{$/i);
  const namedParams = named && readParams(named[3]);
  if (namedParams) {
    return async (body, origin) => {
      const made = new FunctionValue(namedParams, body, named[2], origin);
      made.isAsync = Boolean(named[1]);
      scope.define(named[2], made);
    };
  }

  // "set name = (a, b) => {" or "set name = a => {"
  const arrow = line.trim()
    .match(/^set\s+([A-Za-z_]\w*)\s*=\s*(async\s+)?(?:\(([^()]*)\)|([A-Za-z_]\w*))\s*=>\s*\{$/i);
  const arrowParams = arrow && readParams(arrow[3] ?? arrow[4]);
  if (arrowParams) {
    return async (body, origin) => {
      const made = new FunctionValue(arrowParams, body, '', origin);
      made.isAsync = Boolean(arrow[2]);
      scope.set(arrow[1], made);
    };
  }
  return null;
}

// An endless loop or a program that runs itself would otherwise never stop.
const MAX_STEPS = 10000;

// Counts one line, loop turn or call, so that nothing runs forever.
function countStep() {
  if (job.killed) throw new StopSignal();
  job.steps += 1;
  if (job.steps > MAX_STEPS) throw new ScriptError('stopped after ' + MAX_STEPS + ' lines');
}

// Runs one turn of a loop. Returns false if "break" ended the loop.
async function repeat(body, origin) {
  countStep();
  loops += 1;
  try {
    await runLines(body, origin);
  } catch (signal) {
    if (signal instanceof BreakSignal) return false;
    if (!(signal instanceof ContinueSignal)) throw signal;
  } finally {
    loops -= 1;
  }
  return true;
}

// A function or a program cannot break out of a loop that is around it.
async function outsideLoops(action) {
  const around = loops;
  loops = 0;
  try {
    return await action();
  } finally {
    loops = around;
  }
}

// Runs a function and returns its result ("" if it returns nothing).
async function callFunction(fn, args) {
  if (!(fn instanceof FunctionValue)) throw new ScriptError('not a function: ' + asText(fn));
  fn.check(args.length);
  if (fn instanceof ProgramValue) return runProgram(fn.path, args);
  if (fn instanceof BuiltinFunction) return await fn.action(...args) ?? '';
  if (fn.isAsync) return startTask(() => invoke(fn, args));
  return invoke(fn, args);
}

async function invoke(fn, args) {
  // Pausing here stops deep recursion from overflowing the stack.
  await null;
  countStep();
  const caller = scope;
  scope = new Scope(fn.scope);
  fn.params.forEach((param, i) => scope.define(param, args[i]));
  calls += 1;
  try {
    if (typeof fn.body === 'string') return await evaluate(fn.body);
    await outsideLoops(() => runLines(fn.body, fn.origin));
    return '';
  } catch (signal) {
    if (signal instanceof ReturnSignal) return signal.value;
    throw signal;
  } finally {
    calls -= 1;
    scope = caller;
  }
}

const opensBlock = (line) => parseBlock(line) !== null;
const closesBlock = (line) => line.trim() === '}';

const USAGE = {
  if: 'use if <a> == <b> then ..., or if <a> == <b> {',
  while: 'use while <a> < <b> {',
  for: 'use for <name> in <array> {',
  function: 'use function <name>(a, b) {',
  else: 'write } else { or } else if <a> == <b> {, right after the block of an if',
  async: 'use async function <name>(a, b) {',
};

// True for an "if", "while", "for" or "function" line that was not written correctly.
function isBroken(line) {
  const word = line.trim().split(/\s+/)[0].toLowerCase();
  return Object.hasOwn(USAGE, word) && !opensBlock(line) && !parseIf(line)?.command;
}

// "else {" or "else if <condition> {", with or without the "}" in front.
function parseElse(line) {
  const text = line.trim();
  const found = mask(text).match(/^(\}\s*)?else(\s+if\s+(.*?))?(?:\s+then)?\s*\{$/i);
  if (!found) return null;
  const [, closing, elseIf] = found;
  if (!elseIf) return { closes: Boolean(closing), holds: null };
  const condition = parseIf(text.slice(text.search(/if/i)).replace(/\{$/, '{'));
  if (!condition) throw new ScriptError(USAGE.if);
  return { closes: Boolean(closing), holds: condition.holds };
}

const startsElse = (line) => /^else\b/i.test(line.trim());

// Finds the parts of the block opened at lines[start]: one, or more with
// "else". Returns null if its last "}" is missing.
function findBlock(lines, start) {
  const parts = [{ at: start, from: start + 1 }];
  let depth = 0;
  for (let i = start; i < lines.length; i += 1) {
    const line = stripComment(lines[i]).trim();
    if (/^\}\s*else\b/i.test(line)) {
      // Closes one part and opens the next, so the depth stays the same.
      if (depth === 1) {
        parts.at(-1).to = i;
        parts.push({ at: i, from: i + 1 });
      }
      continue;
    }
    if (opensBlock(line) || (startsElse(line) && line.endsWith('{'))) depth += 1;
    else if (closesBlock(line)) depth -= 1;
    if (depth > 0) continue;
    parts.at(-1).to = i;
    // "else" may also be on the line after the "}".
    let next = i + 1;
    while (next < lines.length && !stripComment(lines[next]).trim()) next += 1;
    const following = stripComment(lines[next] ?? '').trim();
    if (!startsElse(following) || !following.endsWith('{')) return { end: i, parts };
    parts.push({ at: next, from: next + 1 });
    depth = 1;
    i = next;
  }
  return null;
}

// Runs the first part of an "if ... else" block whose condition holds.
async function runChoice(lines, parts, origin) {
  // Read every "else" line first, so that a mistake in one is always found.
  const choices = parts.map((part, index) => {
    const line = lines[part.at];
    const choice = index ? parseElse(line) : parseIf(line);
    if (!choice) throw atLine(new ScriptError(USAGE.else), lines, part.at, origin);
    if (index && index < parts.length - 1 && !choice.holds) {
      throw atLine(new ScriptError('"else" must come last'), lines, part.at, origin);
    }
    return { ...part, holds: choice.holds };
  });
  for (const { at, from, to, holds } of choices) {
    let chosen;
    try {
      chosen = !holds || await holds();
    } catch (error) {
      throw atLine(error, lines, at, origin);
    }
    if (chosen) {
      await runLines(lines.slice(from, to), inside(origin, from));
      return;
    }
  }
}

// The origin of the lines of a block that starts at lines[from].
const inside = (origin, from) => origin && { file: origin.file, line: origin.line + from };

// Notes on an error which line it happened on, if it is not yet known.
function atLine(error, lines, index, origin) {
  if (origin && error instanceof ScriptError && !error.where) {
    error.where = { file: origin.file, line: origin.line + index, text: lines[index].trim() };
  }
  return error;
}

// Runs the lines of a program, including "{ }" blocks. The origin says which
// file they come from (null if they were typed) and the number of the first one.
async function runLines(source, origin) {
  const lines = source.map(stripComment);
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    if (!line.trim()) continue;
    try {
      countStep();
      const block = parseBlock(line);
      if (block) {
        const found = findBlock(lines, i);
        if (!found) throw new ScriptError('missing }');
        const { end, parts } = found;
        if (parts.length === 1) {
          await block(lines.slice(i + 1, end), inside(origin, i + 1));
        } else if (parseIf(line)?.block) {
          await runChoice(lines, parts, origin);
        } else {
          throw new ScriptError('"else" only works after "if"');
        }
        i = end;
      } else if (closesBlock(line)) {
        throw new ScriptError('found } without a {');
      } else {
        await execute(line);
      }
    } catch (error) {
      // The innermost line is the one to report, so it is only noted once.
      atLine(error, lines, i, origin);
      throw error;
    }
  }
}

// What to print for a mistake, with the line it was found on if there is one.
function describe(error) {
  const { where } = error;
  if (!where) return 'error: ' + error.message;
  const place = where.file ? 'in ' + where.file + ', line ' : 'on line ';
  return 'error ' + place + where.line + ': ' + error.message + '\n  ' + where.text;
}

// A long array typed at the prompt is shown with one item per line.
function show(value) {
  const text = asText(value);
  return Array.isArray(value) && text.length > 60 ? value.map(asText).join('\n') : text;
}

// What the old commands are called now.
const RENAMED = { echo: 'print', cat: 'read' };

// Runs one line that does not start a block: a statement or a value.
// A value typed at the prompt is shown.
async function execute(line, typedByUser = false) {
  const text = line.trim();
  if (!text) return;

  if (/^set(\s|$)/i.test(text)) {
    const value = await evaluate(text);
    if (typedByUser && value !== '') print(show(value));
  } else if (/^(break|continue)$/i.test(text)) {
    const word = text.toLowerCase();
    if (!loops) throw new ScriptError(word + ' only works inside a loop');
    throw word === 'break' ? new BreakSignal() : new ContinueSignal();
  } else if (startsElse(text) || /^\}\s*else\b/i.test(text)) {
    throw new ScriptError(USAGE.else);
  } else if (/^return(?![\w])/i.test(text)) {
    if (!calls) throw new ScriptError('return only works inside a function');
    const result = text.slice('return'.length).trim();
    throw new ReturnSignal(result ? await evaluate(result) : '');
  } else if (/^(if|while|for|function|async\s+function)\s/i.test(text)) {
    const condition = parseIf(text);
    // Stop: the lines meant to be inside a block would otherwise run just once.
    if (!condition?.command) {
      const usage = USAGE[text.split(/\s+/)[0].toLowerCase()];
      // A lone "=" is the likeliest mistake in a condition.
      const lone = /(?<![=!<>])=(?![=>])/.test(mask(text));
      throw new ScriptError(usage + (lone ? ' (compare with ==, not =)' : ''));
    }
    // "if a == b then this else that"
    const { command } = condition;
    const other = mask(command).match(/\s+else(\s+|$)/i);
    if (await condition.holds()) await execute(other ? command.slice(0, other.index) : command);
    else if (other) await execute(command.slice(other.index + other[0].length));
  } else {
    // Help with commands typed the old way, such as  cd games
    const [, word, rest] = text.match(/^([A-Za-z_]\w*)(?:\s+(.*))?$/) ?? [];
    const current = RENAMED[word] ?? word;
    const isCommand = builtinScope.has(current) && !globalScope.values.has(word);
    if (isCommand && !/^[-+*\/=\[.(]/.test(rest ?? '')) {
      throw new ScriptError('write it as a function: ' + current + '(...)');
    }
    const value = await evaluate(text);
    if (typedByUser && value !== '') print(show(value));
  }
}

// The lines of a block being typed at the prompt, until its "}".
let block = [];

function currentPrompt() {
  return block.length ? '... ' : promptText();
}

async function run(typedLine) {
  running = true;
  // Processes only run between lines, so this does not wait.
  await takeTurn();
  startShell();
  print(currentPrompt() + typedLine);
  const line = stripComment(typedLine);
  calls = 0;
  loops = 0;
  program = false;
  scope = globalScope;
  let stopped = false;
  // An error or "Stopped." starts on its own line, without writing over anything.
  const report = (error) => {
    if (!(error instanceof StopSignal || error instanceof ScriptError)) throw error;
    if (error instanceof StopSignal && stopped) return;
    stopped ||= error instanceof StopSignal;
    moveCursorToEnd();
    print(error instanceof StopSignal ? 'Stopped.' : describe(error));
  };
  try {
    try {
      if (block.length && line.trim().toLowerCase() === 'cancel') {
        block = [];
      } else if (block.length || opensBlock(line)) {
        block.push(line);
        if (!findBlock(block, 0)) return;
        const lines = block;
        block = [];
        await runLines(lines, { file: null, line: 1 });
      } else {
        await execute(line, true);
      }
    } catch (error) {
      report(error);
      // "exit" and Stop end the tasks too.
      if (error instanceof StopSignal) shell.stop();
    }
    (await finishTasks()).forEach(report);
  } finally {
    running = false;
    readingKeys = false;
    stopButton.hidden = true;
    // The next line typed goes below everything, wherever the cursor was left.
    moveCursorToEnd();
    leave();
    releaseTurn();
  }
}

function setInput(value) {
  input.value = typed.textContent = value;
}

input.addEventListener('input', () => {
  // While "ask" waits, typing is the answer.
  if (readingKeys && !answer) {
    // Phone keyboards only report what was typed here, not in "keydown".
    lastKey = Array.from(input.value).at(-1)?.toLowerCase() ?? lastKey;
    setInput('');
    return;
  }
  typed.textContent = input.value;
  showPrompt();
});
input.addEventListener('keydown', (e) => {
  // Otherwise the Enter that runs "edit" would also type a line in the editor.
  if (e.key === 'Enter') e.preventDefault();
  if (e.key === 'Enter' && answer) {
    print(promptLabel.textContent + input.value);
    const reply = input.value;
    setInput('');
    promptLabel.textContent = promptText();
    answer(reply);
  } else if (e.key === 'Enter' && running) {
    // Keep what was typed until the program has finished.
    return;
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
stopButton.addEventListener('click', stopProgram);
document.addEventListener('keydown', (e) => {
  // Ctrl+C still copies when some text is selected.
  const interrupt = e.ctrlKey && e.key.toLowerCase() === 'c' && !String(getSelection());
  if (running && editor.hidden && (e.key === 'Escape' || interrupt)) stopProgram();
});
document.addEventListener('click', () => {
  if (editor.hidden) input.focus({ preventScroll: true });
});
// Fires when a phone keyboard opens or closes.
window.visualViewport?.addEventListener('resize', showPrompt);
promptLabel.textContent = promptText();
input.focus();
