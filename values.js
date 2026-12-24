// Variables, text, sums, lists, functions and conditions: the language of the commands.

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
  set(name, value) {
    (this.owner(name) ?? this).values.set(name, value);
  }

  // Always creates it here: used for parameters and function names.
  define(name, value) {
    this.values.set(name, value);
  }

  names() {
    return new Set([...(this.parent?.names() ?? []), ...this.values.keys()]);
  }
}

// Global variables last until the page is reloaded.
const globalScope = new Scope();
let scope = globalScope;

// A value is text, an array or a function.
class FunctionValue {
  constructor(params, body, name = '') {
    this.params = params;
    this.body = body; // an expression (text), or the lines of a block
    this.name = name;
    this.scope = scope;
  }
}

// A mistake in a command or program. It stops whatever is running.
class ScriptError extends Error {}

// Reads "a, b" into ['a', 'b']. Returns null if one of them is not a name.
function readParams(text) {
  const params = text.trim() ? text.split(',').map((param) => param.trim()) : [];
  return params.every((param) => /^[A-Za-z_]\w*$/.test(param)) ? params : null;
}

// Blanks out what is inside "quotes", keeping the length, so that searching
// for operators and brackets ignores it.
function mask(text) {
  return text.replace(/"[^"]*"/g, (quoted) => '"' + '_'.repeat(quoted.length - 2) + '"');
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

// How a value looks when printed.
function asText(value) {
  if (Array.isArray(value)) return value.map(asText).join(', ');
  if (value instanceof FunctionValue) {
    const params = '(' + value.params.join(', ') + ')';
    if (value.name) return 'function ' + value.name + params;
    return params + ' => ' + (typeof value.body === 'string' ? value.body : '{ ... }');
  }
  return value;
}

// Works out a value such as  score + 1,  "Hi " + name,  double(a[0]) * 3
// or  (x) => x * 2.
async function evaluate(text) {
  const tokens = [...text.matchAll(/"[^"]*"|\d+(?:\.\d+)?|[A-Za-z_]\w*|=>|\.\.|\S/g)];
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
    if (take('-')) return String(-number(await unary()));
    return suffixes(await single());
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

  // "x => ..." or "(a, b) => ...": returns the function, or null if neither.
  function lambda() {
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

  async function single() {
    const made = lambda();
    if (made) return made;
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
    if (/^".*"$/.test(token)) return token.slice(1, -1);
    if (/^\d/.test(token)) return token;
    if (token === '$') throw new ScriptError('variables are written without $');
    if (!/^[A-Za-z_]/.test(token)) throw new ScriptError('cannot read: ' + text);
    if (!scope.has(token)) {
      throw new ScriptError('no variable called ' + token + ' (text needs quotes: "' + token + '")');
    }
    const value = scope.get(token);
    return Array.isArray(value) ? [...value] : value;
  }

  // What may follow a value: [index], .length and (arguments).
  async function suffixes(value) {
    for (;;) {
      if (take('[')) {
        const index = number(await sum());
        expect(']');
        if (!Array.isArray(value)) throw new ScriptError('not an array: ' + asText(value));
        if (value[index] === undefined) throw new ScriptError('there is no item ' + index);
        value = value[index];
      } else if (take('.')) {
        expect('length');
        if (!Array.isArray(value)) throw new ScriptError('not an array: ' + asText(value));
        value = String(value.length);
      } else if (take('(')) {
        const args = [];
        if (!take(')')) {
          do args.push(await sum()); while (take(','));
          expect(')');
        }
        value = await callFunction(value, args);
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

// The text for "echo", "write" and "ask". Variable names are replaced by their
// values, "quoted" parts are kept as they are, and so are all other words.
// Function calls, sums and joins with "+" are worked out.
// Text wrapped in 'single quotes' is kept exactly, double quotes included.
async function fillIn(text) {
  if (text.length > 1 && text.startsWith("'") && text.endsWith("'")) return text.slice(1, -1);
  const alone = scope.get(text.trim());
  if (alone instanceof FunctionValue) return asText(alone);

  // Run each call first, and stand a temporary variable in its place.
  const temporary = [];
  const home = scope;
  try {
    let searchFrom = 0;
    for (;;) {
      const calls = /(?<![\w'])([A-Za-z_]\w*)\(/g;
      calls.lastIndex = searchFrom;
      const masked = mask(text);
      const found = calls.exec(masked);
      if (!found) break;
      searchFrom = calls.lastIndex;
      const end = closingAt(masked, calls.lastIndex - 1);
      if (!(scope.get(found[1]) instanceof FunctionValue) || end === -1) continue;
      const name = '__call' + temporary.length;
      const result = await evaluate(text.slice(found.index, end + 1));
      home.define(name, result);
      temporary.push(name);
      text = text.slice(0, found.index) + name + text.slice(end + 1);
      searchFrom = found.index + name.length;
    }
    return await fillNames(text);
  } finally {
    temporary.forEach((name) => home.values.delete(name));
  }
}

async function fillNames(text) {
  // Only names that are variables count. "(?!)" matches nothing.
  // Functions stay as words, so that a sentence can mention them.
  const names = [...scope.names()]
    .filter((name) => !(scope.get(name) instanceof FunctionValue))
    .join('|') || '(?!)';
  const variable = `(?<![\\w'])(?:${names})(?![\\w'])(?:\\[[^\\[\\]]*\\]|\\.length)?`;
  const value = `(?:"[^"]*"|(?<![\\w'.])\\d+(?:\\.\\d+)?(?![\\w'])|${variable})`;
  const term = `(?:[-(]\\s*)*${value}(?:\\s*\\))*`;
  const sum = `${term}(?:\\s*[-+*/]\\s*${term})+`;
  const pattern = new RegExp(`(${sum})|"([^"]*)"|(${variable})`, 'g');

  // Works out a run of values joined by operators, if it has a "+" in it.
  const work = async (expression) => {
    // Brackets that belong to the sentence around the sum are left outside it.
    const count = (mark) => mask(expression).split(mark).length - 1;
    if (count('(') > count(')') && expression.startsWith('(')) {
      return '(' + await work(expression.slice(1).trimStart());
    }
    if (count(')') > count('(') && expression.endsWith(')')) {
      return await work(expression.slice(0, -1).trimEnd()) + ')';
    }
    if (mask(expression).includes('+')) {
      try {
        return asText(await evaluate(expression));
      } catch (error) {
        if (!(error instanceof ScriptError)) throw error;
      }
    }
    // Not a sum after all: only fill in the names and remove the quotes.
    const parts = new RegExp(`"([^"]*)"|(${variable})`, 'g');
    return replaceEach(expression, parts, async ([, quoted, name]) =>
      quoted ?? asText(await evaluate(name)));
  };

  return replaceEach(text, pattern, async ([, expression, quoted, name]) => {
    if (quoted !== undefined) return quoted;
    if (name !== undefined) return asText(await evaluate(name));
    return work(expression);
  });
}

// Like text.replace, for a replacement that has to be waited for.
async function replaceEach(text, pattern, replacement) {
  let result = '';
  let done = 0;
  for (const match of text.matchAll(pattern)) {
    result += text.slice(done, match.index) + await replacement(match);
    done = match.index + match[0].length;
  }
  return result + text.slice(done);
}

// Numbers are compared as numbers, everything else as text.
function compare(a, op, b) {
  if (isNumber(a) && isNumber(b)) {
    a = Number(a);
    b = Number(b);
  }
  return { '=': a === b, '!=': a !== b, '<': a < b, '>': a > b }[op];
}

// Turns a condition such as  a = 1 & (b < 2 | name != "Bo")  into a function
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
    const op = depth === 0 ? masked.slice(i).match(/^(!=|=|<|>)/)?.[0] : undefined;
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
