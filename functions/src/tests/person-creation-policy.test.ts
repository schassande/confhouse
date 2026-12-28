import test from 'node:test';
import assert from 'node:assert/strict';
import {
  resolvePersonCreationMode,
  sanitizePersonForCreation,
} from '../person/creation-policy';

const maliciousBody = {
  id: 'victim-uid',
  email: 'Alice@Example.com',
  firstName: 'Alice',
  lastName: 'Doe',
  preferredLanguage: 'fr',
  hasAccount: true,
  isPlatformAdmin: true,
  unexpected: 'dropped',
  speaker: {
    company: 'Acme',
    bio: 'Bio',
    reference: '',
    photoUrl: '',
    socialLinks: [{ network: 'x', url: 'https://x.test/alice' }],
    conferenceHallId: 'ch-1',
    submittedConferenceIds: ['other-conference'],
  },
};

test('resolvePersonCreationMode recognizes a self sign-up case-insensitively', () => {
  assert.equal(resolvePersonCreationMode('Alice@Example.com', 'alice@example.com'), 'SELF_SIGNUP');
});

test('resolvePersonCreationMode treats any other email as an organizer creation', () => {
  assert.equal(resolvePersonCreationMode('bob@example.com', 'alice@example.com'), 'ORGANIZER');
});

test('sanitizePersonForCreation binds a self sign-up to the caller uid and never grants admin', () => {
  const person = sanitizePersonForCreation(maliciousBody, { mode: 'SELF_SIGNUP', requesterUid: 'alice-uid' });
  assert.equal(person.id, 'alice-uid');
  assert.equal(person.hasAccount, true);
  assert.equal(person.isPlatformAdmin, false);
  assert.equal(person.email, 'Alice@Example.com');
  assert.equal(person.firstName, 'Alice');
  assert.equal(person.preferredLanguage, 'fr');
  assert.equal('unexpected' in person, false);
});

test('sanitizePersonForCreation lets the server choose the id of an organizer creation', () => {
  const person = sanitizePersonForCreation(maliciousBody, { mode: 'ORGANIZER', conferenceId: 'conf-a' });
  assert.equal(person.id, undefined);
  assert.equal(person.hasAccount, false);
  assert.equal(person.isPlatformAdmin, false);
});

test('sanitizePersonForCreation scopes an organizer-created speaker to the organizer conference', () => {
  const person = sanitizePersonForCreation(maliciousBody, { mode: 'ORGANIZER', conferenceId: 'conf-a' });
  assert.deepEqual(person.speaker?.submittedConferenceIds, ['conf-a']);
  assert.equal(person.speaker?.company, 'Acme');
  assert.deepEqual(person.speaker?.socialLinks, [{ network: 'x', url: 'https://x.test/alice' }]);
});

test('sanitizePersonForCreation keeps a person without speaker profile without speaker block', () => {
  const person = sanitizePersonForCreation(
    { email: 'bob@example.com', firstName: 'Bob', lastName: 'Doe' },
    { mode: 'ORGANIZER', conferenceId: 'conf-a' }
  );
  assert.equal(person.speaker, undefined);
  assert.equal(person.preferredLanguage, 'en');
});
