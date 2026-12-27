import { describe, test } from 'node:test';
import { assertFails, assertSucceeds } from '@firebase/rules-unit-testing';
import { asUser, seed, useRulesTestEnvironment } from './helpers.mjs';

const env = useRulesTestEnvironment();

describe('organizer email domain', () => {
  test('a user of the organizer domain is an organizer', async () => {
    await seed(env(), { 'conference/c1': { name: 'C1', organizerEmails: [], organizerEmailDomain: 'a.test' } });
    await assertSucceeds(asUser(env(), 'u', 'someone@a.test').doc('conference/c1').update({ name: 'C1 bis' }));
  });

  test('the domain is a plain domain, not a regular expression', async () => {
    await seed(env(), { 'conference/c1': { name: 'C1', organizerEmails: [], organizerEmailDomain: 'a.test' } });
    await assertFails(asUser(env(), 'u', 'evil@aXtest').doc('conference/c1').update({ name: 'pwned' }));
  });

  test('a wildcard-looking domain does not match every email', async () => {
    await seed(env(), { 'conference/c1': { name: 'C1', organizerEmails: [], organizerEmailDomain: '.*' } });
    await assertFails(asUser(env(), 'u', 'evil@x.test').doc('conference/c1').update({ name: 'pwned' }));
  });

  test('a subdomain of the organizer domain is not an organizer', async () => {
    await seed(env(), { 'conference/c1': { name: 'C1', organizerEmails: [], organizerEmailDomain: 'a.test' } });
    await assertFails(asUser(env(), 'u', 'evil@evil.a.test').doc('conference/c1').update({ name: 'pwned' }));
  });

  test('a domain configured with a leading @ still matches', async () => {
    await seed(env(), { 'conference/c1': { name: 'C1', organizerEmails: [], organizerEmailDomain: '@a.test' } });
    await assertSucceeds(asUser(env(), 'u', 'someone@a.test').doc('conference/c1').update({ name: 'C1 bis' }));
  });

  test('organizer domain also applies to conference scoped collections', async () => {
    await seed(env(), { 'conference/c1': { name: 'C1', organizerEmails: [], organizerEmailDomain: '.*' } });
    await assertFails(asUser(env(), 'u', 'evil@x.test').doc('activity/a1').set({ conferenceId: 'c1' }));
  });
});
