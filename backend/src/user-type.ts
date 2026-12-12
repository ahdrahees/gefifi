import type { User } from './interfaces';

/** Single source of truth for the session role allowlist. */
export const isUserType = (value: unknown): value is User['userType'] =>
	typeof value === 'string' && ['customer', 'expert', 'supplier'].includes(value);
