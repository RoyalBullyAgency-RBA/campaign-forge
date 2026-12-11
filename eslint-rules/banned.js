// Kinds of mistake lint fails by their shape, as lists for `no-restricted-syntax`. A later config
// block replaces an earlier block's list instead of adding to it, so eslint.config.js builds each
// group of files' whole list from these, in one place. Every message names the fix, and
// tests/unit/banned.test.ts holds each list to a mistake it fails and the fix it passes.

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
  "Tests don't sleep. Wait on what you expect: expect(locator).toBeVisible(), or expect.poll(() => value).",
);

/** A fake that changes by itself makes every test of it depend on when it ran. */
export const TIMERS_IN_FAKES = each(
  [
    `CallExpression[callee.name=${TIMERS}]`,
    `CallExpression[callee.object.name=${GLOBALS}][callee.property.name=${TIMERS}]`,
    "ImportDeclaration[source.value=/^(node:)?timers(\\/promises)?$/]",
  ],
  "A fake changes only when the app or a test calls it, never on a timer. Give the fake a call the test makes to cause the change.",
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
  "Each test makes what it uses, inside the test: its own user, its own rows, its own fake's state. Nothing is set up once for many tests or kept between them.",
);

const ONE_LOOK =
  "/^(allTextContents|allInnerTexts|textContent|innerText|innerHTML|inputValue|count|all|isVisible|isHidden|isEnabled|isDisabled|isChecked|isEditable)$/";
const POLLED = ":not(CallExpression[callee.object.name='expect'][callee.property.name='poll'] *)";

/** A read of the page that doesn't wait answers with whatever has loaded so far. */
export const EARLY_READS = each(
  [
    `CallExpression[arguments.length=0][callee.property.name=${ONE_LOOK}]${POLLED}`,
    `CallExpression[callee.property.name='getAttribute']${POLLED}`,
  ],
  "A journey doesn't read the page once: the read doesn't wait, so it answers with whatever has loaded so far. Say what you expect with expect(locator), which waits (toHaveText, toHaveCount, toHaveValue, toHaveAttribute, toBeVisible), or ask again with expect.poll. Find a thing by what the journey made, never by what was on the page before it.",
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
  "A failure is never dropped. Let it throw, or handle it where the person finds out: showError() from src/lib/show-error.ts, or a Result (src/lib/result.ts) the caller has to check.",
);

/**
 * A server function that takes data parses it first: what arrives is whatever the caller sent.
 * The installed TanStack Start names the step `.validator`, and keeps `.inputValidator` as a
 * deprecated name for it, so both count as parsing.
 */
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

const UPDATE =
  "CallExpression[callee.property.name='update'][callee.object.callee.property.name='from']";

/** A save that doesn't check the version its editor read silently undoes whoever saved in between. */
export const UNVERSIONED_UPDATES = each(
  [
    `${UPDATE}:not(CallExpression[callee.property.name='eq'][arguments.0.value='version'] CallExpression)`,
    `${UPDATE}:not(:has(.arguments > Property[key.name='version']))`,
  ],
  'A save of what a person read and changed checks the version they read: .update({ ...changed, version: read + 1 }).eq("version", read), and no row back means someone else saved first. A write that reads nothing first goes through a database function (.rpc).',
);

/** How many calls after .from() or .rpc() a query's chain is followed back through. */
export const CHAIN = 10;

/** The data API cuts a list at its row limit and doesn't say so. */
export const PARTIAL_READS = [
  {
    selector: "CallExpression[callee.property.name=/^(limit|range)$/]",
    message:
      "The data API cuts a list at its row limit without saying so. Read a list with everyRow() or pageOf() from src/server/db.ts, and leave .limit() and .range() to them.",
  },
  ...Array.from({ length: CHAIN }, (_, calls) => ({
    selector: `AwaitExpression[argument${".callee.object".repeat(calls)}.callee.property.name=/^(from|rpc)$/]:not(CallExpression[callee.name=/^(must|maybe|ok)$/] > AwaitExpression)`,
    message:
      'A database answer goes through must(), maybe() or ok() from src/server/db.ts, which throw when the call failed. A list goes through everyRow(() => query) with .select(columns, { count: "exact" }), which reads all of it, or pageOf().',
  })),
];

/** A refresh that a read already on its way can answer shows what was there before the change. */
export const STALE_REFRESHES = each(
  ["CallExpression[callee.property.name=/^(invalidateQueries|refetchQueries)$/]"],
  "After a change, read again with refreshed(queryClient, keys) from src/lib/refreshed.ts, which first drops a read that began before the change.",
);

/** A page the server rendered shows its controls before they work. */
export const RAW_CONTROLS = each(
  [
    "JSXOpeningElement[name.name=/^(button|form)$/]:has(JSXAttribute[name.name=/^(onClick|onSubmit)$/])",
  ],
  "A button or form that does something is a Button, an ActionButton or an ActionForm (src/ui/action.tsx). They stay off until the page is ready and while their own work runs, and show the error when it fails. Return the work's promise from onClick so the button knows when it ends.",
);

/**
 * A value made fresh on each run, such as a random suffix on a name or a random email, puts
 * different pixels in the same commit's screenshots, so none can say whether a change altered a
 * screen.
 */
export const RANDOM_IN_JOURNEYS = each(
  [
    "CallExpression[callee.name=/^(randomUUID|randomBytes|randomInt|getRandomValues)$/]",
    "CallExpression[callee.property.name=/^(randomUUID|randomBytes|randomInt|getRandomValues)$/]",
    "CallExpression[callee.object.name='Math'][callee.property.name='random']",
    "ImportDeclaration[source.value=/^(node:)?crypto$/] > ImportSpecifier[imported.name=/^random/]",
  ],
  'A journey makes the same things on every run, so the same commit gives the same screenshots: name them plainly ("Harbor Lane Bakery", newTeammate("Stefan", …), "stefan.new@test.local"). Each journey starts from the database the run started with (tests/e2e/fixtures.ts), so nothing another test made is there to tell apart.',
);

/** A page in the middle of a fade is one no person stops to look at, and no check should read. */
export const MOTION_IN_JOURNEYS = each(
  [
    "Property[key.name='reducedMotion']",
    "Property[key.value='reducedMotion']",
    "CallExpression[callee.property.name='emulateMedia']",
  ],
  "Journeys run with reduced motion (playwright.config.ts), so the app ends every fade and slide at once and nothing a screenshot or the accessibility check reads is halfway through one. Keep the config's media for every page, a second person's too.",
);

/** A screenshot taken by hand skips shot()'s wait for the page to finish changing, images included. */
export const HAND_SHOTS = each(
  ["CallExpression[callee.property.name='screenshot']"],
  'A journey takes a screenshot with shot("name") (tests/e2e/fixtures.ts), or shot("name", otherPage) for another page: it waits until every image on the page has arrived and nothing is halfway through a fade, and checks the page for WCAG 2.2. A screenshot by hand can show a photo still on its way as a blank.',
);

/** A script's animation runs whether or not the person asked for less motion. */
export const SCRIPTED_MOTION = each(
  ["CallExpression[callee.property.name='animate']"],
  "Animate with CSS, a transition or an animate-* class: src/styles.css ends it at once for a person who asks for less motion, and for the journeys. A script's element.animate() runs regardless.",
);
