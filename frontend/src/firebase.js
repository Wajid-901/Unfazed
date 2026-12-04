import { initializeApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider } from 'firebase/auth';

const cfg = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
  appId: import.meta.env.VITE_FIREBASE_APP_ID
};

// Initialize only when both required keys are present, so an unconfigured
// build never crashes at import time (imports stay null-safe for consumers).
export const isFirebaseEnabled = Boolean(cfg.apiKey && cfg.appId);

const app = isFirebaseEnabled ? initializeApp(cfg) : null;

export const firebaseAuth = isFirebaseEnabled ? getAuth(app) : null;

export const googleProvider = isFirebaseEnabled
  ? (() => {
      const provider = new GoogleAuthProvider();
      provider.setCustomParameters({ prompt: 'select_account' }); // account choice on every sign-in
      return provider;
    })()
  : null;
