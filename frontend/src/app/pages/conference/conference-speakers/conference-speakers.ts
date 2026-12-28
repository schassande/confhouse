import { CommonModule } from '@angular/common';
import { Component, computed, inject, OnInit, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { firstValueFrom, forkJoin, take } from 'rxjs';
import { ButtonModule } from 'primeng/button';
import { AvatarModule } from 'primeng/avatar';
import { CheckboxModule } from 'primeng/checkbox';
import { DataViewModule } from 'primeng/dataview';
import { InputTextModule } from 'primeng/inputtext';
import { MultiSelectModule } from 'primeng/multiselect';
import { SelectModule } from 'primeng/select';
import { SliderModule } from 'primeng/slider';
import { TabsModule } from 'primeng/tabs';
import { TextareaModule } from 'primeng/textarea';
import { DialogModule } from 'primeng/dialog';
import { RadioButtonModule } from 'primeng/radiobutton';
import { BilletwebConfig } from '@shared/model/billetweb-config';
import { Conference, Day, Slot } from '@shared/model/conference.model';
import { Person } from '@shared/model/person.model';
import { Session, SessionAllocation } from '@shared/model/session.model';
import { ConferenceSpeaker } from '@shared/model/speaker.model';
import { BilletwebConfigService } from '../../../services/billetweb-config.service';
import { BilletwebApiService, BilletwebAttendee } from '../../../services/billetweb-api.service';
import { ConferenceService } from '../../../services/conference.service';
import { ConferenceSpeakerService } from '../../../services/conference-speaker.service';
import { PersonService } from '../../../services/person.service';
import { SessionAllocationService } from '../../../services/session-allocation.service';
import { SessionService } from '../../../services/session.service';
import { settleWithConcurrency } from '../../../services/settle-with-concurrency';

interface SelectOption {
  label: string;
  value: string;
}

/** In-memory ticket-presence filter applied to the displayed speaker list. */
type TicketPresenceFilter = 'ALL' | 'WITH' | 'WITHOUT';

/** One failed speaker operation displayed after bulk ticket creation. */
interface BulkTicketFailure {
  /** Display name or person identifier of the failed speaker. */
  speakerName: string;
  /** User-facing error returned by the operation. */
  message: string;
}

/** A speaker and the BilletWeb attendee candidates requiring manual selection. */
interface SpeakerTicketSyncCandidate {
  speakerView: ConferenceSpeakerView;
  attendees: BilletwebAttendee[];
}

/** Data loaded before the local speaker-ticket synchronization starts. */
interface SpeakerTicketSynchronizationData {
  attendees: BilletwebAttendee[];
  pendingSpeakerViews: ConferenceSpeakerView[];
  allSpeakerViewsByEmail: Map<string, ConferenceSpeakerView[]>;
  attendeesByEmail: Map<string, BilletwebAttendee[]>;
}

interface SpeakerSessionTypeCount {
  sessionTypeId: string;
  sessionTypeLabel: string;
  count: number;
  backgroundColor: string;
  textColor: string;
}

interface ConferenceSpeakerView {
  conferenceSpeaker: ConferenceSpeaker;
  person?: Person;
  fullName: string;
  company: string;
  searchField: string;
  sessionTypeCounts: SpeakerSessionTypeCount[];
  unavailableSlotsCount: number;
}

interface DayAvailabilityEditor {
  dayId: string;
  dayLabel: string;
  minMinute: number;
  maxMinute: number;
  range: [number, number];
  isDayAvailable: boolean;
}

interface SpeakerSessionView {
  id: string;
  title: string;
  speakersLabel: string;
  slotLabel: string;
  status: string;
  sessionTypeLabel: string;
  sessionTypeBackgroundColor: string;
  sessionTypeTextColor: string;
  trackLabel: string;
  trackBackgroundColor: string;
  trackTextColor: string;
}

@Component({
  selector: 'app-conference-speakers',
  imports: [
    CommonModule,
    FormsModule,
    TranslateModule,
    DataViewModule,
    InputTextModule,
    MultiSelectModule,
    SelectModule,
    TabsModule,
    ButtonModule,
    AvatarModule,
    CheckboxModule,
    TextareaModule,
    SliderModule,
    DialogModule,
    RadioButtonModule,
  ],
  templateUrl: './conference-speakers.html',
  styleUrl: './conference-speakers.scss',
})
export class ConferenceSpeakers implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly conferenceService = inject(ConferenceService);
  private readonly billetwebConfigService = inject(BilletwebConfigService);
  private readonly billetwebApiService = inject(BilletwebApiService);
  private readonly conferenceSpeakerService = inject(ConferenceSpeakerService);
  private readonly sessionService = inject(SessionService);
  private readonly sessionAllocationService = inject(SessionAllocationService);
  private readonly personService = inject(PersonService);
  private readonly translateService = inject(TranslateService);

  readonly loading = signal(false);
  readonly saving = signal(false);
  readonly conference = signal<Conference | undefined>(undefined);
  readonly billetwebConfig = signal<BilletwebConfig | undefined>(undefined);
  readonly conferenceSpeakers = signal<ConferenceSpeaker[]>([]);
  readonly sessions = signal<Session[]>([]);
  readonly sessionAllocations = signal<SessionAllocation[]>([]);
  readonly personsById = signal<Map<string, Person>>(new Map());
  readonly selectedSessionTypeIds = signal<string[]>([]);
  readonly searchText = signal('');
  readonly hasUnavailableSlotFilter = signal(false);
  readonly hasMultipleSessionsFilter = signal(false);
  readonly hasNoSessionFilter = signal(false);
  readonly ticketPresenceFilter = signal<TicketPresenceFilter>('ALL');
  readonly bulkTicketCreationPending = signal(false);
  readonly bulkTicketSuccessCount = signal(0);
  readonly bulkTicketFailures = signal<BulkTicketFailure[]>([]);
  readonly synchronizationPending = signal(false);
  readonly synchronizationLinkedCount = signal(0);
  readonly synchronizationUnmatchedCount = signal(0);
  readonly synchronizationOrphanTicketIds = signal<string[]>([]);
  readonly synchronizationFailures = signal<string[]>([]);
  readonly synchronizationDialogVisible = signal(false);
  readonly synchronizationCandidate = signal<SpeakerTicketSyncCandidate | null>(null);
  readonly synchronizationSelectedTicketId = signal('');
  private synchronizationDialogResolver:
    | ((attendee: BilletwebAttendee | undefined) => void)
    | undefined;
  readonly editDialogVisible = signal(false);
  readonly createMode = signal(false);
  readonly editingConferenceSpeaker = signal<ConferenceSpeaker | null>(null);
  readonly editingPerson = signal<Person | null>(null);
  readonly editingDayAvailabilities = signal<DayAvailabilityEditor[]>([]);
  readonly languageOptions = signal([
    { label: 'English', value: 'en' },
    { label: 'Français', value: 'fr' },
  ]);
  readonly ticketPresenceOptions = computed(() => [
    {
      label: this.translateService.instant('CONFERENCE.SPEAKERS.FILTER_TICKET_ALL'),
      value: 'ALL' as TicketPresenceFilter,
    },
    {
      label: this.translateService.instant('CONFERENCE.SPEAKERS.FILTER_TICKET_WITH'),
      value: 'WITH' as TicketPresenceFilter,
    },
    {
      label: this.translateService.instant('CONFERENCE.SPEAKERS.FILTER_TICKET_WITHOUT'),
      value: 'WITHOUT' as TicketPresenceFilter,
    },
  ]);

  readonly conferenceId = computed(() => this.route.snapshot.paramMap.get('conferenceId') ?? '');

  readonly sessionTypeOptions = computed<SelectOption[]>(() =>
    (this.conference()?.sessionTypes ?? []).map((sessionType) => ({
      label: sessionType.name,
      value: sessionType.id,
    })),
  );
  readonly hasSpeakerTicketConfiguration = computed(
    () =>
      String(this.billetwebConfig()?.ticketTypes?.speaker?.ticketTypeId ?? '').trim().length > 0,
  );
  readonly bulkTicketCandidateCount = computed(
    () =>
      this.filteredSpeakerViews().filter(
        (view) => String(view.conferenceSpeaker.ticketId ?? '').trim().length === 0,
      ).length,
  );

  private readonly sessionById = computed(() => {
    const map = new Map<string, Session>();
    this.sessions().forEach((session) => {
      if (session.id) {
        map.set(session.id, session);
      }
    });
    return map;
  });

  private readonly sessionTypeNameById = computed(() => {
    const map = new Map<string, string>();
    (this.conference()?.sessionTypes ?? []).forEach((sessionType) => {
      map.set(sessionType.id, sessionType.name);
    });
    return map;
  });

  private readonly sessionAllocationBySessionId = computed(() => {
    const map = new Map<string, SessionAllocation>();
    this.sessionAllocations().forEach((allocation) => {
      const sessionId = String(allocation.sessionId ?? '').trim();
      if (!sessionId || map.has(sessionId)) {
        return;
      }
      map.set(sessionId, allocation);
    });
    return map;
  });

  readonly editingSessionViews = computed<SpeakerSessionView[]>(() => {
    const conferenceSpeaker = this.editingConferenceSpeaker();
    const conference = this.conference();
    if (!conferenceSpeaker || !conference) {
      return [];
    }

    const sessionIds = conferenceSpeaker.sessionIds ?? [];
    const sessionById = this.sessionById();
    const personsById = this.personsById();
    const sessionAllocationBySessionId = this.sessionAllocationBySessionId();

    return sessionIds
      .map((sessionId) => {
        const session = sessionById.get(sessionId);
        if (!session) {
          return null;
        }

        const sessionType = conference.sessionTypes.find(
          (item) => item.id === String(session.conference?.sessionTypeId ?? '').trim(),
        );
        const track = conference.tracks.find(
          (item) => item.id === String(session.conference?.trackId ?? '').trim(),
        );
        const sessionTypeBackgroundColor = sessionType?.color ?? '#E2E8F0';
        const trackBackgroundColor = track?.color ?? '#334155';

        const speakerNames = [session.speaker1Id, session.speaker2Id, session.speaker3Id]
          .map((id) => String(id ?? '').trim())
          .filter((id) => !!id)
          .map((speakerId) => {
            const person = personsById.get(speakerId);
            if (!person) {
              return '';
            }
            return `${String(person.firstName ?? '').trim()} ${String(person.lastName ?? '').trim()}`.trim();
          })
          .filter((name) => !!name);

        const allocation = sessionAllocationBySessionId.get(session.id);
        const slotLabel = this.buildSessionSlotLabel(allocation, conference.days ?? []);

        return {
          id: session.id,
          title: String(session.title ?? '').trim(),
          speakersLabel: speakerNames.join(', '),
          slotLabel,
          status: String(session.conference?.status ?? 'UNKNOWN').trim() || 'UNKNOWN',
          sessionTypeLabel:
            sessionType?.name ?? String(session.conference?.sessionTypeId ?? '').trim(),
          sessionTypeBackgroundColor,
          sessionTypeTextColor: this.computeTextColorForBackground(sessionTypeBackgroundColor),
          trackLabel: track?.name ?? String(session.conference?.trackId ?? '').trim(),
          trackBackgroundColor,
          trackTextColor: this.computeTextColorForBackground(trackBackgroundColor),
        } as SpeakerSessionView;
      })
      .filter((value): value is SpeakerSessionView => !!value)
      .sort((a, b) => a.title.localeCompare(b.title));
  });

  readonly speakerViews = computed<ConferenceSpeakerView[]>(() => {
    const personsById = this.personsById();
    const sessionById = this.sessionById();
    const sessionTypeNameById = this.sessionTypeNameById();

    return this.conferenceSpeakers().map((conferenceSpeaker) => {
      const person = personsById.get(conferenceSpeaker.personId);
      const firstName = String(person?.firstName ?? '').trim();
      const lastName = String(person?.lastName ?? '').trim();
      const fullName = [firstName, lastName].filter((value) => !!value).join(' ').trim();
      const company = String(person?.speaker?.company ?? '').trim();

      const countsByTypeId = new Map<string, number>();
      (conferenceSpeaker.sessionIds ?? []).forEach((sessionId) => {
        const session = sessionById.get(sessionId);
        const sessionTypeId = session?.conference?.sessionTypeId;
        if (!sessionTypeId) {
          return;
        }
        countsByTypeId.set(sessionTypeId, (countsByTypeId.get(sessionTypeId) ?? 0) + 1);
      });

      const sessionTypeCounts = Array.from(countsByTypeId.entries())
        .map(([sessionTypeId, count]) => {
          const sessionType = (this.conference()?.sessionTypes ?? []).find(
            (item) => item.id === sessionTypeId,
          );
          const backgroundColor = sessionType?.color ?? '#E2E8F0';
          return {
            sessionTypeId,
            sessionTypeLabel: sessionTypeNameById.get(sessionTypeId) ?? sessionTypeId,
            count,
            backgroundColor,
            textColor: this.computeTextColorForBackground(backgroundColor),
          };
        })
        .filter((entry) => entry.count > 0)
        .sort((a, b) => a.sessionTypeLabel.localeCompare(b.sessionTypeLabel));

      const unavailableSlotsCount = new Set(
        (conferenceSpeaker.unavailableSlotsId ?? [])
          .map((id) => String(id).trim())
          .filter((id) => !!id),
      ).size;

      const searchField = [firstName, lastName, company].join(' ').toLowerCase().trim();

      return {
        conferenceSpeaker,
        person,
        fullName,
        company,
        searchField,
        sessionTypeCounts,
        unavailableSlotsCount,
      };
    });
  });

  readonly filteredSpeakerViews = computed(() => {
    let values = [...this.speakerViews()];
    const selectedSessionTypeIds = this.selectedSessionTypeIds();
    const normalizedSearch = this.normalizeSearchText(this.searchText());
    const filterHasUnavailableSlot = this.hasUnavailableSlotFilter();
    const filterHasMultipleSessions = this.hasMultipleSessionsFilter();
    const filterHasNoSession = this.hasNoSessionFilter();
    const ticketPresenceFilter = this.ticketPresenceFilter();

    if (selectedSessionTypeIds.length > 0) {
      values = values.filter((value) =>
        value.sessionTypeCounts.some((countByType) =>
          selectedSessionTypeIds.includes(countByType.sessionTypeId),
        ),
      );
    }

    if (normalizedSearch.length >= 3) {
      values = values.filter((value) => value.searchField.includes(normalizedSearch));
    }

    if (filterHasUnavailableSlot) {
      values = values.filter((value) => value.unavailableSlotsCount > 0);
    }

    if (filterHasMultipleSessions) {
      values = values.filter((value) => (value.conferenceSpeaker.sessionIds ?? []).length > 1);
    }

    if (filterHasNoSession) {
      values = values.filter((value) => (value.conferenceSpeaker.sessionIds ?? []).length === 0);
    }

    if (ticketPresenceFilter === 'WITH') {
      values = values.filter(
        (value) => String(value.conferenceSpeaker.ticketId ?? '').trim().length > 0,
      );
    } else if (ticketPresenceFilter === 'WITHOUT') {
      values = values.filter(
        (value) => String(value.conferenceSpeaker.ticketId ?? '').trim().length === 0,
      );
    }

    return values.sort((a, b) => a.fullName.localeCompare(b.fullName));
  });

  ngOnInit(): void {
    const conferenceId = this.conferenceId();
    if (!conferenceId) {
      return;
    }

    this.loading.set(true);
    forkJoin({
      conference: this.conferenceService.byId(conferenceId).pipe(take(1)),
      billetwebConfig: this.billetwebConfigService.findByConferenceId(conferenceId).pipe(take(1)),
      conferenceSpeakers: this.conferenceSpeakerService.byConferenceId(conferenceId).pipe(take(1)),
      sessions: this.sessionService.byConferenceId(conferenceId).pipe(take(1)),
      sessionAllocations: this.sessionAllocationService.byConferenceId(conferenceId).pipe(take(1)),
    }).subscribe({
      next: async ({ conference, billetwebConfig, conferenceSpeakers, sessions, sessionAllocations }) => {
        try {
          this.conference.set(conference);
          this.billetwebConfig.set(billetwebConfig);
          this.conferenceSpeakers.set(conferenceSpeakers);
          this.sessions.set(sessions);
          this.sessionAllocations.set(sessionAllocations);

          // Load exactly the Person documents referenced by the speakers displayed on this page.
          const persons = await this.loadPersonsForConferenceSpeakers(conferenceSpeakers);
          this.personsById.set(new Map(persons.map((person) => [person.id, person])));
        } catch (error: unknown) {
          console.error('Error loading conference speaker persons:', error);
        } finally {
          this.loading.set(false);
        }
      },
      error: (error) => {
        console.error('Error loading conference speakers page:', error);
        this.loading.set(false);
      },
    });
  }

  /** Loads the Person documents referenced by the already loaded conference-speaker projections. */
  private async loadPersonsForConferenceSpeakers(speakers: ConferenceSpeaker[]): Promise<Person[]> {
    const personIds = Array.from(
      new Set(
        speakers
          .map((speaker) => String(speaker.personId ?? '').trim())
          .filter((personId) => !!personId),
      ),
    );
    const persons = await Promise.all(
      personIds.map(async (personId) => await firstValueFrom(this.personService.byId(personId).pipe(take(1)))),
    );
    return persons.filter((person): person is Person => !!person?.id);
  }

  openSpeakerEdit(view: ConferenceSpeakerView): void {
    this.router.navigate([
      '/conference',
      this.conferenceId(),
      'speakers',
      view.conferenceSpeaker.id,
    ]);
  }

  closeSpeakerEdit(): void {
    this.editDialogVisible.set(false);
    this.createMode.set(false);
    this.editingConferenceSpeaker.set(null);
    this.editingPerson.set(null);
    this.editingDayAvailabilities.set([]);
  }

  addSocialLink(): void {
    const person = this.editingPerson();
    if (!person) {
      return;
    }
    const speaker = this.ensureSpeaker(person);
    speaker.socialLinks.push({ network: '', url: '' });
    this.editingPerson.set({ ...person });
  }

  removeSocialLink(index: number): void {
    const person = this.editingPerson();
    if (!person?.speaker?.socialLinks) {
      return;
    }
    person.speaker.socialLinks.splice(index, 1);
    this.editingPerson.set({ ...person });
  }

  onAddSpeaker(): void {
    this.router.navigate(['/conference', this.conferenceId(), 'speakers', 'create']);
  }

  /** Creates missing tickets for the currently filtered speakers with at most ten concurrent calls. */
  async createTicketsForFilteredSpeakers(): Promise<void> {
    if (this.bulkTicketCreationPending() || !this.hasSpeakerTicketConfiguration()) {
      return;
    }
    const candidates = this.filteredSpeakerViews().filter(
      (view) => String(view.conferenceSpeaker.ticketId ?? '').trim().length === 0,
    );
    this.bulkTicketCreationPending.set(true);
    this.bulkTicketSuccessCount.set(0);
    this.bulkTicketFailures.set([]);

    try {
      const results = await settleWithConcurrency(candidates, 10, async (view) => {
        const report = await this.conferenceSpeakerService.upsertSpeakerTicket(
          this.conferenceId(),
          view.conferenceSpeaker.id,
        );
        return { view, report };
      });

      results.forEach((result, index) => {
        const view = candidates[index];
        if (result.status === 'fulfilled') {
          this.bulkTicketSuccessCount.update((count) => count + 1);
          this.replaceConferenceSpeaker(result.value.report.conferenceSpeaker);
          return;
        }
        this.bulkTicketFailures.update((failures) => [
          ...failures,
          {
            speakerName: view.fullName || view.conferenceSpeaker.personId,
            message: this.readErrorMessage(result.reason),
          },
        ]);
      });
    } finally {
      this.bulkTicketCreationPending.set(false);
    }
  }

  /**
   * Synchronizes existing BilletWeb attendees with speakers lacking a local ticket reference.
   * BilletWeb retrieval and local ticket persistence are server-side; this method only matches attendees to displayed speakers and requests the authorized persistence action.
   */
  async synchronizeSpeakerTickets(): Promise<void> {
    // Step 1: validate the current state before starting an external synchronization.
    if (this.synchronizationPending() || !this.hasSpeakerTicketConfiguration()) {
      return;
    }

    const conferenceId = this.conferenceId();
    const ticketTypeId = String(this.billetwebConfig()?.ticketTypes?.speaker?.ticketTypeId ?? '').trim();
    if (!conferenceId || !ticketTypeId) {
      return;
    }

    // Step 2: reset the previous report and disable concurrent synchronization actions.
    this.synchronizationPending.set(true);
    this.synchronizationLinkedCount.set(0);
    this.synchronizationUnmatchedCount.set(0);
    this.synchronizationOrphanTicketIds.set([]);
    this.synchronizationFailures.set([]);

    try {
      // Step 3: retrieve Billetweb attendees and derive pending speakers from the displayed page data.
      const synchronizationData = await this.loadSynchronizationData(conferenceId, ticketTypeId);
      const orphanTicketIds = new Set<string>();
      const matchedSpeakerIds = new Set<string>();

      // Step 4: link speakers with exactly one Billetweb attendee and queue duplicate matches.
      const multipleMatches = await this.processUniqueSpeakerMatches(synchronizationData, matchedSpeakerIds);

      // Step 5: report Billetweb tickets that do not belong to a known speaker email.
      this.collectUnknownSpeakerTicketIds(synchronizationData, orphanTicketIds);

      // Step 6: resolve duplicate email matches one speaker at a time through the popup.
      await this.processMultipleSpeakerMatches(
        multipleMatches,
        matchedSpeakerIds,
        orphanTicketIds,
      );

      // Step 7: publish the synchronization summary for the organizer.
      this.updateSynchronizationUnmatchedCount(synchronizationData.pendingSpeakerViews, matchedSpeakerIds);
      this.synchronizationOrphanTicketIds.set(Array.from(orphanTicketIds));
    } catch (error: unknown) {
      // Step 8: expose API or persistence failures without creating a false success report.
      console.error('[BilletWeb speaker synchronization] failed', {
        conferenceId,
        message: this.readErrorMessage(error),
      });
      this.synchronizationFailures.set([this.readErrorMessage(error)]);
    } finally {
      // Step 9: allow the organizer to start another synchronization.
      this.synchronizationPending.set(false);
    }
  }

  /** Loads Billetweb attendees and the email indexes used by synchronization. */
  private async loadSynchronizationData(
    conferenceId: string,
    ticketTypeId: string,
  ): Promise<SpeakerTicketSynchronizationData> {
    const attendees = await this.billetwebApiService.listSpeakerAttendees({ conferenceId, ticketTypeId });
    const pendingSpeakerViews = this.speakerViews().filter(
      (view) => !String(view.conferenceSpeaker.ticketId ?? '').trim(),
    );

    return {
      attendees,
      pendingSpeakerViews,
      allSpeakerViewsByEmail: this.indexSpeakerViewsByEmail(true),
      attendeesByEmail: this.indexAttendeesByEmail(attendees),
    };
  }

  /** Links unique email matches and returns speakers that require manual ticket selection. */
  private async processUniqueSpeakerMatches(
    data: SpeakerTicketSynchronizationData,
    matchedSpeakerIds: Set<string>
  ): Promise<SpeakerTicketSyncCandidate[]> {
    const multipleMatches: SpeakerTicketSyncCandidate[] = [];

    for (const speakerView of data.pendingSpeakerViews) {
      const email = this.normalizeEmail(speakerView.person?.email);
      const matchingAttendees = email ? data.attendeesByEmail.get(email) ?? [] : [];
      if (matchingAttendees.length === 0) {
        continue;
      }

      if (matchingAttendees.length > 1) {
        multipleMatches.push({ speakerView, attendees: matchingAttendees });
        continue;
      }

      const attendee = matchingAttendees[0];
      const attendeeId = this.attendeeDisplayId(attendee);
      if (await this.linkSynchronizedSpeaker(speakerView, attendee)) {
        matchedSpeakerIds.add(speakerView.conferenceSpeaker.id);
      }
    }

    return multipleMatches;
  }

  /** Adds attendees whose normalized email does not belong to any known speaker. */
  private collectUnknownSpeakerTicketIds(
    data: SpeakerTicketSynchronizationData,
    orphanTicketIds: Set<string>,
  ): void {
    data.attendees.forEach((attendee) => {
      const email = this.normalizeEmail(attendee.email);
      if (!email || (data.allSpeakerViewsByEmail.get(email) ?? []).length === 0) {
        this.addOrphanTicketId(orphanTicketIds, this.attendeeDisplayId(attendee));
      }
    });
  }

  /** Resolves duplicate email matches sequentially and links only confirmed local tickets. */
  private async processMultipleSpeakerMatches(
    candidates: SpeakerTicketSyncCandidate[],
    matchedSpeakerIds: Set<string>,
    orphanTicketIds: Set<string>,
  ): Promise<void> {
    for (const candidate of candidates) {
      const selectedAttendee = await this.requestSynchronizationSelection(candidate);
      if (!selectedAttendee) {
        candidate.attendees.forEach((attendee) => {
          this.addOrphanTicketId(orphanTicketIds, this.attendeeDisplayId(attendee));
        });
        continue;
      }
      if (await this.linkSynchronizedSpeaker(candidate.speakerView, selectedAttendee)) {
        matchedSpeakerIds.add(candidate.speakerView.conferenceSpeaker.id);
      }
    }
  }

  /** Updates the unmatched-speaker count after all automatic and manual matches are known. */
  private updateSynchronizationUnmatchedCount(
    pendingSpeakerViews: ConferenceSpeakerView[],
    matchedSpeakerIds: Set<string>,
  ): void {
    this.synchronizationUnmatchedCount.set(
      pendingSpeakerViews.filter((view) => !matchedSpeakerIds.has(view.conferenceSpeaker.id)).length,
    );
  }

  /** Adds a non-empty Billetweb identifier to the orphan report. */
  private addOrphanTicketId(orphanTicketIds: Set<string>, ticketId: string): void {
    if (ticketId) {
      orphanTicketIds.add(ticketId);
    }
  }

  /** Confirms the currently selected attendee in the sequential synchronization dialog. */
  confirmSynchronizationSelection(): void {
    const candidate = this.synchronizationCandidate();
    const selectedId = this.synchronizationSelectedTicketId();
    const attendee = candidate?.attendees.find((item) => this.attendeeDisplayId(item) === selectedId);
    this.resolveSynchronizationSelection(attendee);
  }

  /** Skips the current multiple-match synchronization dialog. */
  skipSynchronizationSelection(): void {
    this.resolveSynchronizationSelection(undefined);
  }

  /** Closes the synchronization dialog without persisting an association. */
  closeSynchronizationSelection(): void {
    this.resolveSynchronizationSelection(undefined);
  }

  /**
   * Builds an email index for speaker views.
   *
   * @param includeLinked Whether speakers already carrying a local ticket should be included.
   */
  private indexSpeakerViewsByEmail(includeLinked = false): Map<string, ConferenceSpeakerView[]> {
    const index = new Map<string, ConferenceSpeakerView[]>();
    this.speakerViews()
      .filter(
        (view) => includeLinked || !String(view.conferenceSpeaker.ticketId ?? '').trim(),
      )
      .forEach((view) => {
        const email = this.normalizeEmail(view.person?.email);
        if (!email) {
          return;
        }
        index.set(email, [...(index.get(email) ?? []), view]);
      });
    return index;
  }

  /** Groups normalized BilletWeb attendees by their case-insensitive email. */
  private indexAttendeesByEmail(attendees: BilletwebAttendee[]): Map<string, BilletwebAttendee[]> {
    const index = new Map<string, BilletwebAttendee[]>();
    attendees.forEach((attendee) => {
      const email = this.normalizeEmail(attendee.email);
      if (!email) {
        return;
      }
      index.set(email, [...(index.get(email) ?? []), attendee]);
    });
    return index;
  }

  /** Creates or reuses the local ticket for an attendee and links it to the speaker. */
  private async linkSynchronizedSpeaker(
    speakerView: ConferenceSpeakerView,
    attendee: BilletwebAttendee,
  ): Promise<boolean> {
    try {
      const report = await this.conferenceSpeakerService.persistSpeakerTicketFromBilletweb(
        this.conferenceId(),
        speakerView.conferenceSpeaker.id,
        attendee,
      );
      this.replaceConferenceSpeaker(report.conferenceSpeaker);
      this.synchronizationLinkedCount.update((count) => count + 1);
      return true;
    } catch (error: unknown) {
      this.synchronizationFailures.update((failures) => [
        ...failures,
        `${speakerView.fullName || speakerView.conferenceSpeaker.personId}: ${this.readErrorMessage(error)}`,
      ]);
      return false;
    }
  }

  /** Opens the next multiple-match dialog and resolves when the organizer chooses or skips. */
  private requestSynchronizationSelection(
    candidate: SpeakerTicketSyncCandidate,
  ): Promise<BilletwebAttendee | undefined> {
    this.synchronizationCandidate.set(candidate);
    this.synchronizationSelectedTicketId.set(this.attendeeDisplayId(candidate.attendees[0]));
    this.synchronizationDialogVisible.set(true);
    return new Promise((resolve) => {
      this.synchronizationDialogResolver = resolve;
    });
  }

  /** Resolves and closes the current multiple-match dialog. */
  private resolveSynchronizationSelection(attendee: BilletwebAttendee | undefined): void {
    const resolver = this.synchronizationDialogResolver;
    this.synchronizationDialogResolver = undefined;
    this.synchronizationDialogVisible.set(false);
    this.synchronizationCandidate.set(null);
    this.synchronizationSelectedTicketId.set('');
    resolver?.(attendee);
  }

  /** Returns the stable BilletWeb identifier shown to the organizer. */
  attendeeDisplayId(attendee: BilletwebAttendee): string {
    return String(attendee.id ?? '').trim() || String(attendee.ext_id ?? '').trim();
  }

  /** Normalizes an email for case-insensitive, whitespace-tolerant matching. */
  private normalizeEmail(email: unknown): string {
    return String(email ?? '').trim().toLowerCase();
  }

  /** Replaces one conference speaker after a successful ticket action. */
  private replaceConferenceSpeaker(updatedSpeaker: ConferenceSpeaker): void {
    this.conferenceSpeakers.update((speakers) =>
      speakers.map((speaker) => (speaker.id === updatedSpeaker.id ? updatedSpeaker : speaker)),
    );
  }

  /** Extracts a user-facing message from an HTTP or JavaScript error. */
  private readErrorMessage(error: unknown): string {
    if (typeof error === 'object' && error !== null && 'error' in error) {
      const body = (error as { error?: { error?: unknown } }).error;
      const message = body && typeof body === 'object' && 'error' in body ? body.error : undefined;
      if (typeof message === 'string' && message.trim()) {
        return message.trim();
      }
    }
    return error instanceof Error && error.message.trim()
      ? error.message.trim()
      : 'Speaker ticket action failed.';
  }

  onDayRangeChange(dayAvailability: DayAvailabilityEditor, value: number[] | null): void {
    if (!value || value.length !== 2) {
      return;
    }
    const nextRange = this.normalizeRange(
      [
        Number(value[0] ?? dayAvailability.minMinute),
        Number(value[1] ?? dayAvailability.maxMinute),
      ] as [number, number],
      dayAvailability.minMinute,
      dayAvailability.maxMinute,
    );
    dayAvailability.range = nextRange;
    this.editingDayAvailabilities.set([...this.editingDayAvailabilities()]);
  }

  onDayAvailabilityToggle(dayAvailability: DayAvailabilityEditor, value: boolean | null): void {
    dayAvailability.isDayAvailable = !!value;
    if (
      dayAvailability.isDayAvailable &&
      dayAvailability.range[0] === dayAvailability.minMinute &&
      dayAvailability.range[1] === dayAvailability.minMinute
    ) {
      dayAvailability.range = [dayAvailability.minMinute, dayAvailability.maxMinute];
    }
    this.editingDayAvailabilities.set([...this.editingDayAvailabilities()]);
  }

  async saveSpeakerEdit(): Promise<void> {
    const conferenceSpeaker = this.editingConferenceSpeaker();
    const person = this.editingPerson();
    if (!conferenceSpeaker || !person) {
      return;
    }
    if (!this.isSpeakerFormValid(person)) {
      return;
    }
    const isCreateMode = this.createMode();

    const conferenceDays = this.conference()?.days ?? [];
    const unavailableSlotsId = this.computeUnavailableSlotsId(
      conferenceDays,
      this.editingDayAvailabilities(),
    );
    const nextPerson = this.deepCopyPerson(person);
    const speaker = this.ensureSpeaker(nextPerson);
    this.ensureSubmittedConferenceId(speaker);
    if (isCreateMode) {
      nextPerson.hasAccount = false;
      nextPerson.isPlatformAdmin = false;
    }

    this.saving.set(true);
    try {
      let savedPerson: Person;
      try {
        savedPerson = await firstValueFrom(
          isCreateMode
            ? this.personService.createViaFunction(nextPerson, this.conferenceId())
            : this.personService.save(nextPerson),
        );
      } catch (error) {
        console.error('[ConferenceSpeakers] Failed saving person.', {
          personId: nextPerson.id,
          conferenceId: this.conferenceId(),
          createMode: isCreateMode,
          error,
        });
        throw error;
      }

      const nextConferenceSpeaker: ConferenceSpeaker = {
        ...conferenceSpeaker,
        conferenceId: this.conferenceId(),
        personId: savedPerson.id,
        unavailableSlotsId,
        sessionIds: isCreateMode ? [] : [...(conferenceSpeaker.sessionIds ?? [])],
        source: isCreateMode ? 'MANUAL' : (conferenceSpeaker.source ?? 'MANUAL'),
        sourceId: isCreateMode ? '' : String(conferenceSpeaker.sourceId ?? '').trim(),
      };

      let savedConferenceSpeaker: ConferenceSpeaker;
      try {
        savedConferenceSpeaker = await firstValueFrom(
          this.conferenceSpeakerService.save(nextConferenceSpeaker),
        );
      } catch (error) {
        console.error('[ConferenceSpeakers] Failed saving collection "conference-speaker".', {
          conferenceSpeakerId: nextConferenceSpeaker.id,
          conferenceId: nextConferenceSpeaker.conferenceId,
          personId: nextConferenceSpeaker.personId,
          error,
        });
        throw error;
      }

      this.personsById.update((current) => {
        const next = new Map(current);
        next.set(savedPerson.id, savedPerson);
        return next;
      });
      this.conferenceSpeakers.update((current) =>
        current.some((item) => item.id === savedConferenceSpeaker.id)
          ? current.map((item) =>
              item.id === savedConferenceSpeaker.id ? savedConferenceSpeaker : item,
            )
          : [...current, savedConferenceSpeaker],
      );
      this.closeSpeakerEdit();
    } catch (error) {
      console.error('Error while saving speaker:', error);
    } finally {
      this.saving.set(false);
    }
  }

  formatRange(range: [number, number]): string {
    return `${this.formatMinutes(range[0])} - ${this.formatMinutes(range[1])}`;
  }

  formatDayBoundary(minutes: number): string {
    return this.formatMinutes(minutes);
  }

  computeDayUnavailableCount(dayId: string): number {
    const conferenceDays = this.conference()?.days ?? [];
    const day = conferenceDays.find((candidate) => candidate.id === dayId);
    if (!day) {
      return 0;
    }
    const availability = this.editingDayAvailabilities().find(
      (candidate) => candidate.dayId === dayId,
    );
    if (!availability) {
      return 0;
    }
    if (!availability.isDayAvailable) {
      return (day.slots ?? []).length;
    }
    return this.computeUnavailableSlotIdsForDay(day, availability.range).length;
  }

  private deepCopyPerson(person: Person): Person {
    return {
      ...person,
      speaker: person.speaker
        ? {
            company: person.speaker.company,
            bio: person.speaker.bio,
            reference: person.speaker.reference,
            photoUrl: person.speaker.photoUrl,
            conferenceHallId: person.speaker.conferenceHallId,
            submittedConferenceIds: [...(person.speaker.submittedConferenceIds ?? [])],
            socialLinks: (person.speaker.socialLinks ?? []).map((socialLink) => ({
              ...socialLink,
            })),
          }
        : undefined,
    };
  }

  private ensureSpeaker(person: Person): NonNullable<Person['speaker']> {
    if (!person.speaker) {
      person.speaker = {
        company: '',
        bio: '',
        reference: '',
        photoUrl: '',
        submittedConferenceIds: [],
        socialLinks: [],
      };
    }
    if (!Array.isArray(person.speaker.socialLinks)) {
      person.speaker.socialLinks = [];
    }
    if (!Array.isArray(person.speaker.submittedConferenceIds)) {
      person.speaker.submittedConferenceIds = [];
    }
    return person.speaker;
  }

  private ensureSubmittedConferenceId(speaker: NonNullable<Person['speaker']>): void {
    const conferenceId = this.conferenceId();
    if (!conferenceId) {
      return;
    }
    const ids = new Set(
      (speaker.submittedConferenceIds ?? [])
        .map((id) => String(id ?? '').trim())
        .filter((id) => !!id),
    );
    ids.add(conferenceId);
    speaker.submittedConferenceIds = Array.from(ids).sort((a, b) => a.localeCompare(b));
  }

  private normalizeSearchText(value: string): string {
    return String(value ?? '')
      .trim()
      .toLowerCase();
  }

  isSpeakerFormValid(person: Person | null): boolean {
    if (!person) {
      return false;
    }
    return (
      this.isRequiredTextFilled(person.firstName) &&
      this.isRequiredTextFilled(person.lastName) &&
      this.isRequiredTextFilled(person.email)
    );
  }

  isRequiredTextFilled(value: string | null | undefined): boolean {
    return String(value ?? '').trim().length > 0;
  }

  private buildDayAvailabilityEditors(
    days: Day[],
    unavailableSlotsId: string[],
  ): DayAvailabilityEditor[] {
    const unavailableSet = new Set(
      (unavailableSlotsId ?? []).map((id) => String(id ?? '').trim()).filter((id) => !!id),
    );

    return [...(days ?? [])]
      .sort((a, b) => (a.dayIndex ?? 0) - (b.dayIndex ?? 0))
      .map((day) => {
        const minMinute = this.timeToMinutes(day.beginTime);
        const maxMinute = this.timeToMinutes(day.endTime);
        const daySlots = day.slots ?? [];
        const dayUnavailableSlots = daySlots.filter((slot) => unavailableSet.has(slot.id));
        const isDayAvailable = !(
          daySlots.length > 0 && dayUnavailableSlots.length === daySlots.length
        );
        const availableSlots = daySlots.filter((slot) => !unavailableSet.has(slot.id));
        let range: [number, number] = [minMinute, maxMinute];

        // Default behavior: if no slot is marked unavailable for the day, speaker is available all day.
        if (dayUnavailableSlots.length === 0) {
          range = [minMinute, maxMinute];
        } else if (daySlots.length > 0 && availableSlots.length === 0) {
          range = [minMinute, minMinute];
        } else if (availableSlots.length > 0) {
          const availabilityStart = Math.min(
            ...availableSlots.map((slot) => this.timeToMinutes(slot.startTime)),
          );
          const availabilityEnd = Math.max(
            ...availableSlots.map((slot) => this.timeToMinutes(slot.endTime)),
          );
          range = this.normalizeRange([availabilityStart, availabilityEnd], minMinute, maxMinute);
        }

        return {
          dayId: day.id,
          dayLabel: this.formatDayLabel(day),
          minMinute,
          maxMinute,
          range,
          isDayAvailable,
        };
      });
  }

  private formatDayLabel(day: Day): string {
    const date = new Date(`${day.date}T00:00:00`);
    if (Number.isNaN(date.getTime())) {
      return day.date;
    }
    const lang = (
      this.translateService.currentLang ||
      this.translateService.getDefaultLang() ||
      'en'
    ).toLowerCase();
    const weekday = new Intl.DateTimeFormat(lang, { weekday: 'long' }).format(date);
    return `${weekday} ${day.date}`;
  }

  private buildSessionSlotLabel(allocation: SessionAllocation | undefined, days: Day[]): string {
    if (!allocation) {
      return '';
    }
    const day = days.find((candidate) => candidate.id === allocation.dayId);
    if (!day) {
      return '';
    }
    const slot = (day.slots ?? []).find((candidate) => candidate.id === allocation.slotId);
    if (!slot) {
      return '';
    }
    return `${day.date} ${slot.startTime} - ${slot.endTime}`;
  }

  private computeUnavailableSlotsId(
    days: Day[],
    dayAvailabilities: DayAvailabilityEditor[],
  ): string[] {
    const availabilityByDayId = new Map(
      dayAvailabilities.map((availability) => [availability.dayId, availability]),
    );
    const unavailable = new Set<string>();

    days.forEach((day) => {
      const dayAvailability = availabilityByDayId.get(day.id);
      if (dayAvailability && !dayAvailability.isDayAvailable) {
        (day.slots ?? []).forEach((slot) => unavailable.add(slot.id));
        return;
      }
      const range: [number, number] = dayAvailability
        ? this.normalizeRange(
            dayAvailability.range,
            dayAvailability.minMinute,
            dayAvailability.maxMinute,
          )
        : [this.timeToMinutes(day.beginTime), this.timeToMinutes(day.endTime)];

      this.computeUnavailableSlotIdsForDay(day, range).forEach((slotId) => unavailable.add(slotId));
    });

    return Array.from(unavailable).sort((a, b) => a.localeCompare(b));
  }

  private computeUnavailableSlotIdsForDay(day: Day, range: [number, number]): string[] {
    const daySlots = day.slots ?? [];
    return daySlots
      .filter((slot) => this.isSlotUnavailableForRange(slot, range))
      .map((slot) => slot.id);
  }

  private isSlotUnavailableForRange(slot: Slot, range: [number, number]): boolean {
    const slotStart = this.timeToMinutes(slot.startTime);
    const slotEnd = this.timeToMinutes(slot.endTime);
    const [availableStart, availableEnd] = range;
    const isFullyInsideAvailability = slotStart >= availableStart && slotEnd <= availableEnd;
    return !isFullyInsideAvailability;
  }

  private normalizeRange(range: [number, number], min: number, max: number): [number, number] {
    const start = Math.max(min, Math.min(max, range[0]));
    const end = Math.max(min, Math.min(max, range[1]));
    return [Math.min(start, end), Math.max(start, end)];
  }

  private timeToMinutes(time: string): number {
    const [hours, minutes] = String(time ?? '00:00')
      .split(':')
      .map((value) => Number(value));
    return hours * 60 + minutes;
  }

  private formatMinutes(minutes: number): string {
    const clamped = Math.max(0, Math.floor(minutes));
    const h = Math.floor(clamped / 60)
      .toString()
      .padStart(2, '0');
    const m = (clamped % 60).toString().padStart(2, '0');
    return `${h}:${m}`;
  }

  private computeTextColorForBackground(backgroundColor: string): string {
    const normalized = String(backgroundColor ?? '').trim();
    const shortHexMatch = normalized.match(/^#([0-9a-fA-F]{3})$/);
    const fullHexMatch = normalized.match(/^#([0-9a-fA-F]{6})$/);

    let r = 226;
    let g = 232;
    let b = 240;

    if (shortHexMatch) {
      const hex = shortHexMatch[1];
      r = parseInt(`${hex[0]}${hex[0]}`, 16);
      g = parseInt(`${hex[1]}${hex[1]}`, 16);
      b = parseInt(`${hex[2]}${hex[2]}`, 16);
    } else if (fullHexMatch) {
      const hex = fullHexMatch[1];
      r = parseInt(hex.substring(0, 2), 16);
      g = parseInt(hex.substring(2, 4), 16);
      b = parseInt(hex.substring(4, 6), 16);
    }

    const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
    return luminance > 0.62 ? '#0F172A' : '#FFFFFF';
  }
}
