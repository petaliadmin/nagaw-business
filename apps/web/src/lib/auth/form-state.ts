/*
 * Kept apart from the schemas: client forms import it without the number
 * checks of the server and their telephone plans (ADR-064).
 */

export type FormState = {
  status: 'idle' | 'error' | 'success';
  message?: string;
  fieldErrors?: Record<string, string>;
  /** The API's error code, when a page shows a case of its own. */
  code?: string;
};

export const initialFormState: FormState = { status: 'idle' };
