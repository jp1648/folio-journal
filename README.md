# Folio

Write in the iOS/Android app. Share a read-only journal at `/@handle`, or link to a single public entry. There is no directory, search, social graph, web editor, or index of profiles. The root URL intentionally returns 404.

- **mobile/** — Expo Router, TypeScript, native sign-in, SecureStore credentials, local drafts and notifications.
- **api/** — FastAPI + SQLAlchemy, Alembic migrations, Postgres, private S3 photos, Jinja/Markdown public pages and Open Graph tags.
- **compose.yaml** — local Postgres, API, MinIO, a private bucket initializer and Mailpit. Not a production deployment.

## Run locally

Use Docker with Compose v2, OpenSSL, Node 22.18+ and the iOS or Android development toolchain. From the repository root:

```sh
# First setup only. Don't overwrite an existing .env.
if [ ! -f api/.env ]; then
  sed "s/^JWT_SECRET=.*/JWT_SECRET=$(openssl rand -hex 32)/" api/.env.example > api/.env
fi
docker compose up --build -d
docker compose logs -f api
# After "Application startup complete", Ctrl+C stops following logs.
docker compose exec api python seed.py
```

Open [Maya’s journal](http://localhost:8000/@maya) and [the local inbox](http://localhost:8025). The seed creates 12 public entries and one private entry. Re-running it skips an existing `@maya`. To see the owner view, sign in with **maya@example.org** in the app. Use a different email to try onboarding. Mailpit captures messages locally; click the magic link on your device or paste the code from the email. The link and code are the same single-use credential, valid for 15 minutes.

```sh
cd mobile
cp .env.example .env    # first setup only
npm ci
npm run ios             # macOS + Xcode; or npm run android with an emulator
# Subsequent runs with a development build installed:
npm start -- --dev-client
```

Use a **native development build**, not Expo Go. The custom URL scheme is `foliojournal://signin`. On iOS the Apple capability may require a provisioned development team. For Android set both the API and upload hosts as described below before starting. Rebuild after changing native plugins or OAuth URL schemes.

| Client | mobile/.env: EXPO_PUBLIC_API_URL | api/.env: S3_UPLOAD_ENDPOINT |
| --- | --- | --- |
| iOS simulator | http://localhost:8000 | http://localhost:9000 |
| Android emulator | http://10.0.2.2:8000 | http://10.0.2.2:9000 |
| Physical phone | reachable API origin | reachable MinIO origin |

Set `PUBLIC_URL` in `api/.env` to the browser-reachable API origin, without a trailing slash. It is used in shared links and Open Graph previews. The upload origin must be reachable **as signed**. Compose overrides the internal DB, mail and S3 connections; it uses `storage:9000` internally. After editing API settings, run `docker compose up -d --force-recreate api`. Only loopback ports are exposed by default. Prefer HTTPS tunnels for a phone; for trusted LAN development only, set `BIND_IP` to the computer's LAN IP before running Compose. Use sample data only. Stop with `docker compose down`; the named volumes persist.

### Providers and hosted services

