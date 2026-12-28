import test from 'node:test';
import assert from 'node:assert/strict';
import { HttpError } from '../conference/common';
import { assertConferenceCreationAllowed } from '../conference/creation-policy';

test('assertConferenceCreationAllowed lets an organizer duplicate when creation is open', () => {
  assert.doesNotThrow(() => assertConferenceCreationAllowed({ onlyPlatformAdminCanCreateConference: false }, false));
});

test('assertConferenceCreationAllowed refuses a non admin when only platform admins can create conferences', () => {
  assert.throws(
    () => assertConferenceCreationAllowed({ onlyPlatformAdminCanCreateConference: true }, false),
    (error: unknown) => error instanceof HttpError && error.status === 403
  );
});

test('assertConferenceCreationAllowed lets a platform admin create when creation is restricted', () => {
  assert.doesNotThrow(() => assertConferenceCreationAllowed({ onlyPlatformAdminCanCreateConference: true }, true));
});
