# Development documentation

## Shared TypeScript models

Persistent and reusable TypeScript models are now centralized under `shared/src/model`.

This folder is the source of truth for business contracts reused by:

- the Angular frontend
- the Cloud Functions backend

### Frontend organization

The Angular application now imports shared models directly with the `@shared/model/...` alias.

`frontend/src/app/model` is no longer used as an intermediate layer.
Frontend-only helpers or view models must stay in feature folders or services instead of recreating shared contracts locally.

### Functions organization

Cloud Functions import shared models directly from `shared/src/model`.

The backend source tree is now organized by business domain directly under `functions/src` instead of a catch-all `http/` folder.

Current conventions:

- `conference/` contains conference lifecycle, dashboard, and speaker-related handlers
- `integrations/` contains external system integrations such as Conference Hall and Voxxrin
- `person/` contains person-oriented handlers and persistence helpers
- `sponsor/` contains sponsor status, communication, and document endpoints
- `ticket/` contains ticket workflows and the BilletWeb integration
- `scheduler/` contains scheduled jobs
- `common/` contains shared low-level backend utilities

Each public Cloud Function must still be exposed from its own file, even when the implementation reuses shared helpers from the same domain.

Public HTTP APIs exposed through Firebase Hosting rewrites:

- `GET /api/sponsors` rewrites to the `listPublicSponsors` Cloud Function and returns confirmed sponsors for the current conference

Current-conference public APIs resolve the conference from `PlatformConfig.singleConferenceId` when single-conference mode is enabled. When no explicit current conference is configured, they fall back to the visible conference with the highest `edition`.

When the backend only needs a subset of a persisted entity, derive a backend-specific type from the shared contract with `Pick<>` or `Omit<>` instead of redefining the structure manually.

Example:

```ts
import type { Sponsor } from '../../../shared/src/model/sponsor.model';

export type SponsorRecord = Pick<Sponsor, 'status' | 'statusDate' | 'paymentStatus'>;
```

### Compilation impact

This repository currently uses a lightweight shared-source setup:

- `frontend/tsconfig.app.json` includes `../shared/src/**/*.ts`
- `frontend/tsconfig.app.json` sets `rootDir` to `..`, because the Angular
  compilation includes sources from both `frontend` and `shared`
- `frontend/tsconfig.json` defines the `@shared/*` path alias to `../shared/src/*`
- `functions/tsconfig.json` includes `../shared/src`
- there is no separate package build step for `shared`

Both applications therefore compile against the same TypeScript sources directly.

### Practical rules

- add or update shared business models in `shared/src/model`
- do not introduce new duplicated persistent-model definitions under `frontend` or `functions`
- keep UI-only helpers or view-models outside `shared` unless they are intentionally cross-runtime
- after changing a shared model, verify both `frontend` and `functions` still compile

### Functions logging and error responses

- unexpected failures return a generic `500` body (`error`, optional `code`) without the internal exception message; the message is logged server-side only. Business failures keep their explicit `HttpError` message and status
- never log raw Billetweb or Voxxrin URLs: credentials travel in the query string, use `redactUrlSecrets` (`functions/src/common/log-redaction.ts`)
- never log request or response bodies of external APIs, ticket documents, mail payloads or attachments: log ids, counts and statuses

## Local development

### Backend (Cloud Functions)
1. Install dependencies:
   ```sh
   cd functions
   npm install
   ```
2. To emulate locally:
   ```sh
   firebase emulators:start
   ```

### Mailjet configuration

The Mailjet integration uses a hybrid credential strategy:

- in deployed environments, credentials must come from Firebase Functions secrets
- in local development or emulator mode, credentials can come from environment variables

#### Local / emulator configuration

For local development, define these environment variables before starting the Functions emulator:

- `MAILJET_API_KEY`
- `MAILJET_SECRET_KEY`
- `ADMIN_BASE_URL`

PowerShell example:

