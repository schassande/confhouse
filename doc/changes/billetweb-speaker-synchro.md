# BilletWeb Speaker Ticket Synchronization

Last updated: 2026-12-01

## Objective

Synchronize existing BilletWeb speaker tickets with ConfHouse before creating new speaker tickets. This addresses the case where a bulk creation operation created tickets in BilletWeb but failed to persist the corresponding ticket references in ConfHouse because of a BilletWeb API rate-limit error.

## Scope

### In scope

- Add a `Synchronization` action to the conference speaker management page.
- Retrieve existing BilletWeb attendee/ticket records for the configured event and speaker ticket type through a server-side function.
- Match speakers without a local ticket reference against the retrieved BilletWeb records using the speaker email.
- Automatically link a speaker when exactly one BilletWeb ticket matches.
- Ask the organizer to choose a ticket when several BilletWeb tickets match one speaker.

### Out of scope

- Creating a new BilletWeb ticket as part of synchronization.
- Synchronizing ticket types other than the selected speaker ticket type unless the reusable server contract explicitly supports them.
- Direct browser-to-BilletWeb API calls.
- To be clarified: deletion, merging, or correction of tickets that are already linked in ConfHouse.

## Functional requirements

1. The speaker management page shall provide a `Synchronization` button.
2. The synchronization action shall call BilletWeb `GET /api/event/{id}/attendees` for the event configured by `BilletwebConfig.eventId`.
3. Synchronization shall consider speakers who do not currently have a local `ConferenceSpeaker.ticketId` reference.
4. The BilletWeb request shall pass `BilletwebConfig.ticketTypes.speaker.ticketTypeId` as the API `ticket` query parameter. Ticket-type filtering shall therefore be performed by BilletWeb, not by ConfHouse after retrieval.
5. If exactly one ticket matches a speaker, the system shall create or reuse the local `ParticipantBilletWebTicket` document and link it through `ConferenceSpeaker.ticketId` without creating a new BilletWeb ticket.
6. If multiple tickets match a speaker, the system shall display a selection dialog for that speaker.
7. The selection dialog shall display the speaker first name, last name, and email, and provide one radio-button option per matching BilletWeb ticket identifier.
8. The organizer shall be able to confirm the selected ticket and persist the association.
9. When no BilletWeb ticket matches a speaker, the system shall leave the speaker unchanged and keep it eligible for the existing ticket-creation workflow.
10. When several speakers require manual selection, the system shall display one dialog per speaker sequentially and continue until all such speakers have been processed or explicitly skipped.

## Business rules

- Synchronization must run before bulk speaker-ticket creation when the organizer wants to recover tickets already created in BilletWeb.
- A local ticket reference is considered present when `ConferenceSpeaker.ticketId` references a persisted `ParticipantBilletWebTicket`.
- Synchronization must never create a new BilletWeb ticket.
- A ticket may be linked automatically only when the email match produces exactly one candidate.
- A multiple-match result requires an explicit organizer choice.
- BilletWeb performs ticket-type filtering through the `ticket` query parameter; ConfHouse must not reimplement that filter locally.
- The synchronization request shall use BilletWeb's default active-ticket behavior and shall not request disabled, refunded, or cancelled tickets.
- Email matching shall trim leading/trailing whitespace and be case-insensitive. No advanced normalization of accents or special characters is required.
- The synchronization event is the event identified by the existing `BilletwebConfig.eventId` configuration.

## User interface and workflow

### Speaker management page

- Add a `Synchronization` button to the existing speaker management actions.
- Show a progress/loading state while attendee data is being retrieved and local matches are being processed.
- Display the number of automatically linked tickets and unresolved speakers after synchronization.
- The action shall follow the existing speaker-management action conventions and be enabled only when the required BilletWeb configuration is available.

### Multiple-match selection dialog

- Display the speaker's first name, last name, and email.
- Display one radio-button choice for each matching BilletWeb ticket.
- Display the BilletWeb ticket identifier in each choice.
- Persist the selected association only after the organizer confirms.
- The dialog shall handle one speaker at a time in a sequential queue.
- Cancel, skip, and close behavior remains an open non-blocking UX decision; the implementation shall not persist an association unless the organizer confirms a choice.

