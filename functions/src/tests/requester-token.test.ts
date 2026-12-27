import test from 'node:test';
import assert from 'node:assert/strict';
import { HttpError, requesterEmailFromDecodedToken } from '../conference/common';

test('requesterEmailFromDecodedToken returns the normalized email of a verified token', () => {
  const email = requesterEmailFromDecodedToken(
    { uid: 'u1', email: ' Orga@Example.com ', email_verified: true },
    'conf-a',
    'testOperation'
  );
  assert.equal(email, 'orga@example.com');
});

test('requesterEmailFromDecodedToken rejects an unverified email with 403', () => {
  assert.throws(
    () => requesterEmailFromDecodedToken({ uid: 'u1', email: 'orga@example.com', email_verified: false }, 'conf-a', 'testOperation'),
    (error: unknown) => error instanceof HttpError && error.status === 403
  );
});

test('requesterEmailFromDecodedToken rejects a token without email verification claim with 403', () => {
  assert.throws(
    () => requesterEmailFromDecodedToken({ uid: 'u1', email: 'orga@example.com' }, 'conf-a', 'testOperation'),
    (error: unknown) => error instanceof HttpError && error.status === 403
  );
});

test('requesterEmailFromDecodedToken rejects a token without email with 401', () => {
  assert.throws(
    () => requesterEmailFromDecodedToken({ uid: 'u1', email_verified: true }, 'conf-a', 'testOperation'),
    (error: unknown) => error instanceof HttpError && error.status === 401
  );
});
