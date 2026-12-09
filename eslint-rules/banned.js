// Kinds of mistake that lint fails by their shape, as lists for `no-restricted-syntax`. A later
// config block replaces an earlier block's list instead of adding to it, so eslint.config.js builds
// each group of files' whole list from these, in one place. Every entry's message names the fix,
// and tests/unit/banned.test.ts holds each list to a mistake it fails and the fix it passes.

const TIMERS = "/^(setTimeout|setInterval|setImmediate)$/";
const GLOBALS = "/^(globalThis|window|global|self)$/";

const each = (selectors, message) => selectors.map((selector) => ({ selector, message }));

/** A test that waits a fixed time passes or fails by the machine's speed. */
export const SLEEPS = each(
  [
    `CallExpression[callee.name=${TIMERS}]`,
    `CallExpression[callee.object.name=${GLOBALS}][callee.property.name=${TIMERS}]`,
    "CallExpression[callee.property.name='waitForTimeout']",
    "ImportDeclaration[source.value=/^(node:)?timers(\\/promises)?$/]",
  ],
  "Tests don't sleep. Wait on what you expect to see: expect(locator).toBeVisible(), or expect.poll(() => value).",
);

/** A fake that changes by itself makes every test of it depend on when it ran. */
export const TIMERS_IN_FAKES = each(
  [
    `CallExpression[callee.name=${TIMERS}]`,
    `CallExpression[callee.object.name=${GLOBALS}][callee.property.name=${TIMERS}]`,
    "ImportDeclaration[source.value=/^(node:)?timers(\\/promises)?$/]",
  ],
  "A fake changes only when the app or a test calls it, never on a timer. Add a route the test calls to make the change.",
);

/** A longer limit hides whatever the test was waiting on. */
export const TIMEOUTS = each(
  [
    `CallExpression[callee.property.name=/^(slow|setTimeout|setDefaultTimeout|setDefaultNavigationTimeout)$/]:not([callee.object.name=${GLOBALS}])`,
    "CallExpression[callee.property.name=/^(configure|setConfig)$/]",
    "Property[key.name=/[tT]imeout$/]",
    "Property[key.value=/[tT]imeout$/]",
    "CallExpression[callee.name=/^(it|test)$/][arguments.length>2]",
    "CallExpression[callee.object.name=/^(it|test)$/][arguments.length>2]",
    "CallExpression[callee.callee.object.name=/^(it|test)$/][arguments.length>2]",
  ],
  "Tests keep the runner's own time limits. A test that needs longer is waiting on something it doesn't own, or is more than one journey: find which, and fix that.",
);

/** A test run again until it passes is a test that fails. */
export const RERUNS = each(
  [
    "CallExpression[callee.property.name='toPass']",
    "Property[key.name=/^(retries|retry|repeats)$/]",
    "Property[key.value=/^(retries|retry|repeats)$/]",
  ],
  "Nothing runs again until it passes. A test that passes only sometimes depends on the clock, another test or shared state: find which. To wait for a value, use expect.poll.",
);

/** State one test leaves is state the next one depends on. */
export const SHARED_STATE = each(
  [
    "CallExpression[callee.name=/^(beforeAll|afterAll)$/]",
    "CallExpression[callee.property.name=/^(beforeAll|afterAll)$/]",
    "Program > VariableDeclaration[kind=/^(let|var)$/]",
    "Program > ExportNamedDeclaration > VariableDeclaration[kind=/^(let|var)$/]",
    "CallExpression:matches([callee.name='describe'], [callee.object.name='describe'], [callee.property.name='describe'], [callee.object.property.name='describe']) > :function > BlockStatement > VariableDeclaration[kind=/^(let|var)$/]",
    "MemberExpression[property.name=/^(serial|sequential)$/]",
  ],
  "Each test makes what it uses, inside the test: its own data, its own fake's state. Nothing is set up once for many tests or kept between them.",
);

/** The current time, however it is asked for. A dated `new Date("2026-01-01")` is not a clock read. */
export const CLOCK_READS = [
  "CallExpression[callee.object.name=/^(Date|performance)$/][callee.property.name='now']",
  "CallExpression[callee.object.property.name=/^(Date|performance)$/][callee.property.name='now']",
  "NewExpression[callee.name='Date'][arguments.length=0]",
  "NewExpression[callee.property.name='Date'][arguments.length=0]",
  "CallExpression[callee.name='Date']",
  "MemberExpression[object.name='Temporal'][property.name='Now']",
];

export const CLOCK_IN_TESTS = each(
  CLOCK_READS,
  'A test doesn\'t read the clock: it passes the time it wants, as a dated new Date("2026-01-01T12:00:00Z"), to the code that needs one.',
);

/** A failure that's caught and dropped: nobody finds out it happened. */
export const SWALLOWED_ERRORS = each(
  [
    "CatchClause > BlockStatement[body.length=0]",
    "CatchClause > BlockStatement[body.length=1] > ExpressionStatement > CallExpression[callee.object.name='console']",
    "CallExpression[callee.property.name='catch'] > :function[body.type='BlockStatement'][body.body.length=0]",
    "CallExpression[callee.property.name='catch'] > :function > CallExpression[callee.object.name='console']",
    "CallExpression[callee.property.name='catch'] > :function > BlockStatement[body.length=1] > ExpressionStatement > CallExpression[callee.object.name='console']",
    "CallExpression[callee.property.name='catch'] > MemberExpression[object.name='console']",
  ],
  "A failure is never dropped. Let it throw, or handle it where the person finds out: a toast, or a typed result the caller has to check.",
);

/** A server function that takes data must parse it: what arrives is whatever the caller sent. */
export const UNCHECKED_INPUT = [
  {
    selector:
      "CallExpression[callee.property.name='handler'][arguments.0.params.length>0]:not(:has(.callee CallExpression[callee.property.name=/^(validator|inputValidator)$/]))",
    message:
      "A server function that takes data parses it first: put .validator(<zod schema>) before .handler.",
  },
  {
    selector:
      "CallExpression[callee.property.name='handler']:has(.callee CallExpression[callee.name='createServerFn']):not([arguments.0.type=/^(ArrowFunctionExpression|FunctionExpression)$/])",
    message:
      "Write a server function's handler in place, as .handler(({ data }) => …), so lint can see whether it takes data.",
  },
];
