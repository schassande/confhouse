import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Auth } from '@angular/fire/auth';
import { firstValueFrom } from 'rxjs';
import { functionBaseUrl } from './constantes';

export interface BilletwebEvent {
  id: string;
  ext_id: string;
  name: string;
  start: string;
  end: string;
}

export interface BilletwebTicketTypeOption {
  id: string;
  name: string;
  full_name: string;
}

/**
 * Represents a custom field returned by BilletWeb.
 */
export interface BilletwebFieldOption {
  id: string;
  name: string;
  type?: string;
  basic?: number;
  disabled?: number;
  answers?: string[];
}

/** Represents a normalized attendee returned by BilletWeb. */
export interface BilletwebAttendee {
  /** Internal BilletWeb ticket identifier. */
  id: string;
  /** External BilletWeb ticket identifier. */
  ext_id: string;
  /** Participant email. */
  email: string;
  /** Participant first name. */
  firstname: string;
  /** Participant last name. */
  name: string;
  /** BilletWeb ticket label. */
  ticket: string;
  /** BilletWeb ticket type identifier. */
  ticket_id: string;
  /** Ticket status flag returned by BilletWeb. */
  disabled: string;
  /** Ticket management URL. */
  product_management: string;
  /** Ticket download URL. */
  product_download: string;
  /** Internal BilletWeb order identifier. */
  order_id: string;
  /** External BilletWeb order identifier. */
  order_ext_id: string;
  /** Order email. */
  order_email: string;
  /** Order date. */
  order_date: string;
}

interface BilletwebFetchBasePayload {
  conferenceId: string;
  apiUrl: string;
  userId: string;
  keyVersion: string;
  key: string;
}

@Injectable({ providedIn: 'root' })
export class BilletwebApiService {
  private readonly http = inject(HttpClient);
  private readonly auth = inject(Auth);

  async listEvents(payload: BilletwebFetchBasePayload): Promise<BilletwebEvent[]> {
    const idToken = await this.getIdTokenOrThrow();
    const response = await firstValueFrom(
      this.http.post<{ events: BilletwebEvent[] }>(
        `${functionBaseUrl}fetchBilletweb`,
        { ...payload, operation: 'events' },
        {
          headers: {
            Authorization: `Bearer ${idToken}`,
          },
        }
      )
    );
    return response.events ?? [];
  }

  async listTickets(payload: BilletwebFetchBasePayload & { eventId: string }): Promise<BilletwebTicketTypeOption[]> {
    const idToken = await this.getIdTokenOrThrow();
    const response = await firstValueFrom(
      this.http.post<{ tickets: BilletwebTicketTypeOption[] }>(
        `${functionBaseUrl}fetchBilletweb`,
        { ...payload, operation: 'tickets' },
        {
          headers: {
            Authorization: `Bearer ${idToken}`,
          },
        }
      )
    );
    return response.tickets ?? [];
  }

  /**
   * Lists custom fields available in BilletWeb.
   *
   * @param payload BilletWeb connection credentials and conference context.
   * @returns Available BilletWeb custom fields.
   */
  async listFields(payload: BilletwebFetchBasePayload): Promise<BilletwebFieldOption[]> {
    const idToken = await this.getIdTokenOrThrow();
    const response = await firstValueFrom(
      this.http.post<{ fields: BilletwebFieldOption[] }>(
        `${functionBaseUrl}fetchBilletweb`,
        { ...payload, operation: 'fields' },
        {
          headers: {
            Authorization: `Bearer ${idToken}`,
          },
        }
      )
    );
    return response.fields ?? [];
  }

  /**
   * Retrieves the first attendee page for one configured event and ticket type.
   *
   * @param payload Conference context and the BilletWeb ticket type identifier.
   * @returns Normalized BilletWeb attendees.
   */
  async listSpeakerAttendees(
    payload: { conferenceId: string; ticketTypeId: string },
  ): Promise<BilletwebAttendee[]> {
    const idToken = await this.getIdTokenOrThrow();
    const response = await firstValueFrom(
      this.http.post<{ report: { attendees: BilletwebAttendee[] } }>(
        `${functionBaseUrl}synchronizeSpeakerTickets`,
        {
          conferenceId: payload.conferenceId,
          ticketTypeId: payload.ticketTypeId,
        },
        {
          headers: {
            Authorization: `Bearer ${idToken}`,
          },
        },
      ),
    );
    return response.report?.attendees ?? [];
  }

  private async getIdTokenOrThrow(): Promise<string> {
    const user = this.auth.currentUser;
    if (!user) {
      throw new Error('User not authenticated');
    }
    return await user.getIdToken();
  }
}
