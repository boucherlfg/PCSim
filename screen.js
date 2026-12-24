// The console: rows of characters, each with its own colors, and a cursor
// that says where the next text goes.
const output = document.getElementById('output');

const MAX_COLUMN = 199;
const MAX_ROW = 999;

let rows = []; // each row is a list of { char, text, background }
let cursorColumn = 0;
let cursorRow = 0;
let writes = 0; // counts every write, to know if others have written
let textColor = ''; // "" means the usual color
let backgroundColor = '';

// Each row has its own element, so only the rows that change are redrawn.
function drawRow(index) {
  const element = output.children[index];
  element.textContent = '';
  let previous = null;
  let span = null;
  for (const cell of rows[index]) {
    // Neighbors with the same colors share one <span>.
    if (!previous || cell.text !== previous.text || cell.background !== previous.background) {
      span = document.createElement('span');
      span.style.color = cell.text;
      span.style.backgroundColor = cell.background;
      element.append(span);
    }
    span.append(cell.char);
    previous = cell;
  }
  element.append('\n');
}

function addRowsUpTo(index) {
  while (rows.length <= index) {
    rows.push([]);
    output.append(document.createElement('span'));
    drawRow(rows.length - 1);
  }
}

// Writes at the cursor, over what is there, and leaves the cursor after it.
function put(text) {
  writes += 1;
  String(text).split('\n').forEach((line, index) => {
    if (index > 0) moveCursor(0, cursorRow + 1);
    addRowsUpTo(cursorRow);
    const row = rows[cursorRow];
    while (row.length < cursorColumn) row.push({ char: ' ', text: '', background: '' });
    const cells = Array.from(line, (char) => ({
      char,
      text: textColor,
      background: backgroundColor,
    }));
    cells.forEach((cell, i) => { row[cursorColumn + i] = cell; });
    drawRow(cursorRow);
    cursorColumn += cells.length;
  });
}

// Like put, then moves to the start of the next row.
function print(text) {
  put(text);
  moveCursor(0, cursorRow + 1);
}

// Columns and rows are counted from 0, at the top left since the last clear.
function moveCursor(column, row) {
  cursorColumn = column;
  cursorRow = row;
}

// Puts the cursor after everything, so that nothing gets written over.
function moveCursorToEnd() {
  moveCursor(0, rows.length);
}

// Sets the colors of the text printed or typed from now on.
function setColors(text, background) {
  textColor = text;
  backgroundColor = background;
  // What a background process picks does not color the prompt.
  if (typeof job !== 'undefined' && job !== shell) return;
  for (const id of ['prompt', 'typed']) {
    const element = document.getElementById(id);
    element.style.color = text;
    element.style.backgroundColor = background;
  }
  document.getElementById('cursor').style.color = text;
}

// Empties the console and paints all of it in the current colors.
function clearScreen() {
  rows = [];
  output.textContent = '';
  moveCursor(0, 0);
  document.body.style.color = textColor;
  document.documentElement.style.backgroundColor = backgroundColor;
  document.body.style.backgroundColor = backgroundColor;
}

print('PCSim\nType help() and press Enter.');
