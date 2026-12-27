import { admin } from '../common/firebase-admin';
import { FIRESTORE_COLLECTIONS } from '../common/firestore-collections';
import { computePersonSearchField } from './search';

/**
 * Creates or updates a person while maintaining the `person_emails` uniqueness index in a transaction.
 * Throws:
 * - `MISSING_EMAIL` when email is empty
 * - `EMAIL_EXISTS` when email already belongs to another person
 * - `PERSON_EXISTS` when `options.createOnly` is set and the person document already exists
 * @param db Firestore handle.
 * @param personInput Person to persist; a missing id lets Firestore generate one.
 * @param options `createOnly` refuses to overwrite an existing person document.
 * @returns Persisted person.
 */
export async function upsertPersonWithEmailIndex(
  db: admin.firestore.Firestore,
  personInput: any,
  options: { createOnly?: boolean } = {}
): Promise<any> {
  return await db.runTransaction(async (tx) => {
    const person = { ...(personInput ?? {}) };
    const email = String(person.email ?? '').trim();
    const emailKey = email.toLowerCase();
    if (!emailKey) {
      throw new Error('MISSING_EMAIL');
    }

    const personsCol = db.collection(FIRESTORE_COLLECTIONS.PERSON);
    const personRef = person.id ? personsCol.doc(person.id) : personsCol.doc();
    const personSnap = await tx.get(personRef);
    if (options.createOnly && personSnap.exists) {
      throw new Error('PERSON_EXISTS');
    }
    const currentStored = personSnap.exists ? personSnap.data() : null;

    const emailRef = db.collection(FIRESTORE_COLLECTIONS.PERSON_EMAILS).doc(emailKey);
    const emailSnap = await tx.get(emailRef);
    const emailOwnerPersonId = String(emailSnap.data()?.personId ?? '');
    if (emailSnap.exists && emailOwnerPersonId !== personRef.id) {
      throw new Error('EMAIL_EXISTS');
    }

    const previousEmailKey = String(currentStored?.email ?? '').trim().toLowerCase();
    if (previousEmailKey && previousEmailKey !== emailKey) {
      const previousEmailRef = db.collection(FIRESTORE_COLLECTIONS.PERSON_EMAILS).doc(previousEmailKey);
      const previousEmailSnap = await tx.get(previousEmailRef);
      const previousOwner = String(previousEmailSnap.data()?.personId ?? '');
      if (previousEmailSnap.exists && previousOwner === personRef.id) {
        tx.delete(previousEmailRef);
      }
    }

    person.id = personRef.id;
    person.email = email;
    person.lastUpdated = Date.now().toString();
    if (person.isPlatformAdmin === undefined) {
      person.isPlatformAdmin = false;
    }
    person.isSpeaker = !!(person.speaker && typeof person.speaker === 'object');
    if (person.speaker && typeof person.speaker === 'object') {
      const submittedConferenceIds = Array.isArray(person.speaker.submittedConferenceIds)
        ? person.speaker.submittedConferenceIds
        : [];
      person.speaker.submittedConferenceIds = Array.from(
        new Set(
          submittedConferenceIds
            .map((value: any) => String(value ?? '').trim())
            .filter((value: string) => value.length > 0)
        )
      );
    }
    person.search = computePersonSearchField(person);

    tx.set(personRef, person);
    tx.set(emailRef, {
      personId: personRef.id,
      email,
      createdAt: admin.firestore.FieldValue.serverTimestamp(),
    }, { merge: true });

    return person;
  });
}

