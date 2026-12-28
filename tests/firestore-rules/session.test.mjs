import { describe, test } from 'node:test';
import { assertFails, assertSucceeds } from '@firebase/rules-unit-testing';
import { CONFERENCE_A, CONFERENCE_B, asUser, personDoc, seed, seedConferences, useRulesTestEnvironment } from './helpers.mjs';

const env = useRulesTestEnvironment();

/**
 * Builds a session document.
 * @param conference Conference block, or `null` for a draft not attached to any conference.
 * @param overrides Fields overriding the defaults.
 * @returns Session document data.
 */
function sessionDoc(conference, overrides = {}) {
  return {
    title: 'Talk',
    abstract: '',
    references: '',
    sessionType: '',
    speaker1Id: 'sp1',
    speaker2Id: 'sp2',
    speaker3Id: '',
    lastChangeDate: '2026-01-01',
    search: 'talk',
    conference,
    lastUpdated: '1',
    ...overrides,
  };
}

/**
 * Builds the conference block of a session.
 * @param conferenceId Conference id.
 * @param status Session status in that conference.
 * @returns Session conference block.
 */
function conferenceBlock(conferenceId, status = 'SUBMITTED') {
  return { conferenceId, status, sessionTypeId: '', trackId: '', overriddenFields: [] };
}

/** Seeds conferences and the two speakers of the default session. */
async function seedSpeakers() {
  await seedConferences(env());
  await seed(env(), {
    'person/sp1': personDoc('sp1', 'sp1@test.dev'),
    'person/sp2': personDoc('sp2', 'sp2@test.dev'),
  });
}

describe('session rules', () => {
  test('the first speaker of a draft session can update it', async () => {
    await seedSpeakers();
    await seed(env(), { 'session/s1': sessionDoc(null) });
    const db = asUser(env(), 'sp1', 'sp1@test.dev');
    await assertSucceeds(db.doc('session/s1').update({ title: 'Better talk' }));
  });

  test('the second speaker of a draft session can update it', async () => {
    await seedSpeakers();
    await seed(env(), { 'session/s1': sessionDoc(null) });
    const db = asUser(env(), 'sp2', 'sp2@test.dev');
    await assertSucceeds(db.doc('session/s1').update({ title: 'Better talk' }));
  });

  test('a speaker cannot update a session attached to a conference', async () => {
    await seedSpeakers();
    await seed(env(), { 'session/s1': sessionDoc(conferenceBlock(CONFERENCE_A)) });
    const db = asUser(env(), 'sp2', 'sp2@test.dev');
    await assertFails(db.doc('session/s1').update({ 'conference.status': 'ACCEPTED' }));
  });

  test('a speaker cannot attach their draft to a conference', async () => {
    await seedSpeakers();
    await seed(env(), { 'session/s1': sessionDoc(null) });
    const db = asUser(env(), 'sp1', 'sp1@test.dev');
    await assertFails(db.doc('session/s1').update({ conference: conferenceBlock(CONFERENCE_A, 'ACCEPTED') }));
  });

  test('an organizer can create a session in their conference', async () => {
    await seedSpeakers();
    const db = asUser(env(), 'orga', 'orga@a.test');
    await assertSucceeds(db.doc('session/s1').set(sessionDoc(conferenceBlock(CONFERENCE_A, 'DRAFT'))));
  });

  test('a user cannot create a session in a conference they do not organize', async () => {
    await seedSpeakers();
    const db = asUser(env(), 'sp1', 'sp1@test.dev');
    await assertFails(db.doc('session/s1').set(sessionDoc(conferenceBlock(CONFERENCE_B, 'ACCEPTED'))));
  });

  test('a user can create a draft session where they are the first speaker', async () => {
    await seedSpeakers();
    const db = asUser(env(), 'sp1', 'sp1@test.dev');
    await assertSucceeds(db.doc('session/s1').set(sessionDoc(null)));
  });

  test('a user cannot create a draft session on behalf of another speaker', async () => {
    await seedSpeakers();
    const db = asUser(env(), 'sp2', 'sp2@test.dev');
    await assertFails(db.doc('session/s1').set(sessionDoc(null)));
  });

  test('an organizer cannot move a session to another conference', async () => {
    await seedSpeakers();
    await seed(env(), { 'session/s1': sessionDoc(conferenceBlock(CONFERENCE_A)) });
    const db = asUser(env(), 'orga', 'orga@a.test');
    await assertFails(db.doc('session/s1').update({ 'conference.conferenceId': CONFERENCE_B }));
  });
});
