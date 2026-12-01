import { Injectable } from '@angular/core';
import { collection, getDocs, query, where } from 'firebase/firestore';
import { firstValueFrom, from, map, Observable } from 'rxjs';
import { ParticipantBilletWebTicket } from '@shared/model/billetweb-config';
import { FirestoreGenericService } from './firestore-generic.service';

/**
 * Service for persisted `ParticipantBilletWebTicket` documents.
 */
@Injectable({ providedIn: 'root' })
export class ParticipantBilletwebTicketService extends FirestoreGenericService<ParticipantBilletWebTicket> {
  protected override getCollectionName(): string {
    return 'participantBilletWebTicket';
  }

  /**
   * Loads several participant tickets by id while preserving the provided order.
   *
   * @param ids Ordered participant ticket ids.
   * @returns Existing participant tickets in the same order.
   */
  async byIds(ids: string[]): Promise<ParticipantBilletWebTicket[]> {
    const orderedIds = (ids ?? []).map((id) => String(id ?? '').trim()).filter((id) => !!id);
    const items = await Promise.all(
      orderedIds.map(async (id) => await firstValueFrom(this.byId(id)))
    );
    return items.filter((item): item is ParticipantBilletWebTicket => !!item);
  }

  /**
   * Loads all locally persisted participant tickets for one conference.
   *
   * @param conferenceId Conference identifier.
   * @returns Observable of local participant tickets.
   */
  byConferenceId(conferenceId: string): Observable<ParticipantBilletWebTicket[]> {
    return from(
      getDocs(
        query(
          collection(this.firestore, this.getCollectionName()),
          where('conferenceId', '==', conferenceId),
        ),
      ),
    ).pipe(
      map((snapshot) =>
        snapshot.docs.map((document) => ({
          ...(document.data() as ParticipantBilletWebTicket),
          id: document.id,
        })),
      ),
    );
  }
}
