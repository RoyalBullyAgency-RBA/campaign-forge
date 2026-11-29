// A fixed wait passes on an idle machine and fails on a busy one, so a test that uses one flakes.
const message =
  "A fixed wait passes or fails with the machine's load. Wait for what it stands for instead: an event, a locator, or expect.poll.";

/** `no-restricted-syntax` entries that refuse Playwright's waitForTimeout, however it is reached. */
export const noFixedWaits = [
  { selector: "MemberExpression[property.name='waitForTimeout']", message },
  { selector: "MemberExpression[property.value='waitForTimeout']", message },
];
