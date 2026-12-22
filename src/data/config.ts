/** Firebase settings come from environment variables (see .env.example). */
export const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY as string | undefined,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN as string | undefined,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID as string | undefined,
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET as string | undefined,
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID as string | undefined,
  appId: import.meta.env.VITE_FIREBASE_APP_ID as string | undefined,
};

export const firebaseConfigured = Boolean(firebaseConfig.apiKey && firebaseConfig.projectId && firebaseConfig.appId);

/** Names of the required settings this build didn't receive (shown on the sign-in screen). */
export const missingFirebaseKeys = (
  [
    ['VITE_FIREBASE_API_KEY', firebaseConfig.apiKey],
    ['VITE_FIREBASE_PROJECT_ID', firebaseConfig.projectId],
    ['VITE_FIREBASE_APP_ID', firebaseConfig.appId],
  ] as const
)
  .filter(([, v]) => !v)
  .map(([k]) => k);

/** Strava's public app id. Without it the watch-sync card stays hidden. */
export const stravaClientId = (import.meta.env.VITE_STRAVA_CLIENT_ID as string | undefined)?.trim() || '';
export const stravaConfigured = /^\d+$/.test(stravaClientId);

/**
 * Fitbit runs through Google's Health API now, so this is a Google OAuth client
 * id (…apps.googleusercontent.com). Public, like the Firebase keys. Without it
 * the Fitbit card says it isn't set up.
 */
export const fitbitClientId = (import.meta.env.VITE_FITBIT_CLIENT_ID as string | undefined)?.trim() || '';
export const fitbitConfigured = /^[0-9]+-[a-z0-9]+\.apps\.googleusercontent\.com$/.test(fitbitClientId);
