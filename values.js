// Variables, text, sums, lists and conditions: the language of the commands.

// Variables last until the page is reloaded. A value is text or an array.
const variables = new Map();

// A mistake in a command or program. It stops whatever is running.
class ScriptError extends Error {}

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
    if (masked[i] === '(' || masked[i] === '[') depth += 1;
    if (masked[i] === ')' || masked[i] === ']') depth -= 1;
    if (depth === 0 && masked.startsWith(separator, i)) {
      parts.push(text.slice(start, i));
      start = i + separator.length;
      i = start - 1;
    }
  }
  parts.push(text.slice(start));
  return parts;
}

// True when the first and last characters are a matching pair around the rest.
function isWrapped(text, open, close) {
  if (!text.startsWith(open) || !text.endsWith(close)) return false;
  const masked = mask(text);
  let depth = 0;
  for (let i = 0; i < masked.length - 1; i += 1) {
    if (masked[i] === open) depth += 1;
    if (masked[i] === close) depth -= 1;
    if (depth === 0) return false;
  }
  return true;
}

const isNumber = (value) => !Array.isArray(value) && value.trim() !== '' && !isNaN(value);
const asText = (value) => (Array.isArray(value) ? value.join(', ') : value);

// Works out a value such as  score + 1,  "Hi " + name  or  (a[0] + 2) * 3.
// Returns text, or an array when the whole expression names one.
function evaluate(text) {
  const tokens = text.match(/"[^"]*"|\d+(?:\.\d+)?|[A-Za-z_]\w*|\S/g) ?? [];
  if (!tokens.length) throw new ScriptError('a value is missing (use "" for empty text)');
  let position = 0;
  const take = (...wanted) => (wanted.includes(tokens[position]) ? tokens[position++] : null);
  const expect = (token) => {
    if (!take(token)) throw new ScriptError('missing ' + token + ' in: ' + text);
  };

  function number(value) {
    if (!isNumber(value)) throw new ScriptError('not a number: ' + asText(value));
    return Number(value);
  }
  // * and / bind tighter than + and -, and parentheses come first.
  function sum() {
    let value = product();
    for (let op = take('+', '-'); op; op = take('+', '-')) {
      const next = product();
      if (op === '-') value = String(number(value) - number(next));
      // "+" adds two numbers, and joins anything else.
      else if (isNumber(value) && isNumber(next)) value = String(Number(value) + Number(next));
      else value = asText(value) + asText(next);
    }
    return value;
  }
  function product() {
    let value = single();
    for (let op = take('*', '/'); op; op = take('*', '/')) {
      const next = number(single());
      value = String(op === '*' ? number(value) * next : number(value) / next);
    }
    return value;
  }
  function single() {
    if (take('-')) return String(-number(single()));
    if (take('(')) {
      const value = sum();
      expect(')');
      return value;
    }
    const token = tokens[position++] ?? '';
    if (/^".*"$/.test(token)) return token.slice(1, -1);
    if (/^\d/.test(token)) return token;
    if (token === '$') throw new ScriptError('variables are written without $');
    if (!/^[A-Za-z_]/.test(token)) throw new ScriptError('cannot read: ' + text);
    if (!variables.has(token)) {
      throw new ScriptError('no variable called ' + token + ' (text needs quotes: "' + token + '")');
    }
    const value = variables.get(token);
    if (take('[')) {
      const index = number(sum());
      expect(']');
      if (!Array.isArray(value)) throw new ScriptError('not an array: ' + token);
      if (value[index] === undefined) throw new ScriptError(token + ' has no item ' + index);
      return value[index];
    }
    if (take('.')) {
      expect('length');
      if (!Array.isArray(value)) throw new ScriptError('not an array: ' + token);
      return String(value.length);
    }
    return Array.isArray(value) ? [...value] : value;
  }

  const value = sum();
  if (position !== tokens.length) {
    throw new ScriptError('cannot read: ' + text + ' (text needs quotes)');
  }
  return value;
}

