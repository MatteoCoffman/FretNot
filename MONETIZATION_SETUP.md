# FretNot Monetization Setup Guide (Milestone 1)

This guide covers the manual Firebase & Vercel setup steps required to activate Milestone 1 security, AI monthly quotas, Firestore rules, and Analytics on `https://fret-not.vercel.app`.

---

## Step 1: Generate a Firebase Service Account Key
1. Open Firebase Console → Project Settings → Service Accounts:
   `https://console.firebase.google.com/project/theorycoach-e003e/settings/serviceaccounts/adminsdk`
2. Click **Generate new private key** → confirm **Generate key**.
3. A `.json` file downloads to your Mac (keep this file private — **never commit it to Git**).
4. Open the downloaded `.json` file and copy its **entire contents** (from `{` to `}`).

---

## Step 2: Add Environment Variables in Vercel
1. Open your FretNot project in the Vercel Dashboard → **Settings** → **Environment Variables**.
2. Add the following variable:
   - **Key**: `FIREBASE_SERVICE_ACCOUNT_JSON`
   - **Value**: Paste the full JSON contents from Step 1 (either raw JSON or base64-encoded JSON works).
   - **Environments**: Check **Production**, **Preview**, and **Development**.
   - Click **Save**.
3. *(Optional, recommended)* Add:
   - **Key**: `CORS_ORIGIN`
   - **Value**: `https://fret-not.vercel.app` (if you later connect a custom domain like `https://fretnot.app`, set `https://fret-not.vercel.app,https://fretnot.app`).
   - **Environments**: **Production**.
   - Click **Save**.
4. Verify `GEMINI_API_KEY` is already set for Production.

---

## Step 3: Publish Hardened Firestore Security Rules
1. Open Firebase Console → Firestore Database → **Rules**:
   `https://console.firebase.google.com/project/theorycoach-e003e/firestore/rules`
2. Copy the entire contents of `firestore.rules` from this repository.
3. Paste it into the Firebase Rules editor, replacing the existing rules.
4. Click **Publish**.

What these rules enforce:
- Signed-in users can read/write only their own `songs`, `practiceSessions`, `quizProgress`, and `meta`.
- Users can **read** their own `billing/*` and `usage/*` docs, while **only** the Vercel backend (`firebase-admin`) can write them — preventing users from tampering with their Pro status or AI quota counter.
- Anyone can submit a validated entry to `feedback` (up to 2,000 chars), and nobody on the client can read other users' feedback.

---

## Step 4: Enable Vercel Web Analytics
1. In your Vercel project dashboard, open the **Analytics** tab in the top navigation bar.
2. Click **Enable** (free on Vercel Hobby/Pro tiers — the `<Analytics />` component is already wired in `src/main.tsx`).

---

## Step 5: Redeploy & Smoke Test
1. After adding `FIREBASE_SERVICE_ACCOUNT_JSON`, go to **Deployments** in Vercel → click the `•••` menu on the latest deployment → **Redeploy** (environment variables only apply to deployments built after they are added).
2. Smoke test on `https://fret-not.vercel.app`:
   - **Signed out**: Open AI Coach → click **Analyze My Practice** → Sign-In modal opens cleanly, and Offline Coach still returns a drill.
   - **Signed in**: Sign in with Google → AI Coach badge shows `5/5 free AI calls left` → run **Analyze My Practice** → badge decrements to `4/5 free AI calls left` and Firestore creates `users/{uid}/usage/YYYY-MM`.
   - **Footer**: Click **Terms**, **Privacy**, and **Send Feedback** → submit a test feedback item and confirm it appears in Firebase Console → Firestore → `feedback`.
