// "async" and "await". Only one task runs at a time. Another gets its turn
// only when the running one pauses: in wait(), ask(), edit() or await.

// A call of an async function: it has a result once it has finished.
class TaskValue {
  done = false;
  result = '';
  error = null;
  awaited = false;
  promise = null;
}

// Tasks ready to go on, in the order they will get their turn.
let queue = [];
// True while no task holds the turn.
let idle = true;
// The tasks started by the line that is running.
let tasks = [];
// Rejects when the program is stopped, which ends every pause.
let stopping = null;
let stopTasks = () => {};

// Forgets the last program. The caller has the turn.
function startTasks() {
  queue = [];
  idle = false;
  tasks = [];
  lastQuestion = Promise.resolve();
  stopping = new Promise((resolve, reject) => {
    stopTasks = () => reject(new StopSignal());
  });
  stopping.catch(() => {});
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
  const context = { scope, calls, loops, program };
  return () => ({ scope, calls, loops, program } = context);
}

// Lets other tasks run until the promise is settled.
async function suspend(promise) {
  const restore = saveContext();
  releaseTurn();
  try {
    return await Promise.race([promise, stopping]);
  } finally {
    await takeTurn();
    restore();
  }
}

// Starts a task, which runs at once until it first pauses.
async function startTask(action) {
  const restore = saveContext();
  const myTurn = new Promise((resolve) => queue.unshift(resolve));
  const task = new TaskValue();
  tasks.push(task);
  task.promise = (async () => {
    try {
      task.result = await action();
    } catch (error) {
      task.error = error;
    } finally {
      task.done = true;
      releaseTurn();
    }
  })();
  await myTurn;
  restore();
  return task;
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

// Waits for the tasks nothing has awaited, so that the program is over when
// the prompt comes back. Returns the errors they ran into.
async function finishTasks() {
  while (tasks.some((task) => !task.done)) {
    releaseTurn();
    await Promise.all(tasks.map((task) => task.promise));
    await takeTurn();
  }
  return tasks
    .filter((task) => task.error && !task.awaited)
    .map((task) => task.error);
}
