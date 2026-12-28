import test from 'node:test';
import assert from 'node:assert/strict';
import { HttpError } from '../conference/common';
import { AccountAction, assertAccountActionAllowed } from '../person/account-admin-policy';

const speakerOfConference = { linkedToConference: true, isPlatformAdmin: false, isOrganizer: false };

for (const action of ['get', 'resendVerification', 'verifyEmail', 'delete'] as AccountAction[]) {
  test(`assertAccountActionAllowed allows ${action} on a speaker of the conference`, () => {
    assert.doesNotThrow(() => assertAccountActionAllowed(action, speakerOfConference));
  });

  test(`assertAccountActionAllowed refuses ${action} on a person outside the conference`, () => {
    assert.throws(
      () => assertAccountActionAllowed(action, { ...speakerOfConference, linkedToConference: false }),
      (error: unknown) => error instanceof HttpError && error.status === 403
    );
  });
}

for (const action of ['verifyEmail', 'delete'] as AccountAction[]) {
  test(`assertAccountActionAllowed refuses ${action} on a platform admin`, () => {
    assert.throws(
      () => assertAccountActionAllowed(action, { ...speakerOfConference, isPlatformAdmin: true }),
      (error: unknown) => error instanceof HttpError && error.status === 403
    );
  });

  test(`assertAccountActionAllowed refuses ${action} on an organizer`, () => {
    assert.throws(
      () => assertAccountActionAllowed(action, { ...speakerOfConference, isOrganizer: true }),
      (error: unknown) => error instanceof HttpError && error.status === 403
    );
  });
}

test('assertAccountActionAllowed lets an organizer read the account of a speaker who also organizes', () => {
  assert.doesNotThrow(() => assertAccountActionAllowed('get', { ...speakerOfConference, isOrganizer: true }));
});