## Data model and persistence

- Reuse `ConferenceSpeaker.ticketId` as the local association to a `ParticipantBilletWebTicket` document.
- Reuse the existing `ParticipantBilletWebTicket` model and persist the BilletWeb identifiers and metadata available from the attendee response.
- The synchronization flow shall not introduce a second ticket collection or a duplicate speaker-ticket reference field.
- If a matching BilletWeb ticket has no local `ParticipantBilletWebTicket` document, the synchronization shall create the local document from the BilletWeb attendee data and link it to the speaker.
- BilletWeb tickets that have no matching speaker email remain orphan tickets and shall be displayed in a copyable text area so the organizer can manage them directly in BilletWeb.
- Reuse the existing server-side ticket persistence helper where its ownership and authorization contract matches this synchronization flow.

## Errors, validation, and permissions

- The BilletWeb API call shall be performed by a server-side function.
- The server-side function shall receive the BilletWeb ticket type as an input so that the contract can be reused for other ticket categories.
- The server-side function shall enforce the existing conference-organizer authorization boundary.
- BilletWeb API failures shall be reported to the organizer and shall not create misleading local associations.
- Rate-limit responses and incomplete attendee records shall be reported without creating a local association; exact retry and presentation behavior remains open.
- The frontend owns the speaker matching workflow and requests local ticket creation/linking; BilletWeb attendee retrieval and `ParticipantBilletWebTicket` persistence are performed by server-side code.

## Compatibility and migration

- Existing speakers without `ConferenceSpeaker.ticketId` remain valid and are the primary synchronization candidates.
- Existing linked tickets must not be modified implicitly by synchronization unless explicitly specified.
- Existing bulk ticket creation must remain available after synchronization.
- No data migration is expected if the existing `ConferenceSpeaker.ticketId` and `ParticipantBilletWebTicket` contracts are reused.
- A speaker without a local `ConferenceSpeaker.ticketId` is eligible for synchronization even when the matching BilletWeb ticket has no local ticket document yet; synchronization creates or reuses that document and links it.

## Technical specifications

- Extend the existing server-side BilletWeb proxy or add a dedicated server function for the BilletWeb attendees endpoint.
- Use the configured BilletWeb credentials and the event identifier stored in `BilletwebConfig.eventId`.
- Call `GET https://www.billetweb.fr/api/event/{id}/attendees` with the `ticket` query parameter set to `BilletwebConfig.ticketTypes.speaker.ticketTypeId`.
- Keep the BilletWeb Swagger/OpenAPI reference in the implementation documentation: `https://www.billetweb.fr/bo/api.php#/G%C3%A9n%C3%A9ral/get_api_event__id__attendees`.
- Expose the retrieval through the organizer-authorized `synchronizeSpeakerTickets` server function. The function loads the configured event and credentials server-side and accepts the ticket type identifier in its request.
- Reuse the normalized `BilletwebAttendee` contract where possible. The current backend contract exposes internal and external ticket identifiers, ticket type, participant email/name, order data, and ticket management/download URLs; these fields are mapped into the existing `ParticipantBilletWebTicket` document.
- The synchronization shall use only the first BilletWeb response. Pagination with `sort=asc`, `last_update`, and `last_id` is out of scope; if more than 25,000 tickets exist, later tickets are not synchronized by this action.
- Reuse the existing frontend route and component at `frontend/src/app/pages/conference/conference-speakers`.
- Build the speaker email index from the `Person` documents referenced by the loaded `ConferenceSpeaker.personId` values; do not filter the page's persons through `speaker.submittedConferenceIds`.
- Add an organizer-authorized server action that creates or reuses a `ParticipantBilletWebTicket` from one existing BilletWeb attendee and atomically links it to the `ConferenceSpeaker`.
- Reuse the existing `ConferenceSpeakerService` to request that server action. The frontend shall not write `ParticipantBilletWebTicket` documents directly because Firestore rules deny that write.
- Add typed request/response contracts, JSDoc, translations, and tests for the synchronization workflow.

