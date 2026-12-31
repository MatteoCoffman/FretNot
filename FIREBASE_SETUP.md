# Firebase Auth & Private Song Storage Setup (Spark Free Plan)

FretNot works **without logging in** (all 10 built-in songs and all 5 tools are immediately available to guests). Logging in is completely optional and unlocks private `.mid` / `.musicxml` song uploads scoped strictly to each user's account.

When Firebase environment variables are not set, FretNot automatically uses **Local Account Mode** (per-user IndexedDB isolation in the current browser). To enable **cloud accounts + social sign-in + cross-device private uploads** on Firebase's free Spark plan (no credit card, never pauses):

## 1. Create a Free Firebase Project
1. Go to [console.firebase.google.com](https://console.firebase.google.com/) and create a project (Spark Free Plan).
2. In **Build → Firestore Database**, click **Create database** (Production mode).

## 2. Enable Sign-In Providers (**Build → Authentication → Sign-in method**)
- **Email/Password** *(recommended)*: Toggle **Enable** → Save.
- **Google** *(recommended — 10 seconds, zero external setup)*: Click **Google** → Toggle **Enable** → pick your support email → Save. *(Automatically shown in FretNot once Firebase env vars are set.)*
- **GitHub** *(optional — great for portfolio/developer visitors)*:
  1. In Firebase, click **GitHub** and copy the **Authorization callback URL**.
  2. Go to [github.com/settings/developers](https://github.com/settings/developers) → **OAuth Apps → New OAuth App**, paste that callback URL, and copy the **Client ID** + **Client Secret** back into Firebase.
  3. Set `VITE_FIREBASE_ENABLE_GITHUB=true` in `.env.local` (and Vercel).
- **Facebook** *(optional)*:
  1. In Firebase, click **Facebook** and copy the **OAuth redirect URI**.
  2. Go to [developers.facebook.com](https://developers.facebook.com/) → create a **Consumer / Authenticate** app → add **Facebook Login** → paste the redirect URI → copy **App ID** + **App Secret** back into Firebase.
  3. Set `VITE_FIREBASE_ENABLE_FACEBOOK=true` in `.env.local` (and Vercel).
- *(Note on **Sign in with Apple**: requires a paid $99/yr Apple Developer membership, so Google + GitHub + Email/Password is usually the sweet spot for a free web app.)*

> **Deploying to Vercel?** Add your production domain (e.g. `theorycoach.vercel.app`) under **Build → Authentication → Settings → Authorized domains** in Firebase Console so OAuth popups work on your live URL.

## 3. Add Firestore Security Rules
In **Firestore Database → Rules**, paste these rules so **only the signed-in owner** can read, upload, or delete their own songs:

```javascript
rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    match /users/{userId}/songs/{songId} {
      allow read, write, delete: if request.auth != null && request.auth.uid == userId;
    }
  }
}
```

## 4. Add Your Web App Config to `.env.local` (and Vercel Env Vars)
In **Project Settings → Your apps → Add Web App**, copy the config values into `.env.local`:

```env
VITE_FIREBASE_API_KEY=your-api-key
VITE_FIREBASE_AUTH_DOMAIN=your-project.firebaseapp.com
VITE_FIREBASE_PROJECT_ID=your-project-id
VITE_FIREBASE_STORAGE_BUCKET=your-project.firebasestorage.app
VITE_FIREBASE_MESSAGING_SENDER_ID=your-sender-id
VITE_FIREBASE_APP_ID=your-app-id
```

Restart `npm run dev` (or redeploy on Vercel), and FretNot will automatically switch from Local Account Mode to **Firebase Cloud Sync**!
