# AgriMarket — Project Notes

## Git commit policy (user requirement)

- Author name: `YEABSIRA GETACHEW ASEFA`
- Author email: `160854799+Yeabgethub@users.noreply.github.com`
- Do NOT add `Co-Authored-By: Devin` or any Devin co-author trailer.
- Do NOT add `Generated with Devin` attribution unless the user explicitly requests it.
- Before every commit, verify author/committer identity (`git log -1 --format=fuller`).
- Never rewrite history or force-push without explicit user approval.

## Repo layout

- `backend/` — Express + Prisma API (port 5000, `npm run dev`)
- `frontend/` — Next.js web dashboard
- `mobile/` — Expo React Native app (Expo Router, `src/app/`), API URL via `EXPO_PUBLIC_API_URL`

## Verification

- Backend/frontend: `npx tsc --noEmit`
- Mobile: `cd mobile && npx tsc --noEmit && npx expo lint`
