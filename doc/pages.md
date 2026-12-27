# Web Pages Documentation

This document describes the application pages, their navigation links, and their functional purpose.

## Pages and Navigation Diagram

```mermaid
flowchart TD
  HOME["/ (Home)"]
  LOGIN["/login"]
  SIGNUP["/signup"]
  PREF["/preference"]

  CONF_VIEW["/conference/:conferenceId"]
  CONF_CREATE["/conference/create"]
  CONF_MANAGE["/conference/:conferenceId/manage"]

  CFG_GEN["/conference/:conferenceId/config/general"]
  CFG_TYPES["/conference/:conferenceId/config/session-types"]
  CFG_TRACKS["/conference/:conferenceId/config/tracks"]
  CFG_ROOMS["/conference/:conferenceId/config/rooms"]
  CFG_PLAN["/conference/:conferenceId/config/planning-structure"]

  SESS_LIST["/conference/:conferenceId/sessions"]
  SESS_CREATE["/conference/:conferenceId/sessions/create"]
  SESS_EDIT["/conference/:conferenceId/sessions/:sessionId/edit"]
  SESS_IMPORT["/conference/:conferenceId/sessions/import"]
  SESS_ALLOC["/conference/:conferenceId/allocation"]

  SPEAK_LIST["/conference/:conferenceId/speakers"]
  SPEAK_CREATE["/conference/:conferenceId/speakers/create"]
  SPEAK_EDIT["/conference/:conferenceId/speakers/:conferenceSpeakerId"]

  ACT_CFG["/conference/:conferenceId/activities"]
  ACT_PART["/conference/:conferenceId/activity-participation"]
  ACT_PART_ONE["/conference/:conferenceId/activities/:activityId/participation"]
  ACT_ADMIN["/conference/:conferenceId/activities/:activityId/admin"]

  SP_CFG["/conference/:conferenceId/sponsors/config"]
  SP_MAN["/conference/:conferenceId/sponsors/manage"]
  SP_MAN_CREATE["/conference/:conferenceId/sponsors/manage/create"]
  SP_MAN_EDIT["/conference/:conferenceId/sponsors/manage/:sponsorId"]

  PUB["/conference/:conferenceId/publish"]
  PUB_VOX["/conference/:conferenceId/publish/voxxrin-config"]

  ADM_PERSONS["/admin/persons"]
  ADM_PLATFORM["/admin/platform-config"]

  HOME --> LOGIN
  HOME --> SIGNUP
  HOME --> CONF_CREATE
  HOME --> CONF_VIEW
  HOME --> CONF_MANAGE

  LOGIN --> HOME
  SIGNUP --> HOME
  HOME --> PREF

  CONF_VIEW --> CONF_MANAGE
  CONF_VIEW --> ACT_PART_ONE

  CONF_MANAGE --> CFG_GEN
  CONF_MANAGE --> CFG_TYPES
  CONF_MANAGE --> CFG_TRACKS
  CONF_MANAGE --> CFG_ROOMS
  CONF_MANAGE --> CFG_PLAN

  CONF_MANAGE --> SESS_IMPORT
  CONF_MANAGE --> SESS_ALLOC
  CONF_MANAGE --> SESS_LIST
  CONF_MANAGE --> SPEAK_LIST
  CONF_MANAGE --> PUB

  CONF_MANAGE --> ACT_CFG
  CONF_MANAGE --> ACT_PART
  CONF_MANAGE --> ACT_ADMIN

  CONF_MANAGE --> SP_CFG
  CONF_MANAGE --> SP_MAN
  SP_MAN --> SP_MAN_CREATE
  SP_MAN --> SP_MAN_EDIT
  SP_MAN_CREATE --> SP_MAN
  SP_MAN_EDIT --> SP_MAN

  SESS_LIST --> SESS_CREATE
  SESS_LIST --> SESS_EDIT
  SESS_CREATE --> SESS_LIST
  SESS_EDIT --> SESS_LIST

  SPEAK_LIST --> SPEAK_CREATE
  SPEAK_LIST --> SPEAK_EDIT
  SPEAK_CREATE --> SPEAK_LIST
  SPEAK_EDIT --> SPEAK_LIST

  ACT_PART --> ACT_PART_ONE
  ACT_ADMIN --> ACT_PART_ONE

  PUB --> PUB_VOX

  HOME --> ADM_PERSONS
  HOME --> ADM_PLATFORM
```

## Page-by-page Chapters

### 1. Home (`/`)
Purpose:
- Home page with the conference list.
- Main navigation entry point.

