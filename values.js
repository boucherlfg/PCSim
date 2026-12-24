// Variables, text, sums, lists, functions and conditions: the programming language.

// Variables live in scopes. Each function call adds one inside the scope
// where the function was made, so it can see the variables around it.
class Scope {
  constructor(parent = null) {
    this.parent = parent;
    this.values = new Map();
  }

  // The nearest scope that has the name, or null.
  owner(name) {
    return this.values.has(name) ? this : this.parent?.owner(name) ?? null;
  }

  has(name) {
    return this.owner(name) !== null;
  }

  get(name) {
    return this.owner(name)?.values.get(name);
  }

  // Changes the variable where it already exists, else creates it here.
  // A built-in function is never changed, only hidden.
  set(name, value) {
    const owner = this.owner(name);
    (owner && owner !== builtinScope ? owner : this).values.set(name, value);
  }

  // Always creates it here: used for parameters and function names.
  define(name, value) {
    this.values.set(name, value);
  }
}

// What a program sees when another program starts it: all of the caller's
// variables, shared, plus its own "args".
class SharedScope extends Scope {
  constructor(caller, args) {
    super(caller);
    this.values.set('args', args);
  }

  owner(name) {
    return name === 'args' ? this : this.parent.owner(name);
  }

  set(name, value) {
    if (name === 'args') this.values.set(name, value);
    else this.parent.set(name, value);
  }

  define(name, value) {
    if (name === 'args') this.values.set(name, value);
    else this.parent.define(name, value);
  }
}

// The built-in functions, and inside them the global variables,
// which last until the page is reloaded.
const builtinScope = new Scope();
const globalScope = new Scope(builtinScope);
let scope = globalScope;

// A value is text, an array or a function.
class FunctionValue {
  constructor(params, body, name = '', origin = null) {
    this.params = params;
    this.body = body; // an expression (text), or the lines of a block
    this.name = name;
    this.origin = origin; // where the lines of the body come from
    this.scope = scope;
  }

  // Stops with an error unless this many values suit the function.
  check(count) {
    const several = this.params.some((param) => param.startsWith('...'));
    const needed = this.params.filter((param) => !/^\.\.\.|\?$/.test(param)).length;
    if (count < needed || (!several && count > this.params.length)) {
      throw new ScriptError(asText(this) + ' cannot take ' + count + ' value(s)');
    }
  }
}

// A function that comes with the machine, written in JavaScript.
class BuiltinFunction extends FunctionValue {
  constructor(name, params, action) {
    super(params, null, name);
    this.action = action;
  }
}

// A program in /system/bin, which can be called by its name.
class ProgramValue extends FunctionValue {
  constructor(name, path) {
    super(['...args'], null, name);
    this.path = path;
  }
}

// A mistake in a command or program. It stops whatever is running.
class ScriptError extends Error {}

// Reads "a, b" into ['a', 'b']. Returns null if one of them is not a name.
function readParams(text) {
  const params = text.trim() ? text.split(',').map((param) => param.trim()) : [];
  return params.every((param) => /^[A-Za-z_]\w*$/.test(param)) ? params : null;
}

// Text in "double" or 'single' quotes. A backslash escapes the next character.
const STRING = /"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'/.source;

