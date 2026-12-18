# AgriMarket Mobile — Google Sign-In Setup

How Google OAuth works in the Expo app, what must be configured in Google Cloud
Console, and how to test in Expo Go and standalone builds.

## Architecture

Google **Web** OAuth clients reject custom-scheme redirect URIs
(`agrimarket://`, `exp://`) — that was the cause of
*"Custom scheme URIs are not allowed for 'WEB' client type"* (Error 400).

The app therefore never sends its own scheme to Google:

```
App ──opens browser──> accounts.google.com/o/oauth2/v2/auth
                          redirect_uri = EXPO_PUBLIC_GOOGLE_REDIRECT_URI
                              │
                              ▼
              Backend GET /api/auth/google/mobile-callback
              (validates state payload, 302-redirects)
                              │
                              ▼
        agrimarket://auth/google?code=...&state=...   (or exp://... in Expo Go)
                              │
                              ▼
        App POST /api/auth/google { credential: code, redirectUri }
              → backend exchanges code, verifies id_token
                (signature, issuer, expiry, audience = GOOGLE_CLIENT_ID)
              → normal AgriMarket JWT session
```

- The `state` parameter is a JSON payload `{ n: nonce, r: returnUrl }` created by
  the app. The backend only uses `r` as the bounce target (allow-listed to
  `agrimarket:`, `exp:`, and localhost http(s)) and echoes `state` back; the app
  verifies the full string for CSRF protection.
- Authorization codes are single-use. If the backend reports
  `REQUIRES_LINK_VERIFICATION` (409), it now also returns `linkCredential` — the
  verified Google **ID token** — so the app can complete the password-verified
  account-linking flow via `POST /api/auth/google/link`.
- No token verification is weakened: the backend still verifies the ID token
  server-side. `GOOGLE_CLIENT_SECRET` stays on the backend only.

## Environment variables (`mobile/.env`)

| Variable | Required | Purpose |
| --- | --- | --- |
| `EXPO_PUBLIC_API_URL` | yes | Backend origin (LAN IP for physical devices). |
| `EXPO_PUBLIC_GOOGLE_CLIENT_ID` | yes | Google Cloud **Web application** client ID. Must equal backend `GOOGLE_CLIENT_ID`. |
| `EXPO_PUBLIC_GOOGLE_REDIRECT_URI` | native only | `https://<backend>/api/auth/google/mobile-callback`, registered on the Web client. |
| `EXPO_PUBLIC_GOOGLE_ANDROID_CLIENT_ID` | optional | Only for a future native Google Sign-In SDK; unused by the current flow. |
| `EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID` | optional | Same as above. |

Backend `.env` (repo root): `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` (already
used by the existing web + mobile Google auth).

## Google Cloud Console checklist

1. **APIs & Services → OAuth consent screen** — configure (External is fine;
   add test users while the app is in "Testing" mode).
2. **Credentials → Create OAuth client ID → Web application**.
3. Under **Authorized redirect URIs**, add exactly:
   `https://<your-backend-domain>/api/auth/google/mobile-callback`
   e.g. `https://agricultural-marketplace-hthx.onrender.com/api/auth/google/mobile-callback`
4. Copy the client ID into both root `.env` (`GOOGLE_CLIENT_ID`) and
   `mobile/.env` (`EXPO_PUBLIC_GOOGLE_CLIENT_ID`), and set
   `EXPO_PUBLIC_GOOGLE_REDIRECT_URI` to the same callback URL.
5. JavaScript origins are **not** required for the app flow.

> Expo Go tip: `EXPO_PUBLIC_GOOGLE_REDIRECT_URI` can point at the deployed
> backend even while `EXPO_PUBLIC_API_URL` targets your local machine — Google
> only checks that `redirect_uri` matches a registered URI; the authorization
> code is exchanged by whichever backend the app calls.

## Platform notes

- **Expo Go**: return URL is `exp://<dev-machine>:<port>/--/auth/google`,
  generated at runtime — no extra config needed.
- **Android standalone/dev build**: `app.json` registers an `agrimarket://`
  intent filter so the deep link reopens the app.
- **iOS**: the `agrimarket` scheme is registered automatically from
  `expo.scheme`.
- **Web build**: uses the existing `expo-auth-session` ID-token flow
  (`WebGoogleButton`) — unchanged.

## Testing

1. `cd backend && npm run dev` (port 5000)
2. `cd mobile && npx expo start -c` (restart after `.env` changes)
3. Scan QR with Expo Go → Login → **Continue with Google** → pick account.
4. Expected: browser opens Google → returns to app → signed in.
   Errors are mapped to readable messages (`redirect_uri_mismatch`,
   `invalid_client`, `invalid_request`, `DEVELOPER_ERROR`, cancellation).

## Known limitations

- Requires the backend callback URL to be publicly reachable **by the device
  browser** only at the Google redirect step — the code exchange happens
  app → `EXPO_PUBLIC_API_URL`, so local backends still work.
- If the app is killed between Google redirect and deep-link return, the
  in-memory `state` is lost and sign-in must be retried.
- Not yet verified on a physical device — validate on Expo Go and a dev build
  before release.
