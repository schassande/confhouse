import * as logger from 'firebase-functions/logger';
import { onRequest } from 'firebase-functions/https';
import {
  authorizeConferenceOrganizerRequest,
  ensurePostMethod,
  HttpError,
} from '../../conference/common';
import {
  fetchBilletwebAttendees,
  loadBilletwebConfig,
  loadBilletwebCredentials,
} from '../billetweb/client';
import { FIRESTORE_COLLECTIONS } from '../../common/firestore-collections';
import type { BilletwebAttendee } from '../common/types';
import type { ParticipantBilletWebTicket } from '../../../../shared/src/model/billetweb-config';
import type { ConferenceSpeaker } from '../../../../shared/src/model/speaker.model';
import type { Person } from '../../../../shared/src/model/person.model';

/** Response returned by the speaker-ticket synchronization endpoint. */
export interface SpeakerTicketSynchronizationReport {
  /** Attendees returned by the first BilletWeb response page. */
  attendees: BilletwebAttendee[];
}

/** Payload used to persist one attendee match in ConfHouse. */
interface PersistSpeakerTicketRequest {
  conferenceId: string;
  speakerId: string;
  attendee: BilletwebAttendee;
}

/**
 * Retrieves existing BilletWeb tickets for the organizer's configured event and ticket type.
 * The frontend owns matching and local speaker updates; this function never creates tickets.
 */
export const synchronizeSpeakerTickets = onRequest(
  { cors: true, timeoutSeconds: 120 },
  async (req, res) => {
    try {
      ensurePostMethod(req.method, 'SYNC_SPEAKER_TICKETS');
      const context = await authorizeConferenceOrganizerRequest(req, 'SYNC_SPEAKER_TICKETS');
      const ticketTypeId = String(req.body?.ticketTypeId ?? '').trim();
      if (!ticketTypeId) {
        throw new HttpError(
          400,
          'BilletWeb ticket type is required',
          'SYNC_SPEAKER_TICKETS rejected: missing ticket type',
        );
      }

      const config = await loadBilletwebConfig(
        context.db,
        context.conferenceId,
        'SYNC_SPEAKER_TICKETS',
      );
      const credentials = await loadBilletwebCredentials(
        context.db,
        context.conferenceId,
        config,
        'SYNC_SPEAKER_TICKETS',
      );
      const attendees = await fetchBilletwebAttendees(
        credentials,
        credentials.eventId,
        ticketTypeId,
      );
      const report: SpeakerTicketSynchronizationReport = { attendees };
      res.status(200).send({ report });
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : 'Speaker ticket synchronization failed';
      logger.error('SYNC_SPEAKER_TICKETS', { message });
      if (error instanceof HttpError) {
        res.status(error.status).send({ error: message });
        return;
      }
      res.status(500).send({ error: 'Internal Server Error' });
    }
  },
);

/**
 * Creates or reuses one local participant ticket from an existing BilletWeb attendee.
 * No BilletWeb ticket is created by this action.
 */