```powershell
$env:MAILJET_API_KEY="your_mailjet_api_key"
$env:MAILJET_SECRET_KEY="your_mailjet_secret_key"
$env:ADMIN_BASE_URL="http://localhost:4200"
firebase emulators:start --only functions,firestore,storage
```

Bash example:

```bash
export MAILJET_API_KEY="your_mailjet_api_key"
export MAILJET_SECRET_KEY="your_mailjet_secret_key"
export ADMIN_BASE_URL="http://localhost:4200"
firebase emulators:start --only functions,firestore,storage
```

If these variables are missing locally, Mailjet-based sponsor actions will fail explicitly.

#### Production configuration

Production requires both Mailjet secrets and the public administration base URL.

Configure Mailjet credentials as Firebase Functions secrets with these exact names:

- `MAILJET_API_KEY`
- `MAILJET_SECRET_KEY`

Mailjet secret commands:

```sh
firebase functions:secrets:set MAILJET_API_KEY
firebase functions:secrets:set MAILJET_SECRET_KEY
```

Configure `ADMIN_BASE_URL` as a Firebase Functions environment variable:

- `ADMIN_BASE_URL`

`ADMIN_BASE_URL` is not secret. It must be stored in the Firebase dotenv file used by the Functions deployment. Firebase loads a project-specific file named `functions/.env.<project-id>` (or an alias-specific `.env.<alias>`). For the deployed project in this repository, the file is `functions/.env.conference-manager-007`.

PowerShell example:

```powershell
Set-Content -Path functions/.env.conference-manager-007 -Value 'ADMIN_BASE_URL=https://conf.snowcamp.io'
firebase use conference-manager-007
firebase deploy --only functions
```

Bash example:

```bash
printf 'ADMIN_BASE_URL=https://conf.snowcamp.io\n' > functions/.env.conference-manager-007
firebase use conference-manager-007
firebase deploy --only functions
```

Configure `FIREBASE_WEB_API_KEY` in the same dotenv file. It is the public Web API key of the Firebase project (the `apiKey` of the frontend Firebase config), used by `managePersonAccount` to resend a verification email through the Identity Toolkit API. It is not secret, but it is read server-side only: the function no longer accepts a key sent by the client. Without it, the `resendVerification` action fails with `500`.

```bash
printf 'ADMIN_BASE_URL=https://conf.snowcamp.io\nFIREBASE_WEB_API_KEY=<web-api-key>\n' > functions/.env.conference-manager-007
```

After setting or rotating the secrets, redeploy the Functions:

```sh
cd functions
npm run build
cd ..
firebase deploy --only functions
```

Notes:

- deployed Mailjet functions do not rely on plain environment variables
- local environment variables are only intended for local development and emulator usage
- never commit Mailjet credentials to the repository

### Firebase Storage (local)
Storage is now configured locally with:
- `storage.rules` for Storage security rules
- `firebase.json` with the `storage` section and the Storage emulator (`port: 9199`)

To start emulators including Storage:
```sh
firebase emulators:start --only functions,firestore,storage
```

To start only Storage:
```sh
firebase emulators:start --only storage
```

