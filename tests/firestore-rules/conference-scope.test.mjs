import { describe, test } from 'node:test';
import { assertFails, assertSucceeds } from '@firebase/rules-unit-testing';
import { CONFERENCE_A, CONFERENCE_B, asUser, seed, seedConferences, useRulesTestEnvironment } from './helpers.mjs';

const env = useRulesTestEnvironment();

/** Collections whose documents carry a top-level `conferenceId` scoping organizer access. */
const SCOPED_COLLECTIONS = [
  'conferenceSecret',
  'conference-hall-config',
  'conference-speaker',
  'session-allocation',
  'activity',
  'activityParticipation',
  'voxxrin-config',
  'billetweb-config',
];

describe('conference scoped collections', () => {
  for (const collection of SCOPED_COLLECTIONS) {
    test(`${collection}: an organizer can update a document of their conference`, async () => {
      await seedConferences(env());
      await seed(env(), { [`${collection}/doc1`]: { conferenceId: CONFERENCE_A, value: 1 } });
      const db = asUser(env(), 'orga', 'orga@a.test');
      await assertSucceeds(db.doc(`${collection}/doc1`).update({ value: 2 }));
    });

    test(`${collection}: an organizer cannot move a document to another conference`, async () => {
      await seedConferences(env());
      await seed(env(), { [`${collection}/doc1`]: { conferenceId: CONFERENCE_A, value: 1 } });
      const db = asUser(env(), 'orga', 'orga@a.test');
      await assertFails(db.doc(`${collection}/doc1`).update({ conferenceId: CONFERENCE_B }));
    });

    test(`${collection}: an organizer cannot write into another conference`, async () => {
      await seedConferences(env());
      const db = asUser(env(), 'orga', 'orga@a.test');
      await assertFails(db.doc(`${collection}/doc1`).set({ conferenceId: CONFERENCE_B, value: 1 }));
    });
  }
});
