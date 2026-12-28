import { HttpError } from './common';

/**
 * Applies the platform conference creation policy, mirroring the `conference` create Firestore rule:
 * when `onlyPlatformAdminCanCreateConference` is enabled, only platform admins can create conferences,
 * including through duplication. Throws HttpError(403) otherwise.
 * @param platformConfig Platform configuration flags.
 * @param requesterIsPlatformAdmin Whether the requester person is a platform admin.
 */
export function assertConferenceCreationAllowed(
  platformConfig: { onlyPlatformAdminCanCreateConference?: boolean },
  requesterIsPlatformAdmin: boolean
): void {
  if (platformConfig.onlyPlatformAdminCanCreateConference === true && !requesterIsPlatformAdmin) {
    throw new HttpError(
      403,
      'Forbidden: only platform admins can create conferences',
      'conference creation rejected: requester is not platform admin'
    );
  }
}
