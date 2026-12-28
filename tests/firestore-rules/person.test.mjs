import { describe, test } from 'node:test';
import { assertFails, assertSucceeds } from '@firebase/rules-unit-testing';
import { CONFERENCE_A, asUser, personDoc, seed, seedConferences, useRulesTestEnvironment } from './helpers.mjs';

const env = useRulesTestEnvironment();

/** Seeds an account owner, a speaker without account submitted to conference A and a platform admin. */
async function seedPersons() {
  await seedConferences(env());
  await seed(env(), {
    'person/owner': personDoc('owner', 'owner@test.dev'),
    'person/speaker': personDoc('speaker', 'speaker@test.dev', {
      hasAccount: false,
      isSpeaker: true,
      speaker: { company: 'Acme', bio: '', submittedConferenceIds: [CONFERENCE_A] },
    }),
    'person/speakerWithAccount': personDoc('speakerWithAccount', 'speaker2@test.dev', {
      isSpeaker: true,
      speaker: { company: 'Acme', bio: '', submittedConferenceIds: [CONFERENCE_A] },
    }),
    'person/admin': personDoc('admin', 'admin@test.dev', { isPlatformAdmin: true }),
  });
}

describe('person rules', () => {
  test('an owner can update their profile fields', async () => {
    await seedPersons();
    const db = asUser(env(), 'owner', 'owner@test.dev');
    await assertSucceeds(db.doc('person/owner').update({ firstName: 'New', preferredLanguage: 'fr', lastUpdated: '2' }));
  });

  test('an owner cannot grant themselves platform admin', async () => {
    await seedPersons();
    const db = asUser(env(), 'owner', 'owner@test.dev');
    await assertFails(db.doc('person/owner').update({ isPlatformAdmin: true }));
  });

  test('an organizer can edit a speaker who submitted to their conference', async () => {
    await seedPersons();
    const db = asUser(env(), 'orga', 'orga@a.test');
    await assertSucceeds(db.doc('person/speaker').update({ 'speaker.bio': 'Updated bio' }));
  });

  test('an organizer cannot grant platform admin to a speaker', async () => {
    await seedPersons();
    const db = asUser(env(), 'orga', 'orga@a.test');
    await assertFails(db.doc('person/speaker').update({ isPlatformAdmin: true }));
  });

  test('an organizer cannot change the email of a speaker who has an account', async () => {
    await seedPersons();
    const db = asUser(env(), 'orga', 'orga@a.test');
    await assertFails(db.doc('person/speakerWithAccount').update({ email: 'orga+alias@a.test' }));
  });

  test('an organizer cannot change the account flag of a speaker who has an account', async () => {
    await seedPersons();
    const db = asUser(env(), 'orga', 'orga@a.test');
    await assertFails(db.doc('person/speakerWithAccount').update({ hasAccount: false }));
  });

  test('a platform admin can change the platform admin flag of another person', async () => {
    await seedPersons();
    const db = asUser(env(), 'admin', 'admin@test.dev');
    await assertSucceeds(db.doc('person/owner').update({ isPlatformAdmin: true }));
  });

  test('a client cannot create a person flagged as platform admin', async () => {
    await seedConferences(env());
    const db = asUser(env(), 'newcomer', 'newcomer@test.dev');
    await assertFails(db.doc('person/newcomer').set(personDoc('newcomer', 'newcomer@test.dev', { isPlatformAdmin: true })));
  });

  test('an unverified user cannot update their person', async () => {
    await seedPersons();
    const db = asUser(env(), 'owner', 'owner@test.dev', false);
    await assertFails(db.doc('person/owner').update({ firstName: 'New' }));
  });
});

describe('person read rules', () => {
  test('an anonymous visitor cannot read persons', async () => {
    await seedPersons();
    const db = env().unauthenticatedContext().firestore();
    await assertFails(db.doc('person/owner').get());
  });

  test('a signed-in user can read persons, even before email verification', async () => {
    await seedPersons();
    const db = asUser(env(), 'newcomer', 'newcomer@test.dev', false);
    await assertSucceeds(db.doc('person/owner').get());
  });
});