export const syncSpeakerTicket = onRequest(
  { cors: true, timeoutSeconds: 120 },
  async (req, res) => {
    try {
      ensurePostMethod(req.method, 'SYNC_SPEAKER_TICKET');
      const context = await authorizeConferenceOrganizerRequest(req, 'SYNC_SPEAKER_TICKET');
      const payload = parsePersistSpeakerTicketRequest(req.body);
      if (payload.conferenceId !== context.conferenceId) {
        throw new HttpError(400, 'Conference mismatch', 'SYNC_SPEAKER_TICKET rejected: conference mismatch');
      }

      const speakerSnapshot = await context.db
        .collection(FIRESTORE_COLLECTIONS.CONFERENCE_SPEAKER)
        .doc(payload.speakerId)
        .get();
      if (!speakerSnapshot.exists) {
        throw new HttpError(404, 'Speaker not found', 'SYNC_SPEAKER_TICKET rejected: speaker not found');
      }
      const speaker = { ...(speakerSnapshot.data() as ConferenceSpeaker), id: speakerSnapshot.id };
      if (speaker.conferenceId !== context.conferenceId) {
        throw new HttpError(400, 'Speaker does not belong to conference', 'SYNC_SPEAKER_TICKET rejected: conference mismatch');
      }
      if (String(speaker.ticketId ?? '').trim()) {
        throw new HttpError(409, 'Speaker already has a ticket', 'SYNC_SPEAKER_TICKET rejected: ticket already linked');
      }

      const personSnapshot = await context.db.collection(FIRESTORE_COLLECTIONS.PERSON).doc(speaker.personId).get();
      if (!personSnapshot.exists) {
        throw new HttpError(404, 'Speaker person not found', 'SYNC_SPEAKER_TICKET rejected: person not found');
      }
      const person = personSnapshot.data() as Person;
      const personEmail = normalizeEmail(person.email);
      if (!personEmail || personEmail !== normalizeEmail(payload.attendee.email)) {
        throw new HttpError(400, 'BilletWeb attendee email does not match the speaker', 'SYNC_SPEAKER_TICKET rejected: email mismatch');
      }

      const config = await loadBilletwebConfig(
        context.db,
        context.conferenceId,
        'SYNC_SPEAKER_TICKET',
      );
      const configuredTicketTypeId = String(config.ticketTypes?.speaker?.ticketTypeId ?? '').trim();
      if (!configuredTicketTypeId || configuredTicketTypeId !== payload.attendee.ticket_id) {
        throw new HttpError(400, 'BilletWeb attendee ticket type does not match the speaker ticket type', 'SYNC_SPEAKER_TICKET rejected: ticket type mismatch');
      }

      const existingTicket = await findExistingParticipantTicket(
        context.db,
        context.conferenceId,
        payload.attendee,
      );
      if (existingTicket && existingTicket.personId && existingTicket.personId !== speaker.personId) {
        throw new HttpError(409, 'BilletWeb ticket is linked to another person', 'SYNC_SPEAKER_TICKET rejected: ticket ownership mismatch');
      }

      const ticketReference = existingTicket
        ? context.db.collection(FIRESTORE_COLLECTIONS.PARTICIPANT_BILLETWEB_TICKET).doc(existingTicket.id)
        : context.db.collection(FIRESTORE_COLLECTIONS.PARTICIPANT_BILLETWEB_TICKET).doc();
      const persistedTicket: ParticipantBilletWebTicket = {
        ...(existingTicket ?? createEmptyParticipantTicket()),
        id: ticketReference.id,
        lastUpdated: Date.now().toString(),
        conferenceId: context.conferenceId,
        personId: speaker.personId,
        ticketName: payload.attendee.ticket,
        ticketInternalId: payload.attendee.id,
        ticketExtenalId: payload.attendee.ext_id,
        ticketStatus: payload.attendee.disabled === '1' || payload.attendee.disabled === '2' ? 'DISABLED' : 'CREATED',
        orderId: payload.attendee.order_id,
        orderEmail: payload.attendee.order_email || personEmail,
        orderDate: payload.attendee.order_date,
        downloadURL: payload.attendee.product_download,
        manageURL: payload.attendee.product_management,
      };
      const nextSpeaker: ConferenceSpeaker = {
        ...speaker,
        ticketId: persistedTicket.id,
        lastUpdated: Date.now().toString(),
      };
      const batch = context.db.batch();
      batch.set(ticketReference, persistedTicket);
      batch.set(
        context.db.collection(FIRESTORE_COLLECTIONS.CONFERENCE_SPEAKER).doc(speaker.id),
        nextSpeaker,
      );
      await batch.commit();
      res.status(200).send({ report: { conferenceSpeaker: nextSpeaker, ticket: persistedTicket } });
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : 'Speaker ticket synchronization failed';
      logger.error('SYNC_SPEAKER_TICKET', { message });
      if (error instanceof HttpError) {
        res.status(error.status).send({ error: message });
        return;
      }
      res.status(500).send({ error: 'Internal Server Error' });
    }
  },
);

