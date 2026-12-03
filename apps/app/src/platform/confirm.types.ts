export interface ConfirmRequest {
  title: string;
  /** The consequence, in plain words (M01-R15). */
  message: string;
  confirmLabel: string;
  cancelLabel: string;
}

/** Asks the guardian to confirm a destructive action. Resolves `true` only on confirm. */
export type ConfirmDestructive = (request: ConfirmRequest) => Promise<boolean>;
