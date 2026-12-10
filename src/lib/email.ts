// Email addresses, compared as the auth server keeps them.

/**
 * An email address as the auth server keeps it: without spaces around it, and in lowercase. Two
 * addresses that read the same this way are the same account's.
 */
export const keptEmail = (email: string): string => email.trim().toLowerCase();