// The text a quoted string stands for: \n is a new line, and \" \' \\ are
// the character itself. Any other backslash is kept.
function unquote(quoted) {
  return quoted.slice(1, -1).replace(/\\([n"'\\])/g, (match, c) => (c === 'n' ? '\n' : c));
}

// Blanks out what is inside "quotes", keeping the length, so that searching
// for operators and brackets ignores it.
function mask(text) {
  return text.replace(new RegExp(STRING, 'g'),
    (quoted) => quoted[0] + '_'.repeat(quoted.length - 2) + quoted[0]);
}

// Splits text at a separator that is not inside quotes, ( ) or [ ].
function splitOutside(text, separator) {
  const masked = mask(text);
  const parts = [];
  let depth = 0;
  let start = 0;
  for (let i = 0; i < masked.length; i += 1) {
    if ('([{'.includes(masked[i])) depth += 1;
    if (')]}'.includes(masked[i])) depth -= 1;
    if (depth === 0 && masked.startsWith(separator, i)) {
      parts.push(text.slice(start, i));
      start = i + separator.length;
      i = start - 1;
    }
  }
  parts.push(text.slice(start));
  return parts;
}

// Removes a "#" comment. A "#" inside quotes is part of the text.
function stripComment(line) {
  const start = mask(line).indexOf('#');
  return start === -1 ? line : line.slice(0, start).trimEnd();
}

// Where the bracket opened at masked[start] closes, or -1.
function closingAt(masked, start) {
  let depth = 0;
  for (let i = start; i < masked.length; i += 1) {
    if (masked[i] === '(' || masked[i] === '[') depth += 1;
    if (masked[i] === ')' || masked[i] === ']') depth -= 1;
    if (depth === 0) return i;
  }
  return -1;
}

// True when the first and last characters are a matching pair around the rest.
function isWrapped(text, open, close) {
  return text.startsWith(open) && text.endsWith(close)
    && closingAt(mask(text), 0) === text.length - 1;
}

const isNumber = (value) => typeof value === 'string' && value.trim() !== '' && !isNaN(value);

// True for what has a length and numbered items.
const isList = (value) => Array.isArray(value) || typeof value === 'string';

// How a value looks when printed.
function asText(value) {
  if (Array.isArray(value)) return value.map(asText).join(', ');
  if (value instanceof ProcessValue) return 'process ' + value.job.id;
  if (value instanceof TaskValue) return 'task';
  if (value instanceof FunctionValue) {
    const params = (value.isAsync ? 'async ' : '') + '(' + value.params.join(', ') + ')';
    if (value.name) {
      return (value.isAsync ? 'async ' : '') + 'function ' + value.name
        + '(' + value.params.join(', ') + ')';
    }
    return params + ' => ' + (typeof value.body === 'string' ? value.body : '{ ... }');
  }
  return value;
}

// Works out a value such as  score + 1,  "Hi " + name,  double(a[0]) * 3
// or  (x) => x * 2.
async function evaluate(text) {
  const pattern = new RegExp(STRING + /|\d+(?:\.\d+)?|[A-Za-z_]\w*|=>|\.\.|\S/.source, 'g');
  const tokens = [...text.matchAll(pattern)];
  if (!tokens.length) throw new ScriptError('a value is missing (use "" for empty text)');
  let position = 0;
  const peek = (offset = 0) => tokens[position + offset]?.[0];
  const take = (...wanted) => (wanted.includes(peek()) ? tokens[position++][0] : null);
  const expect = (token) => {
    if (!take(token)) throw new ScriptError('missing ' + token + ' in: ' + text);
  };
  // The token that closes the bracket at the token numbered "start".
  const closing = (start) => {
    let depth = 0;
    for (let i = start; i < tokens.length; i += 1) {
      if (tokens[i][0] === '(' || tokens[i][0] === '[') depth += 1;
      if (tokens[i][0] === ')' || tokens[i][0] === ']') depth -= 1;
      if (depth === 0) return i;
    }
    throw new ScriptError('a bracket is not closed in: ' + text);
  };

  function number(value) {
    if (!isNumber(value)) throw new ScriptError('not a number: ' + asText(value));
    return Number(value);
  }
  // * and / bind tighter than + and -, and parentheses come first.
  async function sum() {
    let value = await product();
    for (let op = take('+', '-'); op; op = take('+', '-')) {
      const next = await product();
      if (op === '-') value = String(number(value) - number(next));
      // "+" adds two numbers, and joins anything else.
      else if (isNumber(value) && isNumber(next)) value = String(Number(value) + Number(next));
      else value = asText(value) + asText(next);
    }
    return value;
  }
  async function product() {
    let value = await unary();
    for (let op = take('*', '/'); op; op = take('*', '/')) {
      const next = number(await unary());
      value = String(op === '*' ? number(value) * next : number(value) / next);
    }
    return value;
  }
  async function unary() {
    if (take('await')) return awaitValue(await unary());
    if (take('-')) return String(-number(await unary()));
    // "async run(...)" or "async name(...)" starts a process.
    if (peek() === 'async' && /^[A-Za-z_]/.test(peek(1) ?? '') && peek(2) !== '=>') {
      position += 1;
      return suffixes(await background());
    }
    return suffixes(await single());
  }

  async function background() {
    const fn = await single();
    if (!take('(')) throw new ScriptError('use async run("file") or async name()');
    const args = await argumentList();
    if (!(fn instanceof FunctionValue)) throw new ScriptError('not a function: ' + asText(fn));
    fn.check(args.length);
    // A process is named after its file, or else after its function.
    const name = fn.name === 'run' ? asText(args[0]) : fn.name || 'function';
    return startProcess(name, () => callFunction(fn, args));
  }

  // The values up to the ")" of a call.
  async function argumentList() {
    const args = [];
    if (!take(')')) {
      do args.push(await sum()); while (take(','));
      expect(')');
    }
    return args;
  }

  // Reads "{ one command }" or "{}" and returns it as the lines of a block.
  function braces() {
    const open = tokens[position];
    for (let depth = 0; position < tokens.length; position += 1) {
      if (tokens[position][0] === '{') depth += 1;
      if (tokens[position][0] === '}') depth -= 1;
      if (depth === 0) {
        const inside = text.slice(open.index + 1, tokens[position++].index).trim();
        return inside ? [inside] : [];
      }
    }
    throw new ScriptError('missing } (over several lines, start with: set f = (a) => {)');
  }

  // "x => ..." or "(a, b) => ...", maybe after "async": returns the function,
  // or null if it is none of these.
  function lambda() {
    if (peek() === 'async' && (peek(1) === '(' || peek(2) === '=>')) {
      position += 1;
      const made = lambda();
      if (!made) throw new ScriptError('write a function as async (a, b) => ...');
      made.isAsync = true;
      return made;
    }
    let params;
    if (peek(1) === '=>') {
      params = readParams(peek());
      position += 2;
    } else if (peek() === '(') {
      const end = closing(position);
      if (tokens[end + 1]?.[0] !== '=>') return null;
      params = readParams(tokens.slice(position + 1, end).map((token) => token[0]).join(' '));
      position = end + 2;
    } else {
      return null;
    }
    if (!params) throw new ScriptError('write a function as (a, b) => ...');
    if (peek() === '{') return new FunctionValue(params, braces());
    // The body runs up to a comma or bracket that belongs to what is around it.
    let end = position;
    for (let depth = 0; end < tokens.length; end += 1) {
      const token = tokens[end][0];
      if (depth === 0 && [',', ')', ']'].includes(token)) break;
      if (token === '(' || token === '[') depth += 1;
      if (token === ')' || token === ']') depth -= 1;
    }
    if (end === position) throw new ScriptError('the function has no body: ' + text);
    const last = tokens[end - 1];
    const body = text.slice(tokens[position].index, last.index + last[0].length);
    position = end;
    return new FunctionValue(params, body);
  }

  // "set name = value" or "set name[2] = value". It gives back the value.
  async function assignment() {
    const usage = 'use set <name> = <value>';
    const name = tokens[position++]?.[0] ?? '';
    if (!/^[A-Za-z_]/.test(name)) throw new ScriptError(usage);
    let index;
    if (take('[')) {
      index = await sum();
      expect(']');
    }
    if (!take('=') || position === tokens.length) throw new ScriptError(usage);
    const value = await sum();
    if (index === undefined) {
      scope.set(name, value);
      return value;
    }
    const items = scope.get(name);
    if (!Array.isArray(items)) throw new ScriptError('not an array: ' + name);
    const place = number(index);
    if (!Number.isInteger(place) || place < 0 || place > items.length) {
      throw new ScriptError('no such position: ' + place);
    }
    if (Array.isArray(value)) throw new ScriptError('an item cannot be a list');
    items[place] = value;
    return value;
  }

  async function single() {
    const made = lambda();
    if (made) return made;
    if (take('set')) return assignment();
    if (peek() === '[') {
      const end = closing(position);
      const list = text.slice(tokens[position].index, tokens[end].index + 1);
      position = end + 1;
      return readList(list);
    }
    if (take('(')) {
      const value = await sum();
      expect(')');
      return value;
    }
    const token = tokens[position++]?.[0] ?? '';
    if (new RegExp('^(?:' + STRING + ')$').test(token)) return unquote(token);
    if (/^\d/.test(token)) return token;
    if (token === '$') throw new ScriptError('variables are written without $');
    if (!/^[A-Za-z_]/.test(token)) throw new ScriptError('cannot read: ' + text);
    if (!scope.has(token)) {
      const path = peek() === '(' ? findProgram(token) : null;
      if (path) return new ProgramValue(token, path);
      throw new ScriptError('no variable called ' + token + ' (text needs quotes: "' + token + '")');
    }
    return scope.get(token);
  }

  // What may follow a value: [index], .length and (arguments).
  async function suffixes(value) {
    for (;;) {
      if (take('[')) {
        const index = number(await sum());
        expect(']');
        if (!isList(value)) throw new ScriptError('not an array or text: ' + asText(value));
        if (value[index] === undefined) throw new ScriptError('there is no item ' + index);
        value = value[index];
      } else if (take('.')) {
        expect('length');
        if (!isList(value)) throw new ScriptError('not an array or text: ' + asText(value));
        value = String(value.length);
      } else if (take('(')) {
        value = await callFunction(value, await argumentList());
      } else {
        return value;
      }
    }
  }

  const value = await sum();
  if (position !== tokens.length) {
    throw new ScriptError('cannot read: ' + text + ' (text needs quotes)');
  }
  return value;
}

// Numbers are compared as numbers, everything else as text.
function compare(a, op, b) {
  if (isNumber(a) && isNumber(b)) {
    a = Number(a);
    b = Number(b);
  }
  return { '==': a === b, '!=': a !== b, '<': a < b, '>': a > b, '<=': a <= b, '>=': a >= b }[op];
}

// Turns a condition such as  a == 1 & (b < 2 | name != "Bo")  into a function
// that says whether it holds now. Returns null if it is badly written.
function parseCondition(text) {
  text = text.trim();
  // "|" is split first, so "&" binds more tightly.
  for (const [separator, any] of [['|', true], ['&', false]]) {
    const parts = splitOutside(text, separator);
    if (parts.length > 1) {
      const tests = parts.map(parseCondition);
      if (tests.includes(null)) return null;
      // Stops as soon as the answer is known.
      return async () => {
        for (const test of tests) {
          if (await test() === any) return any;
        }
        return !any;
      };
    }
  }
  if (isWrapped(text, '(', ')')) {
    const inner = parseCondition(text.slice(1, -1));
    if (inner) return inner;
  }
  // The comparison is the first operator outside all brackets.
  const masked = mask(text);
  let depth = 0;
  for (let i = 0; i < masked.length; i += 1) {
    if (masked[i] === '(' || masked[i] === '[') depth += 1;
    if (masked[i] === ')' || masked[i] === ']') depth -= 1;
    const op = depth === 0 ? masked.slice(i).match(/^(!=|==|<=|>=|<|>)/)?.[0] : undefined;
    if (op) {
      const left = text.slice(0, i);
      const right = text.slice(i + op.length);
      if (!left.trim() || !right.trim()) return null;
      return async () => compare(asText(await evaluate(left)), op, asText(await evaluate(right)));
    }
  }
  return null;
}

const MAX_ITEMS = 10000;

// Reads a list such as  ["a", name, 1..5].
async function readList(text) {
  const items = [];
  const inside = text.trim().slice(1, -1);
  if (!inside.trim()) return items;
  for (const part of splitOutside(inside, ',')) {
    const ends = splitOutside(part, '..');
    if (ends.length === 2) {
      const from = Number(asText(await evaluate(ends[0])));
      const to = Number(asText(await evaluate(ends[1])));
      if (!Number.isInteger(from) || !Number.isInteger(to)) {
        throw new ScriptError('a range needs whole numbers: ' + part.trim());
      }
      if (Math.abs(to - from) >= MAX_ITEMS) throw new ScriptError('that list is too long');
      // Counts down when the first number is the larger one.
      const step = from <= to ? 1 : -1;
      for (let value = from; value !== to + step; value += step) items.push(String(value));
    } else {
      // An array inside a list adds each of its items.
      items.push(...[await evaluate(part)].flat());
    }
    if (items.length > MAX_ITEMS) throw new ScriptError('that list is too long');
  }
  return items;
}
