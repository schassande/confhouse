import { HttpError } from '../conference/common';

/** Actions supported by `managePersonAccount`. */
export type AccountAction = 'get' | 'resendVerification' | 'verifyEmail' | 'delete';

/** Supported account actions, in the order exposed by the API. */
export const ACCOUNT_ACTIONS: readonly AccountAction[] = ['get', 'resendVerification', 'verifyEmail', 'delete'];

/** Facts about the target person needed to authorize an account action. */
export interface AccountActionTarget {
  /** The person is a speaker (`conference-speaker`) of the conference organized by the caller. */
  linkedToConference: boolean;
  /** The person is a platform admin. */
  isPlatformAdmin: boolean;
  /** The person organizes at least one conference. */
  isOrganizer: boolean;
}

const PRIVILEGED_TARGET_FORBIDDEN_ACTIONS: readonly AccountAction[] = ['verifyEmail', 'delete'];

/**
 * Checks that a conference organizer may run an account action on a person.
 * The person must be a speaker of the organizer conference. Verifying or deleting the account of a platform admin
 * or of an organizer is refused: it would let any organizer take over or remove privileged accounts.
 * Throws HttpError(403) when the action is not allowed.
 * @param action Requested account action.
 * @param target Facts about the target person.
 */
export function assertAccountActionAllowed(action: AccountAction, target: AccountActionTarget): void {
  if (!target.linkedToConference) {
    throw new HttpError(
      403,
      'Forbidden: person is not a speaker of this conference',
      'managePersonAccount rejected: person not linked to conference',
      { action }
    );
  }
  if (PRIVILEGED_TARGET_FORBIDDEN_ACTIONS.includes(action) && (target.isPlatformAdmin || target.isOrganizer)) {
    throw new HttpError(
      403,
      'Forbidden: privileged account',
      'managePersonAccount rejected: privileged target account',
      { action }
    );
  }
}
