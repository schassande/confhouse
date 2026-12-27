import { onRequest } from 'firebase-functions/https';
import * as logger from 'firebase-functions/logger';
import { admin } from '../common/firebase-admin';
import {
  authorizeConferenceOrganizerRequest,
  HttpError,
  isRequesterOrganizer,
} from '../conference/common';
import { FIRESTORE_COLLECTIONS } from '../common/firestore-collections';
import { ACCOUNT_ACTIONS, AccountAction, AccountActionTarget, assertAccountActionAllowed } from './account-admin-policy';

interface AccountAdminRequest {
  conferenceId?: string;
  personId?: string;
  action?: AccountAction;
}

interface AccountAdminReport {
  accountExists: boolean;
  uid?: string;
  email?: string;
  emailVerified?: boolean;
  disabled?: boolean;
  creationTime?: string;
  lastSignInTime?: string;
  providers?: string[];
}

/**
 * Reads or updates the Firebase Auth account linked to a conference person.
 * The person must be a speaker of the organizer conference; verifying or deleting the account of a platform admin
 * or an organizer is refused. The Person document is intentionally preserved when the Auth account is deleted.
 * `resendVerification` requires the `FIREBASE_WEB_API_KEY` environment variable.
 */
export const managePersonAccount = onRequest(
  { cors: true, timeoutSeconds: 60 },
  async (req, res) => {
    const operationName = 'managePersonAccount';
    try {
      const context = await authorizeConferenceOrganizerRequest(req, operationName);
      const body = (req.body ?? {}) as AccountAdminRequest;
      const personId = String(body.personId ?? '').trim();
      const action = body.action ?? 'get';
      if (!personId) {
        throw new HttpError(400, 'Missing personId', `${operationName} rejected: missing personId`);
      }
      if (!ACCOUNT_ACTIONS.includes(action)) {
        throw new HttpError(400, 'Invalid account action', `${operationName} rejected: invalid action`);
      }

      const personSnapshot = await context.db
        .collection(FIRESTORE_COLLECTIONS.PERSON)
        .doc(personId)
        .get();
      if (!personSnapshot.exists) {
        throw new HttpError(404, 'Person not found', `${operationName} rejected: person not found`, {
          personId,
        });
      }

      const person = personSnapshot.data() as { email?: string; isPlatformAdmin?: boolean };
      if (!person.email) {
        throw new HttpError(500, 'Person has not any email!!', `${operationName} rejected: person without email`, {
          personId,
        });
      }
      const email = person.email.trim().toLowerCase();
      assertAccountActionAllowed(action, await loadAccountActionTarget(context.db, context.conferenceId, personId, {
        email,
        isPlatformAdmin: person.isPlatformAdmin === true,
      }));
      let user: admin.auth.UserRecord | undefined;
      try {
        user = await admin.auth().getUserByEmail(email);
      } catch (emailError: unknown) {
        if ((emailError as { code?: string })?.code !== 'auth/user-not-found') {
          throw emailError;
        }
      }


      if (action === 'resendVerification') {
        if (!user?.email) {
          throw new HttpError(404, 'Firebase account not found', `${operationName} rejected: account not found`, {
            personId,
          });
        }
        const apiKey = String(process.env.FIREBASE_WEB_API_KEY ?? '').trim();
        if (!apiKey) {
          throw new HttpError(500, 'Firebase Web API key is not configured', `${operationName} missing Web API key`);
        }
        const customToken = await admin.auth().createCustomToken(user.uid);
        const signInResponse = await fetch(
          `https://identitytoolkit.googleapis.com/v1/accounts:signInWithCustomToken?key=${apiKey}`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ token: customToken, returnSecureToken: true }),
          },
        );
        if (!signInResponse.ok) {
          throw new Error(`Firebase custom token exchange failed with status ${signInResponse.status}`);
        }
        const signInPayload = (await signInResponse.json()) as { idToken?: string };
        if (!signInPayload.idToken) {
          throw new Error('Firebase custom token exchange returned no ID token');
        }
        const verificationResponse = await fetch(
          `https://identitytoolkit.googleapis.com/v1/accounts:sendOobCode?key=${apiKey}`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ requestType: 'VERIFY_EMAIL', idToken: signInPayload.idToken }),
          },
        );
        if (!verificationResponse.ok) {
          throw new Error(`Firebase verification email request failed with status ${verificationResponse.status}`);
        }
      } else if (action === 'verifyEmail') {
        if (!user) {
          throw new HttpError(404, 'Firebase account not found', `${operationName} rejected: account not found`, {
            personId,
          });
        }
        user = await admin.auth().updateUser(user.uid, { emailVerified: true });
      } else if (action === 'delete') {
        if (user) {
          await admin.auth().deleteUser(user.uid);
        }
        await context.db.collection(FIRESTORE_COLLECTIONS.PERSON).doc(personId).update({
          hasAccount: false,
          lastUpdated: Date.now().toString(),
        });
        res.status(200).send({
          report: {
            accountExists: false,
          } satisfies AccountAdminReport,
        });
        return;
      }

      const report: AccountAdminReport = user
        ? {
            accountExists: true,
            uid: user.uid,
            email: user.email,
            emailVerified: user.emailVerified,
            disabled: user.disabled,
            creationTime: user.metadata.creationTime,
            lastSignInTime: user.metadata.lastSignInTime,
            providers: user.providerData.map((provider) => provider.providerId),
          }
        : { accountExists: false };
      res.status(200).send({ report });
    } catch (error: unknown) {
      if (error instanceof HttpError) {
        logger.warn(`${operationName} rejected`, { message: error.message, ...error.meta });
        res.status(error.status).send({ error: error.message });
        return;
      }
      logger.error(`${operationName} failed`, error);
      res.status(500).send({ error: 'Internal Server Error' });
    }
  },
);

/**
 * Loads the facts needed to authorize an account action on a person.
 * Organizer status is evaluated against every conference, including domain-based organizers.
 * @param db Firestore handle.
 * @param conferenceId Conference organized by the caller.
 * @param personId Target person id.
 * @param person Target email and platform admin flag.
 * @returns Account action target facts.
 */
async function loadAccountActionTarget(
  db: admin.firestore.Firestore,
  conferenceId: string,
  personId: string,
  person: { email: string; isPlatformAdmin: boolean }
): Promise<AccountActionTarget> {
  const [conferenceSpeakers, conferences] = await Promise.all([
    db.collection(FIRESTORE_COLLECTIONS.CONFERENCE_SPEAKER)
      .where('conferenceId', '==', conferenceId)
      .where('personId', '==', personId)
      .limit(1)
      .get(),
    db.collection(FIRESTORE_COLLECTIONS.CONFERENCE).get(),
  ]);
  return {
    linkedToConference: !conferenceSpeakers.empty,
    isPlatformAdmin: person.isPlatformAdmin,
    isOrganizer: conferences.docs.some((conference) => isRequesterOrganizer(conference.data(), person.email)),
  };
}