Layout:
- Full-bleed mountain background (`frontend/public/img/home-background.avif`, from snowcamp.io) with the photographer credit logo in the bottom-left corner.
- Title block and conference cards are translucent dark blocks, in a responsive grid (12 per page, paginated beyond).
- Card colors: name in yellow, dates in green, CFP dates in blue; thin light border, turning orange on hover. The list itself has no background so the photo shows between cards.

Visual identity (decision):
- The application look is aligned with snowcamp.io: Luciole font (`frontend/public/fonts`, CC-BY 4.0), palette exposed as `--sc-*` CSS variables in `frontend/src/styles.scss`, and PrimeNG `SnowcampPreset` (Aura with a `#544a78` primary palette) in `frontend/src/app/theme/snowcamp.preset.ts`.
- The top bar (main menu) uses the snowcamp.io purple (`--sc-main2`) with white text and orange hover; the conference title and organizer cog have independent hover states. The Conf House logo sits on a white chip because its roof is black. The logo (hidden in single-conference mode) sits on the left of the top bar and links to `/`, like the "Conf House" title. On mobile, the conference title is constrained to the available header width, aligned to the left and displayed with a reduced font size so it does not overlap the right-side controls.
- Branding is hardcoded (not configurable per platform or conference) to keep it simple; swapping it means changing these variables, the preset and the background image.

Access:
- Public.

Navigation:
- To `/conference/:conferenceId` for non-organizers.
- To `/conference/:conferenceId/manage` if the logged-in user is an organizer.
- To `/conference/create` if the user has conference creation rights.
- To `/login`, `/signup`, `/preference` via the main menu.

### 2. Signup (`/signup`)
Purpose:
- User account creation.

Access:
- Public.

Navigation:
- Redirects to `/` after successful signup.
- Can link to `/login` in the auth flow.

### 3. Login (`/login`)
Purpose:
- User authentication.

Access:
- Public.

Navigation:
- Redirects to target page (or `/`) after successful login.
- Link to `/signup`.

### 4. Preferences (`/preference`)
Purpose:
- User preferences management.

Access:
- Authenticated user.

Navigation:
- Accessible from the profile menu.

### 5. Conference View (`/conference/:conferenceId`)
Purpose:
- Public conference page (information, dates, external links).
- Shows available activities for signed-in users.

Layout:
- Description in a dark purple block, then a responsive grid of white tiles (icon, uppercase label, value) for dates, location, website and CFP (dates and link). Tiles are shown only when the data exists. Links display without protocol prefix and trailing slash (`snowcamp.io`).
- On screens narrower than 500 px, the activity list displays one activity per row, with its icon on the left and its label on the right. The conference information tiles also display one per row, with their icon on the left and their content on the right.

Access:
- Public.

Navigation:
- To `/conference/:conferenceId/manage` if user can manage the conference.
- To `/conference/:conferenceId/activities/:activityId/participation` for activity registration.

### 6. Conference Create (`/conference/create`)
Purpose:
- Create a new conference.

Access:
- Authenticated + `ConferenceCreateGuard`.

Navigation:
- After creation, redirects to `/conference/:conferenceId/config/general`.

### 7. Conference Manage (hub) (`/conference/:conferenceId/manage`)
Purpose:
- Organizer management dashboard.
- Central hub for configuration and operations.
- Below 500 px, the action bar items are displayed one below another and span the available width.

Access:
- Authenticated + organizer + valid conference context.

Navigation:
- Links to conference configuration, sessions, speakers, activities, sponsors, and publishing pages.

### 8. Conference Config General (`/conference/:conferenceId/config/general`)
Purpose:
- General conference settings.

Access:
- Authenticated + valid conference context.

Navigation:
- `ConferenceConfig` module tab: `general`.

### 9. Conference Config Session Types (`/conference/:conferenceId/config/session-types`)
Purpose:
- Session type management.

Access:
- Authenticated + valid conference context.

Navigation:
- `ConferenceConfig` module tab: `session-types`.

### 10. Conference Config Tracks (`/conference/:conferenceId/config/tracks`)
Purpose:
- Track management.

Access:
- Authenticated + valid conference context.

Navigation:
- `ConferenceConfig` module tab: `tracks`.

### 11. Conference Config Rooms (`/conference/:conferenceId/config/rooms`)
Purpose:
- Room management.

Access:
- Authenticated + valid conference context.

Navigation:
- `ConferenceConfig` module tab: `rooms`.

### 12. Conference Config Planning Structure (`/conference/:conferenceId/config/planning-structure`)
Purpose:
- Planning structure management (days, slots, constraints), including read-only overflow-room projections.

