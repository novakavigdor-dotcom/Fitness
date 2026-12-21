import { initializeApp, type FirebaseApp } from 'firebase/app';
import { GoogleAuthProvider, connectAuthEmulator, getAuth, signInWithCredential, type Auth } from 'firebase/auth';
import {
  connectFirestoreEmulator,
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
  type Firestore,
} from 'firebase/firestore';

import { firebaseConfig as config, firebaseConfigured } from './config';

export { firebaseConfigured };

let app: FirebaseApp | null = null;
let auth: Auth | null = null;
let db: Firestore | null = null;

export function getFirebase(): { app: FirebaseApp; auth: Auth; db: Firestore } {
  if (!firebaseConfigured) throw new Error('Firebase is not configured');
  if (!app) {
    app = initializeApp(config);
    auth = getAuth(app);
    // Offline cache: logs saved with no signal sync when the phone is back online.
    db = initializeFirestore(app, {
      localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }),
    });
    // Local testing only (npm run test:e2e). Never set in production.
    if (import.meta.env.VITE_USE_EMULATORS === '1') {
      connectAuthEmulator(auth!, 'http://127.0.0.1:9099', { disableWarnings: true });
      connectFirestoreEmulator(db!, '127.0.0.1', 8080);
      (window as unknown as Record<string, unknown>).__test = {
        signIn: (sub: string, name: string) =>
          signInWithCredential(auth!, GoogleAuthProvider.credential(JSON.stringify({ sub, email: `${sub}@example.com`, name }))),
        uid: () => auth!.currentUser?.uid,
        token: () => auth!.currentUser?.getIdToken(),
      };
    }
  }
  return { app: app!, auth: auth!, db: db! };
}