### Frontend (Angular)
1. Install dependencies:
   ```sh
   cd frontend
   npm install
   ```
   ```
2. Create `src/environments/environment.ts` and `src/environments/environment.prod.ts` with this template:
   ```ts
   export const environment = {
     production: false, // true in environment.prod.ts
     firebase: {
       apiKey: "YOUR_API_KEY",
       authDomain: "YOUR_PROJECT_ID.firebaseapp.com",
       projectId: "YOUR_PROJECT_ID",
       storageBucket: "YOUR_PROJECT_ID.firebasestorage.app",
       messagingSenderId: "YOUR_MESSAGING_SENDER_ID",
       appId: "YOUR_APP_ID",
       function_region: "us-central1"
     }
   };
   ```
   Don't add this file on Git project. They are ignored for security reasons.
3. Start the dev server:
   ```sh
   npm start
   ```
   The start script enables Angular file polling every second because the frontend
   imports TypeScript sources directly from `../shared/src`, which is outside the
   frontend project directory. This ensures changes to shared models trigger a
   rebuild and browser reload. If needed, polling can be adjusted temporarily with
   `ng serve --poll=<milliseconds>`.

### Local preview with emulators

The frontend can run fully locally against the Firestore and Auth emulators, with demo data, without access to the real Firebase project.

Design decision: emulator mode is opt-in through an optional `useEmulators: true` field in the gitignored `environment.ts` (read by `frontend/src/app/firebase-emulators.ts`). When enabled, `app.config.ts` connects Firestore, Auth and Functions to the local emulators and `functionBaseUrl` targets the Functions emulator. Existing `environment.ts` files without the field keep targeting the real project. The demo project id `demo-confhouse` is used so the Firebase CLI needs no login and never reaches real services.

Prerequisites: Java 25+ (required by `firebase-tools` 16) and the root dev dependencies (`npm install` at the repository root), which provide the Firebase CLI used by the root npm scripts.

1. Set `frontend/src/environments/environment.ts` to:
   ```ts
   export const environment = {
     production: false,
     useEmulators: true,
     firebase: {
       apiKey: "placeholder-api-key",
       authDomain: "demo-confhouse.firebaseapp.com",
       projectId: "demo-confhouse",
       storageBucket: "demo-confhouse.firebasestorage.app",
       messagingSenderId: "000000000000",
       appId: "1:000000000000:web:0000000000000000",
       function_region: "us-central1"
     }
   };
   ```
2. From the repository root, start the emulators (Firestore on 8080, Auth on 9099, UI on http://127.0.0.1:4000):
   ```sh
   npm run emulators
   ```
3. In another terminal, load the demo data (idempotent, can be re-run):
   ```sh
   npm run emulators:seed
   ```
   It creates the platform config, two conferences (`snowcamp-2027` with days, CFP dates and activities, `demo-2026`), and two verified accounts with password `password`:
   - `attendee@example.com`: attendee, sees the attendee activities on the conference page
   - `orga@example.com`: organizer of both conferences
4. Start the frontend with `npm start` in `frontend` and open http://localhost:4200.

Emulator data is in memory and lost when the emulators stop; re-run the seed after each restart. Cloud Functions are not started by `npm run emulators`; features calling HTTP functions (for example account creation through `createPerson`) need `firebase emulators:start --project demo-confhouse` with a built `functions` folder.

### Firestore security rules tests

`firestore.rules` is covered by tests in `tests/firestore-rules/`, run against the Firestore emulator with `@firebase/rules-unit-testing` and the Node test runner.

Design decision: the tests are plain ES modules at the repository root, next to `firestore.rules`, rather than in `functions/` or `frontend/`: the rules are a project-wide contract consumed by the frontend and bypassed by the functions (admin SDK). Each test seeds its own data with rules disabled; the emulator is cleared after each test.

From the repository root (same prerequisites as the emulator preview):
```sh
npm install
npm run test:rules
```

`test:rules` starts a Firestore emulator for the run only (`firebase emulators:exec`) and stops it afterwards.

## Deployment

1. Build the frontend:
   ```sh
   cd frontend
   ng build --configuration production
   ```
2. Deploy functions, hosting, Firestore rules/indexes and Storage rules:
   ```sh
   firebase deploy
   ```
   Before deploying Mailjet-enabled sponsor actions, make sure the `MAILJET_API_KEY` and `MAILJET_SECRET_KEY` Firebase secrets are configured.
3. Deploy only Storage rules (optional):
   ```sh
   firebase deploy --only storage
   ```
4. Deploy only the Voxxrin generation function (optional):
   ```sh
   firebase deploy --only functions:generateVoxxrinEventDescriptor
   ```

## Hosting access

### Snowcamp
- [https://conference-manager-007.web.app](https://conference-manager-007.web.app)
- https://conf.snowcamp.io
- Test env: https://app-demo.voxxr.in/events/snc27-test/schedule
