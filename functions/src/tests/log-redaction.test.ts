import test from 'node:test';
import assert from 'node:assert/strict';
import { redactUrlSecrets } from '../common/log-redaction';

test('redactUrlSecrets masks credential query parameters and keeps the others', () => {
  const redacted = redactUrlSecrets('https://www.billetweb.fr/api/event/1/attendees?user=42&key=s3cr3t&version=1&ticket=7');
  assert.equal(redacted, 'https://www.billetweb.fr/api/event/1/attendees?user=42&key=***&version=1&ticket=7');
});

test('redactUrlSecrets masks a Voxxrin token', () => {
  const redacted = redactUrlSecrets('https://api.voxxr.in/api/events/e1/talksEditors?token=t0k3n&baseUrl=https%3A%2F%2Fapp');
  assert.equal(redacted.includes('t0k3n'), false);
  assert.equal(redacted.includes('token=***'), true);
});

test('redactUrlSecrets hides an unparsable value entirely', () => {
  assert.equal(redactUrlSecrets('not a url ?key=s3cr3t'), '[unparsable url]');
});
