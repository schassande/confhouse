import { describe, test } from 'node:test';
import { assertFails, assertSucceeds } from '@firebase/rules-unit-testing';
import { CONFERENCE_A, CONFERENCE_B, asUser, seed, seedConferences, useRulesTestEnvironment } from './helpers.mjs';

const env = useRulesTestEnvironment();

/**
 * Builds a sponsor document as written by the sponsor application page.
 * @param overrides Fields overriding the defaults.
 * @returns Sponsor document data.
 */
function sponsorDoc(overrides = {}) {
  return {
    conferenceId: CONFERENCE_A,
    name: 'Acme',
    status: 'CANDIDATE',
    statusDate: '2026-01-01',
    paymentStatus: 'PENDING',
    paymentStatusDate: '2026-01-01',
    description: { en: 'Acme' },
    sponsorTypeId: 'gold',
    logo: '',
    website: { en: 'https://acme.test' },
    boothName: '',
    boothWishes: [],
    boothWishesDate: '',
    registrationDate: '2026-01-01',
    adminEmails: ['admin@acme.test'],
    participantTicketIds: [],
    lastUpdated: '1',
    ...overrides,
  };
}

describe('sponsor rules', () => {
  test('a sponsor admin can update the self-service fields', async () => {
    await seedConferences(env());
    await seed(env(), { 'sponsor/s1': sponsorDoc() });
    const db = asUser(env(), 'sa', 'admin@acme.test');
    await assertSucceeds(db.doc('sponsor/s1').update({
      name: 'Acme Corp',
      description: { en: 'New' },
      adminEmails: ['admin@acme.test', 'other@acme.test'],
      boothWishes: ['B1'],
      lastUpdated: '2',
    }));
  });

  test('a sponsor admin can save the full document as the sponsor application page does', async () => {
    await seedConferences(env());
    await seed(env(), { 'sponsor/s1': sponsorDoc({ status: 'CONFIRMED', boothName: 'A1', acceptedNumber: 2 }) });
    const db = asUser(env(), 'sa', 'admin@acme.test');
    await assertSucceeds(db.doc('sponsor/s1').set(
      sponsorDoc({ status: 'CONFIRMED', boothName: 'A1', acceptedNumber: 2, name: 'Acme Corp', lastUpdated: '2' })
    ));
  });

  test('a sponsor admin can move a potential sponsor to candidate', async () => {
    await seedConferences(env());
    await seed(env(), { 'sponsor/s1': sponsorDoc({ status: 'POTENTIAL' }) });
    const db = asUser(env(), 'sa', 'admin@acme.test');
    await assertSucceeds(db.doc('sponsor/s1').update({ status: 'CANDIDATE' }));
  });

  test('a stranger cannot add themselves to the admins of a sponsor', async () => {
    await seedConferences(env());
    await seed(env(), { 'sponsor/s1': sponsorDoc() });
    const db = asUser(env(), 'evil', 'evil@test.dev');
    await assertFails(db.doc('sponsor/s1').update({ adminEmails: ['admin@acme.test', 'evil@test.dev'] }));
  });

  for (const [field, value] of [
    ['status', 'CONFIRMED'],
    ['paymentStatus', 'PAID'],
    ['participantTicketIds', ['ticket-of-someone-else']],
    ['acceptedNumber', 1],
    ['boothName', 'A1'],
    ['businessEvents', []],
    ['documents', { invoiceSentAt: '2026-01-02' }],
  ]) {
    test(`a sponsor admin cannot change ${field}`, async () => {
      await seedConferences(env());
      await seed(env(), { 'sponsor/s1': sponsorDoc() });
      const db = asUser(env(), 'sa', 'admin@acme.test');
      await assertFails(db.doc('sponsor/s1').update({ [field]: value }));
    });
  }

  test('a sponsor admin cannot change the sponsor type once confirmed', async () => {
    await seedConferences(env());
    await seed(env(), { 'sponsor/s1': sponsorDoc({ status: 'CONFIRMED' }) });
    const db = asUser(env(), 'sa', 'admin@acme.test');
    await assertFails(db.doc('sponsor/s1').update({ sponsorTypeId: 'platinum' }));
  });

  test('a candidate sponsor can be created by its own admin', async () => {
    await seedConferences(env());
    const db = asUser(env(), 'sa', 'admin@acme.test');
    await assertSucceeds(db.doc('sponsor/new').set(sponsorDoc()));
  });

  test('a candidate sponsor cannot be created with existing ticket ids', async () => {
    await seedConferences(env());
    const db = asUser(env(), 'sa', 'admin@acme.test');
    await assertFails(db.doc('sponsor/new').set(sponsorDoc({ participantTicketIds: ['ticket-of-someone-else'] })));
  });

  test('a candidate sponsor cannot be created with an accepted number', async () => {
    await seedConferences(env());
    const db = asUser(env(), 'sa', 'admin@acme.test');
    await assertFails(db.doc('sponsor/new').set(sponsorDoc({ acceptedNumber: 3 })));
  });

  test('an organizer can confirm a sponsor of their conference', async () => {
    await seedConferences(env());
    await seed(env(), { 'sponsor/s1': sponsorDoc() });
    const db = asUser(env(), 'orga', 'orga@a.test');
    await assertSucceeds(db.doc('sponsor/s1').update({ status: 'CONFIRMED', boothName: 'A1' }));
  });

  test('an organizer cannot move a sponsor to another conference', async () => {
    await seedConferences(env());
    await seed(env(), { 'sponsor/s1': sponsorDoc() });
    const db = asUser(env(), 'orga', 'orga@a.test');
    await assertFails(db.doc('sponsor/s1').update({ conferenceId: CONFERENCE_B }));
  });
});