Access:
- Authenticated + valid conference context.

Navigation:
- `ConferenceConfig` module tab: `planning-structure`.

### 13. Sessions List (`/conference/:conferenceId/sessions`)
Purpose:
- Conference session list.
- The language filter lists the codes used by this conference’s sessions. A session matches if any of its languages is selected. Clearing the selection includes sessions without a language again. The filter combines with search and the other filters.
- Entry point for session creation/editing.

Access:
- Authenticated + organizer + valid conference context.

Navigation:
- To `/conference/:conferenceId/sessions/create`.
- To `/conference/:conferenceId/sessions/:sessionId/edit`.

### 14. Session Create (`/conference/:conferenceId/sessions/create`)
Purpose:
- Session creation form.
- Enter optional language codes separated by commas (e.g. `FR, EN`), with the primary language first.

Access:
- Authenticated + valid conference context.

Navigation:
- Returns to `/conference/:conferenceId/sessions` after save/cancel.

### 15. Session Edit (`/conference/:conferenceId/sessions/:sessionId/edit`)
Purpose:
- Existing session edit form.
- The language field shows the saved codes in order. Edit, reorder or clear them, then save.
- When a private feedback URL is available, a link below the form opens the session feedback in a new tab.

Access:
- Authenticated + valid conference context.

Navigation:
- Returns to `/conference/:conferenceId/sessions` after save/cancel.

### 16. Sessions Import (`/conference/:conferenceId/sessions/import`)
Purpose:
- Conference Hall session import.
- Import settings and execution.

Access:
- Authenticated + organizer + valid conference context.

Navigation:
- Usually opened from Manage.

### 17. Session Allocation (`/conference/:conferenceId/allocation`)
Purpose:
- Session planning/allocation across slots and rooms. Overflow rooms display the source-room slot and session as read-only copies.

Access:
- Authenticated + organizer + valid conference context.

Navigation:
- Usually opened from Manage.

### 18. Speakers List (`/conference/:conferenceId/speakers`)
Purpose:
- Conference speaker list with in-memory search and filters, including speakers without a session.
- The list displays 30 speakers per pagination page.

Access:
- Authenticated + organizer + valid conference context.

Navigation:
- To `/conference/:conferenceId/speakers/create`.
- To `/conference/:conferenceId/speakers/:conferenceSpeakerId`.

### 19. Speaker Create (`/conference/:conferenceId/speakers/create`)
Purpose:
- Create a conference speaker entry.

Access:
- Authenticated + organizer + valid conference context.

Navigation:
- Returns to `/conference/:conferenceId/speakers`.

### 20. Speaker Edit (`/conference/:conferenceId/speakers/:conferenceSpeakerId`)
Purpose:
- Edit conference speaker details (availability, linked sessions).

Access:
- Authenticated + organizer + valid conference context.

Navigation:
- Returns to `/conference/:conferenceId/speakers`.

### 21. Activities Config (`/conference/:conferenceId/activities`)
Purpose:
- Activities configuration (create, edit, settings).

Access:
- Authenticated + organizer + valid conference context.

Navigation:
- Opened from Manage.

### 22. Activity Participation (global) (`/conference/:conferenceId/activity-participation`)
Purpose:
- Aggregated participation view across conference activities.

Access:
- Authenticated + valid conference context.

Navigation:
- Can redirect to a specific activity (`.../activities/:activityId/participation`).

### 23. Activity Participation (single) (`/conference/:conferenceId/activities/:activityId/participation`)
Purpose:
- Register/view participation for one activity.

Access:
- Authenticated + valid conference context.

Navigation:
- Reachable from conference public view and activity admin pages.

### 24. Activity Admin (`/conference/:conferenceId/activities/:activityId/admin`)
Purpose:
- Advanced administration for one specific activity.

Access:
- Authenticated + organizer + valid conference context.

Navigation:
- To `.../activities/:activityId/participation` to inspect participation.

### 25. Sponsors Config (`/conference/:conferenceId/sponsors/config`)
Purpose:
- Sponsoring structure configuration (types, booth maps, etc.).
- Tabbed organizer screen with fixed `Campagne` and `Facturation` tabs, one dynamic tab per sponsor type, and a `+` tab used to create and activate a new sponsor type.

Access:
- Authenticated + organizer + valid conference context.

Navigation:
- Opened from Manage.

### 26. Sponsors Manage (`/conference/:conferenceId/sponsors/manage`)
Purpose:
- Operational sponsor management list.
- Displays the number of confirmed sponsors for each configured sponsor type above the list.
- Organizer actions include per-type booth auto-allocation for sponsor types configured with a non-manual booth allocation mode.