// The text for "echo", "write" and "ask". Variable names are replaced by their
// values, "quoted" parts are kept as they are, and so are all other words.
// Sums and joins with "+" are worked out, as in  score + 1  or  "a" + name.
// Text wrapped in 'single quotes' is kept exactly, double quotes included.
function fillIn(text) {
  if (text.length > 1 && text.startsWith("'") && text.endsWith("'")) return text.slice(1, -1);
  // Only names that are variables count. "(?!)" matches nothing.
  const names = [...variables.keys()].join('|') || '(?!)';
  const variable = `(?<![\\w'])(?:${names})(?![\\w'])(?:\\[[^\\[\\]]*\\]|\\.length)?`;
  const value = `(?:"[^"]*"|(?<![\\w'.])\\d+(?:\\.\\d+)?(?![\\w'])|${variable})`;
  const term = `(?:[-(]\\s*)*${value}(?:\\s*\\))*`;
  const sum = `${term}(?:\\s*[-+*/]\\s*${term})+`;
  const pattern = new RegExp(`(${sum})|"([^"]*)"|(${variable})`, 'g');

  const replace = (match, expression, quoted, name) => {
    if (quoted !== undefined) return quoted;
    if (name !== undefined) return asText(evaluate(name));
    return work(expression);
  };
  // Works out a run of values joined by operators, if it has a "+" in it.
  const work = (expression) => {
    // Brackets that belong to the sentence around the sum are left outside it.
    const count = (mark) => mask(expression).split(mark).length - 1;
    if (count('(') > count(')') && expression.startsWith('(')) {
      return '(' + work(expression.slice(1).trimStart());
    }
    if (count(')') > count('(') && expression.endsWith(')')) {
      return work(expression.slice(0, -1).trimEnd()) + ')';
    }
    if (mask(expression).includes('+')) {
      try {
        return asText(evaluate(expression));
      } catch (error) {
        if (!(error instanceof ScriptError)) throw error;
      }
    }
    // Not a sum after all: only fill in the names and remove the quotes.
    return expression.replace(new RegExp(`"([^"]*)"|(${variable})`, 'g'),
      (match, quoted, name) => quoted ?? asText(evaluate(name)));
  };
  return text.replace(pattern, replace);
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
  for (const [separator, combine] of [['|', 'some'], ['&', 'every']]) {
    const parts = splitOutside(text, separator);
    if (parts.length > 1) {
      const tests = parts.map(parseCondition);
      return tests.includes(null) ? null : () => tests[combine]((test) => test());
    }
  }
  if (isWrapped(text, '(', ')')) {
    const inner = parseCondition(text.slice(1, -1));
    if (inner) return inner;
  }
  const comparison = mask(text).match(/!=|=|<|>/);
  if (!comparison) return null;
  const left = text.slice(0, comparison.index);
  const right = text.slice(comparison.index + comparison[0].length);
  if (!left.trim() || !right.trim()) return null;
  return () => compare(asText(evaluate(left)), comparison[0], asText(evaluate(right)));
}

const MAX_ITEMS = 10000;

// Reads a list such as  ["a", name, 1..5].  Returns null if it is not one.
function readList(text) {
  text = text.trim();
  if (!isWrapped(text, '[', ']')) return null;
  const items = [];
  const inside = text.slice(1, -1);
  if (!inside.trim()) return items;
  for (const part of splitOutside(inside, ',')) {
    const ends = splitOutside(part, '..');
    if (ends.length === 2) {
      const [from, to] = ends.map((end) => Number(asText(evaluate(end))));
      if (!Number.isInteger(from) || !Number.isInteger(to)) {
        throw new ScriptError('a range needs whole numbers: ' + part.trim());
      }
      if (Math.abs(to - from) >= MAX_ITEMS) throw new ScriptError('that list is too long');
      // Counts down when the first number is the larger one.
      const step = from <= to ? 1 : -1;
      for (let value = from; value !== to + step; value += step) items.push(String(value));
    } else {
      // An array inside a list adds each of its items.
      items.push(...[readList(part) ?? evaluate(part)].flat());
    }
    if (items.length > MAX_ITEMS) throw new ScriptError('that list is too long');
  }
  return items;
}
