import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { after, afterEach, before } from 'node:test';
import { initializeTestEnvironment } from '@firebase/rules-unit-testing';

const RULES_PATH = fileURLToPath(new URL('../../firestore.rules', import.meta.url));

/** Conference organized by `orga@a.test`, used as the default scope in rules tests. */
export const CONFERENCE_A = 'conf-a';
/** Conference organized by `orga@b.test`, used to check cross-conference isolation. */
export const CONFERENCE_B = 'conf-b';

/**
 * Registers the lifecycle hooks of a rules test file and returns an accessor to the test environment.
 * The environment is cleared after each test so every test seeds its own data.
 * @returns Function returning the initialized `RulesTestEnvironment`.
 */
export function useRulesTestEnvironment() {
  let testEnv;
  before(async () => {
    testEnv = await initializeTestEnvironment({
      projectId: 'demo-confhouse-rules',
      firestore: { rules: readFileSync(RULES_PATH, 'utf8') },
    });
  });
  afterEach(async () => {
    await testEnv.clearFirestore();
  });
  after(async () => {
    await testEnv.cleanup();
  });
  return () => testEnv;
}

/**
 * Returns a Firestore client authenticated as the given user.
 * @param testEnv Rules test environment.
 * @param uid Firebase Auth uid.
 * @param email Token email.
 * @param emailVerified Token `email_verified` claim, verified by default.
 * @returns Firestore instance bound to that identity.
 */
export function asUser(testEnv, uid, email, emailVerified = true) {
  return testEnv.authenticatedContext(uid, { email, email_verified: emailVerified }).firestore();
}

/**
 * Seeds documents with security rules disabled.
 * @param testEnv Rules test environment.
 * @param documents Map of document path to document data.
 */
export async function seed(testEnv, documents) {
  await testEnv.withSecurityRulesDisabled(async (context) => {
    const db = context.firestore();
    for (const [path, data] of Object.entries(documents)) {
      await db.doc(path).set(data);
    }
  });
}

/**
 * Seeds the two reference conferences, each with its own organizer.
 * @param testEnv Rules test environment.
 */
export async function seedConferences(testEnv) {
  await seed(testEnv, {
    [`conference/${CONFERENCE_A}`]: { name: 'A', organizerEmails: ['orga@a.test'] },
    [`conference/${CONFERENCE_B}`]: { name: 'B', organizerEmails: ['orga@b.test'] },
  });
}

/**
 * Builds a person document as stored by the application.
 * @param id Person id (Auth uid for persons with an account).
 * @param email Person email.
 * @param overrides Fields overriding the defaults.
 * @returns Person document data.
 */
export function personDoc(id, email, overrides = {}) {
  return {
    id,
    email,
    firstName: 'First',
    lastName: 'Last',
    hasAccount: true,
    isPlatformAdmin: false,
    isSpeaker: false,
    preferredLanguage: 'en',
    search: 'last first',
    lastUpdated: '1',
    ...overrides,
  };
}
