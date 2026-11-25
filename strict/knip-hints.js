/**
 * Writes knip's config hints as one line of JSON. Its own JSON reporter leaves them out.
 * @type {import("knip").Reporter}
 */
export default ({ configurationHints, write }) => {
  const hints = configurationHints.map(({ type, identifier }) => `${type}: ${identifier.toString()}`);
  write?.(JSON.stringify(hints));
};
