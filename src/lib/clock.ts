// The app's one clock. Code that needs the time takes it as an argument, a Date or a Clock, and
// only the app's entry points (a server function's handler, a route's loader) call now() here.
// Lint fails a read of the time anywhere else, so a test always gives the time it wants.

/** Something that says what time it is. */
export type Clock = () => Date;

/** The real time. */
export const now: Clock = () => new Date();
