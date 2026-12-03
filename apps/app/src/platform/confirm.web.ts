import type { ConfirmDestructive } from './confirm.types';

export type { ConfirmDestructive, ConfirmRequest } from './confirm.types';

/** On web, the browser's own confirmation dialog. */
export const confirmDestructive: ConfirmDestructive = async ({ title, message }) =>
  typeof window !== 'undefined' && window.confirm(`${title}\n\n${message}`);
