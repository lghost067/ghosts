/**
 * Firebase web config. Values come from NEXT_PUBLIC_* env vars at build time
 * (.env.production for the GitHub Pages build). They are public by design; the
 * Firestore rules in firebase/firestore.rules keep each account's data private.
 *
 * Local testing against the Firebase emulators: NEXT_PUBLIC_FIREBASE_EMULATOR=1 npm run dev
 */
export const USE_EMULATOR = process.env.NEXT_PUBLIC_FIREBASE_EMULATOR === "1";

export const firebaseConfig = USE_EMULATOR
  ? { apiKey: "demo-key", authDomain: "localhost", projectId: "demo-schoolmate", appId: "demo-app" }
  : {
      apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY ?? "",
      authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN ?? "",
      projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID ?? "",
      appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID ?? "",
    };

export const cloudConfigured = !!(firebaseConfig.apiKey && firebaseConfig.projectId);
