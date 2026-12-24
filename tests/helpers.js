// Opens the page in a real browser and types into it.
const { test, before, after } = require('node:test');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { chromium, devices } = require('playwright');

const PAGE = pathToFileURL(path.join(__dirname, '..', 'index.html')).href;

let browser;
before(async () => { browser = await chromium.launch(); });
after(async () => { await browser.close(); });

// A test that gets a new machine, with an empty browser storage.
function machineTest(name, body, options = {}) {
  test(name, { timeout: 30000 }, async () => {
    const context = await browser.newContext(options);
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.goto(PAGE);
    try {
      await body(new Machine(page));
    } finally {
      await context.close();
    }
    if (errors.length) throw new Error('errors on the page: ' + errors.join('\n'));
  });
}

class Machine {
  constructor(page) {
    this.page = page;
  }

  // Runs lines as if typed, and returns only what they printed.
  async run(...lines) {
    return this.page.evaluate(async (typedLines) => {
      const screen = document.getElementById('output');
      let printed = '';
      for (const line of typedLines) {
        screen.textContent = '';
        const echo = currentPrompt() + line + '\n';
        await run(line);
        const text = screen.textContent;
        printed += text.startsWith(echo) ? text.slice(echo.length) : text;
      }
      return printed.replace(/\n$/, '');
    }, lines);
  }

  // Types on the keyboard: needed when a program asks a question.
  async type(line) {
    await this.page.keyboard.type(line);
    await this.page.keyboard.press('Enter');
  }

  // Waits until the screen shows the text.
  async waitFor(text) {
    await this.page.waitForFunction(
      (wanted) => document.getElementById('output').textContent.includes(wanted),
      text,
      { timeout: 5000 },
    );
  }

  prompt() {
    return this.page.textContent('#prompt');
  }
}

module.exports = { machineTest, devices };