/** Parses and normalizes the attendee persistence request. */
function parsePersistSpeakerTicketRequest(value: unknown): PersistSpeakerTicketRequest {
  const body = value as { conferenceId?: unknown; speakerId?: unknown; attendee?: unknown } | undefined;
  const attendee = normalizeAttendee(body?.attendee);
  const conferenceId = String(body?.conferenceId ?? '').trim();
  const speakerId = String(body?.speakerId ?? '').trim();
  if (!conferenceId || !speakerId || !attendee.id || !attendee.ticket_id || !attendee.email) {
    throw new HttpError(400, 'Incomplete speaker ticket synchronization request', 'SYNC_SPEAKER_TICKET rejected: incomplete request');
  }
  return { conferenceId, speakerId, attendee };
}

/** Normalizes one attendee received from the frontend. */
function normalizeAttendee(value: unknown): BilletwebAttendee {
  const attendee = value as Record<string, unknown> | undefined;
  return {
    id: String(attendee?.id ?? '').trim(),
    ext_id: String(attendee?.ext_id ?? '').trim(),
    email: String(attendee?.email ?? '').trim(),
    firstname: String(attendee?.firstname ?? '').trim(),
    name: String(attendee?.name ?? '').trim(),
    ticket: String(attendee?.ticket ?? '').trim(),
    ticket_id: String(attendee?.ticket_id ?? '').trim(),
    disabled: String(attendee?.disabled ?? '').trim(),
    product_management: String(attendee?.product_management ?? '').trim(),
    product_download: String(attendee?.product_download ?? '').trim(),
    order_id: String(attendee?.order_id ?? '').trim(),
    order_ext_id: String(attendee?.order_ext_id ?? '').trim(),
    order_email: String(attendee?.order_email ?? '').trim(),
    order_date: String(attendee?.order_date ?? '').trim(),
  };
}

/** Normalizes an email for server-side identity validation. */
function normalizeEmail(value: unknown): string {
  return String(value ?? '').trim().toLowerCase();
}

/** Finds a local ticket by either BilletWeb identifier. */
async function findExistingParticipantTicket(
  db: FirebaseFirestore.Firestore,
  conferenceId: string,
  attendee: BilletwebAttendee,
): Promise<ParticipantBilletWebTicket | undefined> {
  const internalSnapshot = await db
    .collection(FIRESTORE_COLLECTIONS.PARTICIPANT_BILLETWEB_TICKET)
    .where('conferenceId', '==', conferenceId)
    .where('ticketInternalId', '==', attendee.id)
    .limit(1)
    .get();
  if (!internalSnapshot.empty) {
    return { ...(internalSnapshot.docs[0].data() as ParticipantBilletWebTicket), id: internalSnapshot.docs[0].id };
  }
  if (!attendee.ext_id) {
    return undefined;
  }
  const externalSnapshot = await db
    .collection(FIRESTORE_COLLECTIONS.PARTICIPANT_BILLETWEB_TICKET)
    .where('conferenceId', '==', conferenceId)
    .where('ticketExtenalId', '==', attendee.ext_id)
    .limit(1)
    .get();
  if (externalSnapshot.empty) {
    return undefined;
  }
  return { ...(externalSnapshot.docs[0].data() as ParticipantBilletWebTicket), id: externalSnapshot.docs[0].id };
}

/** Creates the empty fields required before applying attendee data. */
function createEmptyParticipantTicket(): ParticipantBilletWebTicket {
  return {
    id: '',
    lastUpdated: '',
    conferenceId: '',
    personId: '',
    ticketName: '',
    ticketInternalId: '',
    ticketExtenalId: '',
    ticketStatus: 'NON_EXISTING',
    orderId: '',
    orderEmail: '',
    orderDate: '',
    downloadURL: '',
    manageURL: '',
  };
}
