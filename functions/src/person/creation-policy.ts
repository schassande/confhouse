/**
 * How a `createPerson` request is authorized:
 * - `SELF_SIGNUP`: the caller creates the person matching their own token email (account sign-up)
 * - `ORGANIZER`: a conference organizer creates a person without account (speaker, activity participant)
 */
export type PersonCreationMode = 'SELF_SIGNUP' | 'ORGANIZER';

/** Authorization context used to sanitize a person creation payload. */
export type PersonCreationContext =
  | { mode: 'SELF_SIGNUP'; requesterUid: string }
  | { mode: 'ORGANIZER'; conferenceId: string };

/** Speaker block accepted from a `createPerson` payload. */
export interface CreatedPersonSpeaker {
  company: string;
  bio: string;
  reference: string;
  photoUrl: string;
  socialLinks: { network: string; url: string }[];
  conferenceHallId?: string;
  submittedConferenceIds: string[];
}

/** Person fields accepted from a `createPerson` payload once sanitized. */
export interface CreatedPerson {
  /** Fixed id (caller uid) for a sign-up; `undefined` lets the server generate it. */
  id?: string;
  email: string;
  firstName: string;
  lastName: string;
  preferredLanguage: string;
  hasAccount: boolean;
  isPlatformAdmin: false;
  speaker?: CreatedPersonSpeaker;
}

/**
 * Resolves the creation mode from the requested email and the authenticated caller email.
 * @param bodyEmail Email of the person to create.
 * @param requesterEmail Email of the authenticated caller.
 * @returns `SELF_SIGNUP` when both emails match (case-insensitive), `ORGANIZER` otherwise.
 */
export function resolvePersonCreationMode(bodyEmail: string, requesterEmail: string): PersonCreationMode {
  return normalizeEmail(bodyEmail) === normalizeEmail(requesterEmail) ? 'SELF_SIGNUP' : 'ORGANIZER';
}

/**
 * Keeps only the client-controllable fields of a `createPerson` payload.
 * Privileged fields are always set server-side: `isPlatformAdmin` is `false`, `hasAccount` depends on the mode,
 * the id is the caller uid for a sign-up and server-generated otherwise, and an organizer-created speaker is
 * only attached to the organizer conference.
 * @param body Raw request body.
 * @param context Authorization context of the request.
 * @returns Sanitized person to persist.
 */
export function sanitizePersonForCreation(body: unknown, context: PersonCreationContext): CreatedPerson {
  const input = asRecord(body);
  const person: CreatedPerson = {
    id: context.mode === 'SELF_SIGNUP' ? context.requesterUid : undefined,
    email: text(input.email),
    firstName: text(input.firstName),
    lastName: text(input.lastName),
    preferredLanguage: text(input.preferredLanguage) || 'en',
    hasAccount: context.mode === 'SELF_SIGNUP',
    isPlatformAdmin: false,
  };
  if (input.speaker && typeof input.speaker === 'object') {
    person.speaker = sanitizeSpeaker(asRecord(input.speaker), context);
  }
  return person;
}

function sanitizeSpeaker(speaker: Record<string, unknown>, context: PersonCreationContext): CreatedPersonSpeaker {
  const submittedConferenceIds = context.mode === 'ORGANIZER'
    ? [context.conferenceId]
    : (Array.isArray(speaker.submittedConferenceIds) ? speaker.submittedConferenceIds.map(text) : []);
  const sanitized: CreatedPersonSpeaker = {
    company: text(speaker.company),
    bio: text(speaker.bio),
    reference: text(speaker.reference),
    photoUrl: text(speaker.photoUrl),
    socialLinks: (Array.isArray(speaker.socialLinks) ? speaker.socialLinks : [])
      .map(asRecord)
      .map((link) => ({ network: text(link.network), url: text(link.url) })),
    submittedConferenceIds,
  };
  const conferenceHallId = text(speaker.conferenceHallId);
  if (conferenceHallId) {
    sanitized.conferenceHallId = conferenceHallId;
  }
  return sanitized;
}

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' ? value as Record<string, unknown> : {};
}

function text(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

function normalizeEmail(value: string): string {
  return String(value ?? '').trim().toLowerCase();
}
