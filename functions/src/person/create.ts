import { onRequest } from 'firebase-functions/https';
import * as logger from 'firebase-functions/logger';
import { admin } from '../common/firebase-admin';
import {
  HttpError,
  ensurePostMethod,
  ensureRequesterIsOrganizer,
  extractBearerToken,
  loadConference,
  parseConferenceId,
} from '../conference/common';
import { PersonCreationContext, resolvePersonCreationMode, sanitizePersonForCreation } from './creation-policy';
import { upsertPersonWithEmailIndex } from './upsert';

const OPERATION = 'createPerson';

/**
 * Creates a person while guaranteeing email uniqueness.
 *
 * Requires a Firebase ID token. Two cases are accepted:
 * - sign-up: the person email equals the caller token email; the person id is the caller uid and
 *   `hasAccount` is `true`. The email may not be verified yet (called right after account creation).
 * - organizer creation: the body carries a `conferenceId` organized by the caller (verified email);
 *   the person is created without account, with a server-generated id.
 *
 * Privileged fields (`isPlatformAdmin`, `hasAccount`, `id`) are never taken from the body and an
 * existing person is never overwritten.
 * @param req HTTP request whose body is the person to create (plus `conferenceId` for organizers).
 * @param res HTTP response: `201 { person }`, or `409` with code `EMAIL_EXISTS` / `PERSON_EXISTS`.
 */
export const createPerson = onRequest({ cors: true, timeoutSeconds: 60 }, async (req, res) => {
  try {
    ensurePostMethod(req.method, OPERATION);
    const body = req.body ?? {};
    const email = typeof body.email === 'string' ? body.email.trim() : '';
    if (!email) {
      res.status(400).send({ error: 'Missing person or email in request body', code: 'MISSING_EMAIL' });
      return;
    }

    const token = await verifyRequesterToken(req.headers.authorization);
    const db = admin.firestore();
    const context = await resolveCreationContext(db, body, email, token);
    const person = sanitizePersonForCreation(body, context);
    const result = await upsertPersonWithEmailIndex(db, person, { createOnly: true });

    res.status(201).send({ person: result });
  } catch (err: unknown) {
    if (err instanceof HttpError) {
      logger.warn(err.logMessage, err.meta);
      res.status(err.status).send({ error: err.message });
      return;
    }
    const message = err instanceof Error ? err.message : '';
    if (message === 'EMAIL_EXISTS' || message === 'PERSON_EXISTS') {
      res.status(409).send({ error: 'Person already exists', code: message });
      return;
    }
    if (message === 'MISSING_EMAIL') {
      res.status(400).send({ error: 'Missing person or email in request body', code: 'MISSING_EMAIL' });
      return;
    }
    logger.error('createPerson error', { message });
    res.status(500).send({ error: 'Internal Server Error', code: 'INTERNAL_ERROR' });
  }
});

/**
 * Verifies the bearer ID token of the request.
 * @param authorizationHeader `Authorization` header value.
 * @returns Decoded token.
 */
async function verifyRequesterToken(authorizationHeader: unknown): Promise<admin.auth.DecodedIdToken> {
  const idToken = extractBearerToken(String(authorizationHeader ?? ''));
  if (!idToken) {
    throw new HttpError(401, 'Unauthorized: missing bearer token', `${OPERATION} rejected: missing bearer token`);
  }
  try {
    return await admin.auth().verifyIdToken(idToken);
  } catch {
    throw new HttpError(401, 'Unauthorized: invalid token', `${OPERATION} rejected: invalid token`);
  }
}

/**
 * Decides whether the request is a sign-up or an organizer creation and authorizes it.
 * @param db Firestore handle.
 * @param body Request body.
 * @param email Email of the person to create.
 * @param token Decoded caller token.
 * @returns Creation context used to sanitize the payload.
 */
async function resolveCreationContext(
  db: admin.firestore.Firestore,
  body: unknown,
  email: string,
  token: admin.auth.DecodedIdToken
): Promise<PersonCreationContext> {
  const requesterEmail = String(token.email ?? '').trim().toLowerCase();
  if (!requesterEmail) {
    throw new HttpError(401, 'Unauthorized: email missing in token', `${OPERATION} rejected: token has no email`);
  }
  if (resolvePersonCreationMode(email, requesterEmail) === 'SELF_SIGNUP') {
    return { mode: 'SELF_SIGNUP', requesterUid: token.uid };
  }

  if (token.email_verified !== true) {
    throw new HttpError(403, 'Forbidden: email not verified', `${OPERATION} rejected: unverified organizer email`);
  }
  const conferenceId = parseConferenceId(body, OPERATION);
  const { conferenceData } = await loadConference(db, conferenceId, OPERATION);
  ensureRequesterIsOrganizer(conferenceData, conferenceId, requesterEmail, OPERATION);
  return { mode: 'ORGANIZER', conferenceId };
}