Access:
- Authenticated + organizer + valid conference context.

Navigation:
- Opened from Manage.
- To `/conference/:conferenceId/sponsors/manage/create` to create a sponsor.
- To `/conference/:conferenceId/sponsors/manage/:sponsorId` to edit a sponsor.

### 27. Sponsor Create (`/conference/:conferenceId/sponsors/manage/create`)
Purpose:
- Full-page sponsor creation form for organizers.

Access:
- Authenticated + organizer + valid conference context.

Navigation:
- Returns to `/conference/:conferenceId/sponsors/manage` after save or cancel.

### 28. Sponsor Edit (`/conference/:conferenceId/sponsors/manage/:sponsorId`)
Purpose:
- Full-page sponsor editing and operational actions for one sponsor.
- Includes a ticket tab dedicated to sponsor participant tickets managed through BilletWeb.

Access:
- Authenticated + organizer + valid conference context.

Navigation:
- Returns to `/conference/:conferenceId/sponsors/manage` after save, delete, or cancel.

Ticket tab behavior:
- The whole tab stays disabled while `Sponsor.status` is not `CONFIRMED`.
- When enabled, the page synchronizes `Sponsor.participantTicketIds` with the selected sponsor type quota by creating missing persistent ticket slots and preserving any surplus slots.
- The tab displays one ticket card per persisted `ParticipantBilletWebTicket`; there is no manual add or delete slot action.
- Each card exposes organizer editing for participant name, first name, email, and mapped custom fields, while BilletWeb ids, links, and ticket status remain read-only feedback fields.
- The primary action creates the BilletWeb ticket when the slot is still `NON_EXISTING`, or updates it otherwise.
- The delete action is available only for tickets currently in `CREATED` status and keeps the slot for future reuse after BilletWeb deletion.
- A dedicated organizer action can request BilletWeb to send or resend the ticket email for a created ticket.
- BilletWeb configuration is read using both the `conferenceId` field and the legacy convention where the document ID is the conference ID, so existing conferences remain usable.
- If no BilletWeb configuration exists, the BilletWeb ticket tab is hidden and no synchronization request is made.

### Sponsor Self-service Application (`/conference/:conferenceId/sponsor-application`)
Purpose:
- Sponsor self-service creation and update of the sponsor record.
- Sponsor self-service download of already sent official documents.
- Sponsor self-service administration of already prepared sponsor tickets.

Access:
- Authenticated + valid conference context.
- Ticket actions are authorized only for users listed in `Sponsor.adminEmails` or conference organizers.

Ticket tab behavior:
- The tab stays informational while the sponsor is not `CONFIRMED`.
- When `Sponsor.participantTicketIds` is empty, the tab explains that ticket configuration is not yet available because organizers have not prepared the ticket slots.
- The page never synchronizes ticket slots and never creates missing `ParticipantBilletWebTicket` documents.
- When ticket slots exist, the tab displays one card per persisted sponsor ticket with participant identity, mapped custom fields, BilletWeb status, and useful links, without exposing technical identifiers such as `personId` or BilletWeb internal/external ticket ids.
- Sponsor users can create, update, delete, and resend only their own sponsor tickets.
- When `Conference.sponsoring.ticketEndDate` is configured and passed, ticket cards remain visible but sponsor-side ticket actions become read-only.

### 29. Publish (`/conference/:conferenceId/publish`)
Purpose:
- Publishing hub.
- Voxxrin JSON export.
- Planning PDF exports (all days, per day, per room).

Access:
- Authenticated + organizer + valid conference context.

Navigation:
- To `/conference/:conferenceId/publish/voxxrin-config`.

### 30. Voxxrin Config (`/conference/:conferenceId/publish/voxxrin-config`)
Purpose:
- Detailed Voxxrin publishing configuration.

Access:
- Authenticated + organizer + valid conference context.

Navigation:
- Accessible from Publish page.

### 31. Admin Persons (`/admin/persons`)
Purpose:
- Global person administration.

Access:
- `AdminGuard`.

Navigation:
- Accessible from admin menu.

### 32. Admin Platform Config (`/admin/platform-config`)
Purpose:
- Global platform settings administration.

Access:
- `AdminGuard`.

Navigation:
- Accessible from admin menu.

## Access Notes (guards)

- `AuthGuard`: requires an authenticated user.
- `ConferenceManageContextGuard`: requires a valid conference context.
- `ConferenceOrganizerGuard`: requires organizer rights for the conference.
- `ConferenceCreateGuard`: requires conference creation rights.
- `AdminGuard`: requires platform admin rights.