## Acceptance criteria

- An organizer can start synchronization from the conference speaker management page.
- Existing BilletWeb speaker tickets are retrieved through server-side code.
- A speaker with exactly one matching ticket is linked to a local `ParticipantBilletWebTicket`; if the local document is missing, it is created from the BilletWeb attendee data.
- A speaker with multiple matching tickets receives a choice dialog showing the required identity and ticket information.
- The organizer can confirm a selected ticket and the local speaker-ticket association is persisted.
- Speakers with no match remain available for the existing ticket-creation workflow.
- BilletWeb failures are visible to the organizer and do not produce false local associations.
- Orphan BilletWeb ticket identifiers are displayed at the end of synchronization and can be copied by the organizer.
- Existing linked speaker tickets and existing bulk creation behavior remain unaffected.
- Malformed records, rate limits, cancellation, and partial failures shall not create false local associations; detailed feedback behavior remains open.

### List of new tests

- Server tests for authorization, BilletWeb attendee retrieval, ticket-type filtering, and API failures.
- Frontend tests for synchronization triggering, loading state, exact-one matching, multiple-match selection, and persistence.
- Matching tests for email normalization and malformed/missing attendee data.
- Regression tests proving that already linked speakers are not changed, missing local tickets are reconstructed, and synchronization does not create new BilletWeb tickets.
- Add regression coverage for rate-limit and partial-failure handling once the final feedback behavior is selected.

## Open decisions

- Cancel, skip, and close behavior for the sequential multiple-match dialogs.
- Exact retry and user-feedback behavior for BilletWeb rate limits and partial failures.
- Exact presentation of malformed attendee records that lack an email or ticket identifier.

## Spec analysis

### Readiness

Ready for implementation, with the non-blocking UX and error-handling decisions listed under `Open decisions`.

### Verified impacts

| Area | Evidence | Expected impact |
|---|---|---|
| Speaker UI | `frontend/src/app/pages/conference/conference-speakers/conference-speakers.ts` | Add synchronization action, state, dialogs, and feedback. |
| Speaker persistence | `ConferenceSpeaker.ticketId` and `ParticipantBilletWebTicket` | Reuse existing local association and ticket data. |
| BilletWeb backend | `functions/src/ticket/billetweb/client.ts`, `functions/src/ticket/billetweb/fetch.ts` | Add or extend a server-side attendees retrieval contract using `/api/event/{id}/attendees?ticket=...`; the current proxy uses a different ticket-list endpoint. |
| Shared attendee contract | `functions/src/ticket/common/types.ts` (`BilletwebAttendee`) | Reuse or extend normalized attendee fields. |
| Authorization | Existing organizer checks in BilletWeb functions | Preserve organizer-only access. |
| Documentation | `doc/datamodel.md` and BilletWeb change documentation | Review after the final persistence and workflow decisions. |

### Remaining assumptions

- The existing BilletWeb configuration already identifies the event and speaker ticket type.
- The existing ticket model contains all fields required to reconstruct a local ticket from the normalized attendee response.
- BilletWeb's `ticket` query parameter accepts the configured speaker ticket type identifier.

### Recommended implementation breakdown

1. Implement and test the server-side attendee retrieval contract using the configured event and API `ticket` parameter.
2. Implement email matching, local ticket reconstruction/linking, orphan reporting, and sequential multiple-match selection in the speaker UI and server action.
3. Keep unmatched speakers eligible for the existing ticket-creation workflow.
4. Update documentation and run regression tests for speaker ticket creation.

### Recommended checks

- Verify no new BilletWeb tickets are created by synchronization.
- Verify an API rate-limit or partial failure cannot create a false local association.
- Verify already linked speakers are not modified.
- Verify multiple matches require explicit organizer selection.
- Verify the follow-up bulk creation action only targets speakers still without a local ticket.
