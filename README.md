# Wild Workspace

Wild Workspace is a personal planner Progressive Web App (PWA). The interface currently displays application version **v6.0**. It is hosted as a static site; there is no frontend build step.

## Application structure

- index.html — application shell, interface, event/task data model, local persistence, timezone conversion, cloud-sync client and Google Calendar UI.
- ai-mode.js — Gemini Assist client flow.
- ics-import.js — iCalendar (.ics) import.
- additive-json-import.js — additive JSON import.
- calendar-mobile-polish.js and calendar-week-number.js — calendar interaction and week-number enhancements.
- service-worker.js — offline support, asset precaching and application update lifecycle.
- supabase/functions/gemini-parse — server-side natural-language parsing through Gemini.
- supabase/functions/google-calendar-oauth — Google Calendar connection and token lifecycle.
- supabase/functions/google-calendar-sync — sends Planer events to the connected Google Calendar.

## Data and synchronization

The browser keeps a local workspace and synchronizes workspace data with Supabase for the signed-in account. The frontend does not contain service-role credentials or Gemini/Google secrets. Supabase Edge Functions validate the Planer bearer token before accessing privileged resources.

Google Calendar synchronization sends events from Planer to Google Calendar. Each event is synchronized using its own IANA timezone when that field is valid; the connection timezone is used only as a fallback for older records without an event timezone.

## Event timezone rules

- Every timed event stores its own IANA timezone, for example Europe/Helsinki or Asia/Yekaterinburg. It is independent of the device timezone.
- A one-time timed event represents an absolute instant. Changing the device timezone changes its displayed clock time, not the underlying instant or the event timezone.
- A recurring event preserves its wall-clock time in the event timezone. Its UTC instant therefore changes when that timezone enters or leaves daylight saving time.
- Calendar rendering converts the event instant into the current device timezone. The timezone selector in the event editor changes the event timezone itself.
- .ics import preserves a TZID value; a date-time ending in Z is UTC; a floating date-time without TZID is interpreted in the device timezone. .ics export writes each timed event with its TZID.
- All-day events are date-based and do not have a timed instant.
- Legacy events without a valid timeZone are normalized to the detected device timezone (UTC if the environment cannot determine one) and marked as locally changed so that the migration can synchronize.
- Gemini uses the device timezone only to resolve relative dates such as “tomorrow” while parsing a request. The saved event receives its timezone from the event editor.

## Development checks

Run from the repository root:

~~~sh
node tests/validate-app.cjs
node --check tests/timezone.test.cjs
node --check tests/ics-timezone.test.cjs
TZ=Asia/Yekaterinburg node tests/timezone.test.cjs
TZ=Asia/Yekaterinburg node tests/ics-timezone.test.cjs
deno check supabase/functions/gemini-parse/index.ts
deno check supabase/functions/google-calendar-oauth/index.ts
deno check supabase/functions/google-calendar-sync/index.ts
~~~

The GitHub Actions validation workflow runs these checks on relevant source changes. The validator also checks local-script SRI hashes, Content Security Policy hashes for inline scripts, JavaScript syntax, and the Service Worker precache list.

## PWA cache versioning

The app UI version (v6.0) and the Service Worker cache generation (v5.3.x) are separate identifiers. When changing a local script, update its URL revision and SRI hash in index.html, add the same versioned URL to service-worker.js, and bump the Service Worker cache generation.

## Supabase secrets

Configure secrets in the Supabase project; never commit their values:

- SUPABASE_URL and either SUPABASE_SERVICE_ROLE_KEY or SUPABASE_SECRET_KEYS (JSON containing a default key) for privileged backend access.
- GEMINI_API_KEY; optional GEMINI_MODEL for Gemini Assist.
- GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET for Google OAuth.
- GOOGLE_TOKEN_ENCRYPTION_KEY — base64-encoded 32-byte key used for AES-GCM encryption of Google refresh tokens.
