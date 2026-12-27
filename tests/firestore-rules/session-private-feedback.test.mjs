import { describe, test } from 'node:test';
import { assertFails, assertSucceeds } from '@firebase/rules-unit-testing';
import { CONFERENCE_A, asUser, personDoc, seed, seedConferences, useRulesTestEnvironment } from './helpers.mjs';

const env = useRulesTestEnvironment();

/** Seeds a conference session of two speakers and its private feedback URL. */
async function seedPrivateFeedback() {
  await seedConferences(env());
  await seed(env(), {
    'person/sp1': personDoc('sp1', 'sp1@test.dev'),
    'person/sp2': personDoc('sp2', 'sp2@test.dev'),
    'person/other': personDoc('other', 'other@test.dev'),
    'session/s1': {
      title: 'Talk',
      speaker1Id: 'sp1',
      speaker2Id: 'sp2',
      speaker3Id: '',
      conference: { conferenceId: CONFERENCE_A, status: 'PROGRAMMED' },
    },
    'session-private-feedback/s1': {
      conferenceId: CONFERENCE_A,
      sessionId: 's1',
      privateUrl: 'https://voxxrin.test/editor/secret',
    },
  });
}

describe('session private feedback rules', () => {
  test('a speaker of the session can read its private feedback URL', async () => {
    await seedPrivateFeedback();
    await assertSucceeds(asUser(env(), 'sp2', 'sp2@test.dev').doc('session-private-feedback/s1').get());
  });

  test('an organizer of the conference can read the private feedback URL', async () => {
    await seedPrivateFeedback();
    await assertSucceeds(asUser(env(), 'orga', 'orga@a.test').doc('session-private-feedback/s1').get());
  });

  test('another user cannot read the private feedback URL', async () => {
    await seedPrivateFeedback();
    await assertFails(asUser(env(), 'other', 'other@test.dev').doc('session-private-feedback/s1').get());
  });

  test('an anonymous visitor cannot read the private feedback URL', async () => {
    await seedPrivateFeedback();
    await assertFails(env().unauthenticatedContext().firestore().doc('session-private-feedback/s1').get());
  });

  test('clients cannot write private feedback URLs', async () => {
    await seedPrivateFeedback();
    await assertFails(asUser(env(), 'orga', 'orga@a.test').doc('session-private-feedback/s1').update({ privateUrl: 'x' }));
  });
});
