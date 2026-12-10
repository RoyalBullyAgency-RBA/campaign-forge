export type Banned = { selector: string; message: string };

export const SLEEPS: Banned[];
export const TIMERS_IN_FAKES: Banned[];
export const TIMEOUTS: Banned[];
export const RERUNS: Banned[];
export const SHARED_STATE: Banned[];
export const EARLY_READS: Banned[];
export const CLOCK_READS: string[];
export const CLOCK_IN_TESTS: Banned[];
export const SWALLOWED_ERRORS: Banned[];
export const UNCHECKED_INPUT: Banned[];
export const UNVERSIONED_UPDATES: Banned[];
export const CHAIN: number;
export const PARTIAL_READS: Banned[];
export const STALE_REFRESHES: Banned[];
export const RAW_CONTROLS: Banned[];
export const MOTION_IN_JOURNEYS: Banned[];
export const SCRIPTED_MOTION: Banned[];
