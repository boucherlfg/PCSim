// Variables last until the page is reloaded.
const variables = new Map();

// Replaces each $name with its value (nothing if it was never set).
// Arrays also allow $name[0] and $name.length.
// A backslash keeps the dollar sign: \$name stays as the text "$name".
function expand(text) {
  const pattern = /\\\$|\$([A-Za-z_]\w*)(\[[^\[\]]*\]|\.length)?/g;
  return text.replace(pattern, (match, name, extra = '') => {
    if (name === undefined) return '$';
    const value = variables.get(name) ?? '';
    if (!Array.isArray(value)) return value + extra;
    if (extra === '.length') return String(value.length);
    if (extra) return value[Number(calculate(expand(extra.slice(1, -1))))] ?? '';
    return value.join(', ');
  });
}

// Works out sums such as "(2 + 3) * 4". Other text is returned unchanged.
function calculate(text) {
  const number = '\\d+(?:\\.\\d+)?';
  const tokens = text.match(new RegExp(number + '|\\S', 'g')) ?? [];
  // A lone number stays as typed, so "007" keeps its zeros.
  if (/^\s*-?[\d.]*\s*$/.test(text)) return text;
  let position = 0;
  const take = (...wanted) => (wanted.includes(tokens[position]) ? tokens[position++] : null);

  // * and / bind tighter than + and -, and parentheses come first.
  function sum() {
    let value = product();
    for (let op = take('+', '-'); op; op = take('+', '-')) {
      value = op === '+' ? value + product() : value - product();
    }
    return value;
  }
  function product() {
    let value = single();
    for (let op = take('*', '/'); op; op = take('*', '/')) {
      value = op === '*' ? value * single() : value / single();
    }
    return value;
  }
  function single() {
    if (take('-')) return -single();
    if (take('(')) {
      const value = sum();
      if (!take(')')) throw new Error('missing )');
      return value;
    }
    const token = tokens[position++];
    if (!new RegExp('^' + number + '$').test(token)) throw new Error('not a number');
    return Number(token);
  }

  try {
    const value = sum();
    return position === tokens.length ? String(value) : text;
  } catch {
    return text;
  }
}

// Numbers are compared as numbers, everything else as text.
function compare(a, op, b) {
  if (op === '<' || op === '>') {
    if (a === '' || b === '') return false;
  }
  if (a !== '' && b !== '' && !isNaN(a) && !isNaN(b)) {
    a = Number(a);
    b = Number(b);
  }
  return { '=': a === b, '!=': a !== b, '<': a < b, '>': a > b }[op];
}

// Splits text at a separator, ignoring any inside ( ) or [ ].
function splitOutside(text, separator) {
  const parts = [''];
  let depth = 0;
  for (const character of text) {
    if (character === '(' || character === '[') depth += 1;
    if (character === ')' || character === ']') depth -= 1;
    if (character === separator && depth === 0) parts.push('');
    else parts[parts.length - 1] += character;
  }
  return parts;
}

// True when the first and last characters are a matching pair around the rest.
function isWrapped(text, open, close) {
  if (!text.startsWith(open) || !text.endsWith(close)) return false;
  let depth = 0;
  for (let i = 0; i < text.length - 1; i += 1) {
    if (text[i] === open) depth += 1;
    if (text[i] === close) depth -= 1;
    if (depth === 0) return false;
  }
  return true;
}

// Turns a condition such as "$a = 1 & ($b < 2 | $c != 3)" into a function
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
  const comparison = text.match(/^(.*?)\s*(!=|=|<|>)\s*(.*)$/);
  if (!comparison) return null;
  const [, left, op, right] = comparison;
  return () => compare(calculate(expand(left)), op, calculate(expand(right)));
}

const MAX_ITEMS = 10000;

// Reads "[a, b, 1..5]" or "$name" of an array. Returns the items,
// a message saying what is wrong, or null if the text is not a list.
function readList(text) {
  const whole = text.match(/^\$([A-Za-z_]\w*)$/);
  if (whole && Array.isArray(variables.get(whole[1]))) return [...variables.get(whole[1])];
  if (!isWrapped(text, '[', ']')) return null;

  const items = [];
  const inside = text.slice(1, -1);
  if (!inside.trim()) return items;
  for (const part of splitOutside(inside, ',').map((item) => item.trim())) {
    const range = part.match(/^([-\d($].*?)\.\.([-\d($].*)$/);
    if (range) {
      const [from, to] = [range[1], range[2]].map((end) => Number(calculate(expand(end)) || NaN));
      if (!Number.isInteger(from) || !Number.isInteger(to)) return 'a range needs whole numbers: ' + part;
      if (Math.abs(to - from) >= MAX_ITEMS) return 'that list is too long';
      // Counts down when the first number is the larger one.
      const step = from <= to ? 1 : -1;
      for (let value = from; value !== to + step; value += step) items.push(String(value));
    } else {
      const nested = readList(part);
      if (typeof nested === 'string') return nested;
      items.push(...(nested ?? [calculate(expand(part))]));
    }
    if (items.length > MAX_ITEMS) return 'that list is too long';
  }
  return items;
}
