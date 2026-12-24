// "async" and "await", and the processes. Only one task runs at a time.
// Another gets its turn only when the running one pauses: in wait(), ask(),
// edit() or await.

// A call of an async function: it has a result once it has finished.
class TaskValue {
  done = false;
  result = '';
  error = null;
  awaited = false;
  promise = null;
}

// What "async run(...)" gives back: a task that goes on after the line is over.
class ProcessValue extends TaskValue {
  constructor(name, job) {
    super();
    this.name = name;
    this.job = job;
  }
}

// What Stop or kill() ends: the line typed at the prompt, or a process. Each
// has its own tasks, folder, colors and place on the screen.
class Job {
  id = 0; // the number of a process, 0 for a line typed at the prompt
  tasks = [];
  steps = 0;
  killed = false;
  folder = ['home'];
  textColor = '';
  backgroundColor = '';
  cursor = null; // [column, row] when it last paused
  mark = 0; // how much had been written on the screen then
  placed = false; // true once it has moved the cursor itself

  constructor() {
    // Rejects when the job is stopped, which ends every pause.
    this.stopping = new Promise((resolve, reject) => {
      this.stop = () => {
        this.killed = true;
        reject(new StopSignal());
      };
    });
    this.stopping.catch(() => {});
  }
}

// The job that has the turn, and the one of the last line typed at the prompt.
let job = null;
let shell = null;
// The processes that are still running, by number.
const processes = new Map();
let lastProcess = 0;

// Tasks ready to go on, in the order they will get their turn.
let queue = [];
// True while no task holds the turn.
let idle = true;

// Notes what the running job has on the screen and in the disk, before
// another one gets to change it.
function leave() {
  Object.assign(job, {
    folder: cwd, textColor, backgroundColor, cursor: [cursorColumn, cursorRow], mark: writes,
  });
}

// Puts that back when the job goes on.
function enter() {
  cwd = job.folder;
  textColor = job.textColor;
  backgroundColor = job.backgroundColor;
  // Where it stopped writing, unless others have written since.
  if (job.placed || job.mark === writes) moveCursor(...job.cursor);
  else moveCursorToEnd();
}

// Starts the job of a line typed at the prompt. The caller has the turn.
function startShell() {
  const next = new Job();
  if (shell) {
    const { folder, textColor, backgroundColor } = shell;
    Object.assign(next, { folder, textColor, backgroundColor });
  }
  shell = job = next;
  cwd = job.folder;
  textColor = job.textColor;
  backgroundColor = job.backgroundColor;
  moveCursorToEnd();
  lastQuestion = Promise.resolve();
}

function releaseTurn() {
  const next = queue.shift();
  if (next) next();
  else idle = true;
}

async function takeTurn() {
  if (idle) idle = false;
  else await new Promise((resolve) => queue.push(resolve));
}

// What belongs to the running task, and must be put back after others have run.
function saveContext() {
  const context = { scope, calls, loops, program, job };
  return () => ({ scope, calls, loops, program, job } = context);
}

// Lets other tasks run until the promise is settled.
async function suspend(promise) {
  const restore = saveContext();
  const mine = job;
  leave();
  releaseTurn();
  let value;
  try {
    value = await Promise.race([promise, mine.stopping]);
  } finally {
    await takeTurn();
    restore();
    enter();
  }
  // It may have been stopped while waiting for its turn.
  if (mine.killed) throw new StopSignal();
  return value;
}

// Starts a task, which runs at once until it first pauses.
async function startTask(action) {
  const restore = saveContext();
  const myTurn = new Promise((resolve) => queue.unshift(resolve));
  const task = new TaskValue();
  job.tasks.push(task);
  task.promise = (async () => {
    try {
      task.result = await action();
    } catch (error) {
      task.error = error;
    } finally {
      task.done = true;
      leave();
      releaseTurn();
    }
  })();
  await myTurn;
  restore();
  enter();
  return task;
}

// Starts a process. Like a task it runs at once until it first pauses, but
// nothing waits for it to end.
async function startProcess(name, action) {
  const restore = saveContext();
  leave();
  const child = new Job();
  const { folder, textColor, backgroundColor } = job;
  Object.assign(child, { folder, textColor, backgroundColor, id: ++lastProcess, mark: -1 });
  const started = new ProcessValue(name, child);
  processes.set(child.id, started);
  const myTurn = new Promise((resolve) => queue.unshift(resolve));
  started.promise = (async () => {
    job = child;
    calls = 0;
    loops = 0;
    enter();
    const errors = [];
    try {
      // An async function gives a task: the process is over when that is.
      const result = await action();
      started.result = result instanceof TaskValue ? await awaitValue(result) : result;
    } catch (error) {
      errors.push(error);
      started.error ??= error;
      // "exit" ends the tasks of the process too.
      if (error instanceof StopSignal) child.stop();
    }
    const others = await finishTasks();
    // An awaited process gives its error to whoever awaits it.
    if (!started.awaited) others.unshift(...errors);
    for (const error of others) {
      if (error instanceof StopSignal) continue;
      moveCursorToEnd();
      print('process ' + child.id + ': '
        + (error instanceof ScriptError ? describe(error) : 'error: ' + error.message));
    }
    processes.delete(child.id);
    started.done = true;
    leave();
    releaseTurn();
  })();
  await myTurn;
  restore();
  enter();
  return started;
}

// Ends a process: it does not get another line run.
function killProcess(id) {
  const found = processes.get(id);
  if (!found) return false;
  processes.delete(id);
  found.error = new ScriptError('process ' + id + ' was killed');
  found.job.stop();
  return true;
}

// "await value": waits for a task, or for each task in an array.
async function awaitValue(value) {
  if (Array.isArray(value)) {
    const results = [];
    for (const item of value) results.push(await awaitValue(item));
    return results;
  }
  if (!(value instanceof TaskValue)) return value;
  value.awaited = true;
  if (!value.done) await suspend(value.promise);
  if (value.error) throw value.error;
  return value.result;
}

// Waits for the tasks of this job that nothing has awaited, so that it is over
// only when they are. Returns the errors they ran into.
async function finishTasks() {
  const mine = job;
  while (mine.tasks.some((task) => !task.done)) {
    leave();
    releaseTurn();
    await Promise.all(mine.tasks.map((task) => task.promise));
    await takeTurn();
    job = mine;
    enter();
  }
  return mine.tasks
    .filter((task) => task.error && !task.awaited)
    .map((task) => task.error);
}
