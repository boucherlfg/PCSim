# PCSim

A pretend computer that runs in a web page: a terminal with its own small
programming language, a disk and a text editor.

**Try it:** https://boucherlfg.github.io/PCSim/

Type `help()` to list the functions and `help("syntax")` for the language.
Run `ls("examples")` to see the example programs, then for instance
`run("examples/snake.run")`.

## Using the terminal

- A value typed at the prompt is shown: `2 + 3` prints `5`.
- A `{ ... }` block can be typed over several lines. Type `cancel` to abandon it.
- Up and down arrows recall earlier lines.
- **Stop**, `Esc` or `Ctrl+C` ends a program that is waiting.
- Files are saved in your browser. Variables and functions last until you reload.

## The language

### Values and variables

Variables are written by name, and text goes in quotes. `=` sets, `==` compares.

```
set name = "Bob"
set score = (2 + 3) * 4
print("Hi " + name, score)        # Hi Bob 20
```

`+` adds two numbers and joins anything else. In text, `\n` is a new line, and
`\"`, `\'` and `\\` are the characters themselves. `#` starts a comment.

### Conditions and loops

```
set n = 7
if n >= 10 {
  print("big")
} else if n > 5 & n != 6 {
  print("medium")
} else {
  print("small")
}

if n == 7 then print("seven") else print("not seven")

for i in [1..5] {
  if i == 2 then continue
  if i == 4 then break
  print(i)
}

while n > 0 {
  set n = n - 1
}
```

Comparisons are `==`, `!=`, `<`, `>`, `<=` and `>=`. Join them with `&` (and)
and `|` (or); `&` goes first, and parentheses change the order.

### Functions

```
function factorial(n) {
  if n < 2 then return 1
  return n * factorial(n - 1)
}
print(factorial(5))               # 120

set double = (x) => x * 2
function twice(f, value) {
  return f(f(value))
}
print(twice(double, 3))           # 12
```

### Arrays

```
set fruits = ["apple", "banana"]
push(fruits, "cherry")
set fruits[0] = "kiwi"
print(fruits, fruits.length)      # kiwi, banana, cherry 3
print(indexOf(fruits, "banana"))  # 1
print([1..5])                     # 1, 2, 3, 4, 5
```

The first item is number 0. Arrays are shared: after `set b = fruits`, a change
to one shows in the other. An array written inside `[ ]` adds its items, so
`[fruits, "fig"]` is a new, longer array.

| Function | What it does |
| --- | --- |
| `push(array, value, ...)` | add to the end |
| `pop(array)` | take the last item |
| `insert(array, position, value)` | add at a position |
| `removeAt(array, position)` | take the item at a position |
| `remove(array, value)` | remove a value; gives 1 if found, else 0 |
| `indexOf(array, value)` | where a value is, or -1 |
| `contains(array, value)` | 1 or 0 |
| `length(array)` | how many items |
| `join(array, separator)` | make one text |

### Text

`length`, `indexOf` and `contains` also work on text, as does `text[0]`.

| Function | What it does |
| --- | --- |
| `split(text, separator)` | make an array; separator is a space unless given |
| `substring(text, start, count)` | a part of the text |
| `replace(text, old, new)` | replace every `old` |
| `upper(text)`, `lower(text)` | change case |
| `trim(text)` | remove spaces at both ends |

### Async functions

An `async` function starts when called and gives back a task. `await` waits for
a task, or an array of tasks. Tasks take turns at `wait`, `ask`, `edit` and
`await`.

```
async function count(name, pause) {
  for i in [1..3] {
    wait(pause)
    print(name + i)
  }
  return name + " done"
}
function main() {
  set a = count("a", 10)
  set b = count("b", 15)
  print(await [a, b])
}
main()
```

## Programs and processes

A file of commands is run with `run("file", arguments...)`. Inside it, `args` is
the array of arguments, and `return` hands back a result. A file in
`/system/bin` can also be called by its name from any folder:

```
write("/system/bin/double.run", "return args[0] * 2")
print(double(21))                 # 42
```

A program started from the prompt has its own variables. One started by another
program shares that program's variables.

`async` in front starts a background process, and the prompt stays usable:

```
set t = async run("/home/examples/timer.run", 2)
print(ps())                       # 1 /home/examples/timer.run
await t                           # prints: Time is up!
```

`ps()` lists the processes and `kill(t)` ends one. A background process can
print at any time, but only the program at the prompt can use `ask`, `key` and
`edit`. Stop ends only that program. Processes end when you close the page.

## Other functions

| Function | What it does |
| --- | --- |
| `print(value, ...)` | show values on a line |
| `put(value, ...)` | the same, without ending the line |
| `clear()` | empty the screen |
| `cursor(column, row)` | move to a position, counted from 0 at the top left |
| `foreground(color)`, `background(color)`, `resetColor()` | colors, using web color names |
| `ask(question)` | wait for an answer; `exit` stops the program |
| `key()` | the last key pressed, or `""` |
| `wait(milliseconds)` | pause |
| `random()`, `random(min, max)` | 0 up to 1, or a whole number |
| `seed(value)` | repeatable random numbers; `seed()` undoes it |
| `ps()`, `kill(process)` | list and end background processes |
| `ls(folder)`, `cd(folder)`, `mkdir(folder)` | folders |
| `read(file)`, `write(file, text)`, `append(file, text)` | files |
| `rm(name)` | delete a file or an empty folder |
| `edit(file)`, `run(file)` | edit or run a program |
| `reset()` | restore the original disk, **deleting your files** |

A program stops after 10,000 lines without a `wait`, to end endless loops.

## Development

The site is plain HTML and JavaScript with no build step: open `index.html`.

| File | Contents |
| --- | --- |
| `values.js` | expressions, conditions and variables |
| `terminal.js` | statements, blocks, functions and the keyboard |
| `tasks.js` | `async` and `await` |
| `builtins.js` | the built-in functions |
| `screen.js` | the console |
| `editor.js` | the text editor |
| `filesystem.js` | the disk and the example programs |

To run the tests:

```sh
npm install
npx playwright install chromium
npm test
```

Every push to `main` runs the tests, and publishes to GitHub Pages if they pass.