- **Apple (iOS):** enable Sign in with Apple for your app identifier and provisioning profile. Use that bundle ID in `mobile/app.config.ts` and `APPLE_CLIENT_ID` on the API.
- **Google (iOS and Android):** create a Web OAuth client. Set its ID in both `GOOGLE_CLIENT_ID` on the API and `EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID` in mobile. Register the Android package and signing SHA-1 and/or the iOS bundle identifier. Set `EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID` for iOS. The config plugin derives the reversed scheme. See [Expo’s native integration guide](https://docs.expo.dev/guides/google-authentication/) and [ID-token verification](https://developers.google.com/identity/sign-in/web/backend-auth).
- Provider ID tokens are checked against the provider's signing keys, issuer, audience and expiry. Identities are keyed by provider and subject, **not merged by matching email**. Return with the same method. Unconfigured social providers are unavailable; local email does not need provider credentials.
- For hosted use, run the API outside the local Compose overrides. Use HTTPS, a private Postgres database, a new strong `JWT_SECRET`, authenticated SMTP with STARTTLS (`SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD`, `SMTP_TLS=true`, `MAIL_FROM`), and a private S3 bucket. Set `S3_BUCKET`, `S3_REGION` and optionally `S3_ENDPOINT`, `S3_UPLOAD_ENDPOINT`, `S3_KEY`, `S3_SECRET`. Omit endpoints for AWS defaults and keys for role credentials. Never put secrets in EXPO_PUBLIC variables.
- Before production, replace development credentials, configure rate limits at the ingress, use verified app/universal links instead of relying on a custom scheme, and set an expiry rule for `incoming/` (e.g. one day). Do not cache private responses or expose the bucket. Restrict access to logs, backups and the SMTP inbox. Do not run the seed on a live service.

## API contract

JSON requests and responses under `/v1`. Owner routes require `Authorization: Bearer <access_token>`. Access tokens last 15 minutes; rotating refresh tokens last 30 days. Logout revokes the session, including its access tokens.

| Method | Path | Behavior |
| --- | --- | --- |
| POST | /v1/auth/apple, /v1/auth/google | `{token}` → access/refresh pair |
| POST | /v1/auth/magic/request, /v1/auth/magic/verify | `{email}` → 202; `{token}` → pair |
| POST | /v1/auth/refresh, /v1/auth/logout | `{refresh_token}` → new pair; logout uses access token |
| GET, PATCH, DELETE | /v1/me | Owner stats, profile/settings and account removal |
| GET, POST | /v1/entries | `?page=1` → items + has_more; create with title, Markdown body, is_public, photo_urls |
| GET, PATCH, DELETE | /v1/entries/{id} | Owner only; patch individual fields, including visibility |
| POST | /v1/uploads | `{size}` in bytes → upload_url and url. PUT the JPEG with Content-Type image/jpeg and the exact length within 5 minutes. Attach url once. |
| GET | /media/{id} | Permission-checked JPEG, never a long-lived bucket URL |
| GET | /@handle, /@handle/{id} | Public-only HTML, newest first, 10 entries per page |

First sign-in creates an incomplete user. PATCH `/v1/me` with `handle`, `display_name`, IANA `timezone` and nullable `reminder_time` (HH:MM). Handles are permanent, lowercase, unique and 3–24 letters, digits or underscores. Profile photo fields are `avatar_url` and `banner_url`. The migration in `api/migrations/versions` defines users, entries, ordered entry_photos, identities, sessions, hashed magic_links and uploads, with cascading owner deletion.

### Privacy and habit rules

- Entries default to private. Public queries filter **both** owner and visibility before pagination, rendering or generating metadata. Private and missing entries return 404 even when the owner opens a web link. Noindex discourages indexing; public handles are guessable, not passwords.
- Up to four JPEGs per entry, 10 MB each. The API verifies ownership and decodes and re-encodes staged images without EXIF before attachment. Revoking visibility also revokes public access to photo URLs. Previously downloaded copies and third-party link previews cannot be recalled. Removed attachments become unreachable; their private objects remain until account deletion unless independently cleaned up.
- Autosave stores drafts per user and entry in app-local AsyncStorage with local photo files. This is not end-to-end encryption or cross-device draft sync. Reopen compose/edit to recover a draft; explicit Save or Publish commits it. Signing out retains local drafts for that account. Account deletion removes that device's drafts and server data.
- Streaks count distinct local calendar days, starting today or yesterday until today ends. Home counts all entries; public counts and streaks use public entries only. Timezone follows the device. A save cancels today's reminder when an entry exists today. The app schedules a rolling 45-day window of one-shot notifications, refreshed on app open, foreground, saves and settings changes. After 45 days without opening the app, reminders pause. Writes on another device take effect on the next refresh.

## Verification and local development

```sh
docker compose exec api python -m pytest -q
docker compose exec api alembic check
cd mobile
npm run typecheck
TZ=America/New_York npm test
npx expo export --platform ios --platform android
```

API tests run migrations in a random schema, dropped afterward. Use a development database with CREATE SCHEMA permission. The tests exercise real JWT signing and verification with temporary keys, mail delivery and S3 test doubles, session rotation and revocation, account isolation, private photo access, public pagination, HTML escaping, Markdown, and DST boundaries.

For Python-only development with the Compose backing services, prepare `api/.env` as above, then:

```sh
docker compose up -d db mail storage bucket
cd api
python3.12 -m venv .venv
. .venv/bin/activate
pip install -r requirements.txt
alembic upgrade head
python seed.py
uvicorn app.main:app --reload
```

The demo journal is fictional. Sample photos are from [Unsplash](https://unsplash.com/license); filenames in `api/seed_photos` correspond to the source IDs at `https://images.unsplash.com/photo-<id>`. No third-party image requests are made by readers.

## Public page previews

<img src="docs/profile.jpeg" alt="A public journal profile on a phone" width="320"> <img src="docs/entry-dark.jpeg" alt="Single entry in dark mode" width="320">

## Private Vercel demo

Use the GitHub integration with project root `api`, the FastAPI preset, and `main` as the tracked branch. Keep Vercel Authentication on (Standard Protection), system environment variables enabled, and automatic assignment of production domains off. The branch filter in `api/vercel.json` limits builds to pushes to `main`. Use the generated deployment or Git branch URL, not a production domain.

When `VERCEL=1`, the server serves only the fictional public journal, not the mobile backend. It accepts only generated deployment/branch hosts and rejects the production alias. Vercel Authentication is the access control; the host check is an additional precaution. Demo rows are created in temporary SQLite storage on cold start from the public seed posts, with stable entry links. No Postgres, SMTP, S3 or provider credentials are needed or used. The Docker setup continues to serve the full API.
