// Lazy singleton Firebase Admin SDK init.
// States: 'unconfigured' (no env vars) | 'misconfigured' (bad JSON / bad credential)
// | 'ready'. Password login never touches this module, so a missing or broken
// Firebase config only affects the Google sign-in route (503 short-circuit).

let state = 'unconfigured';
let authInstance = null;

const BAD_TOKEN_CODES = [
  'auth/invalid-id-token',
  'auth/id-token-expired',
  'auth/argument-error',
  'auth/invalid-argument'
];

const readServiceAccount = () => {
  if (process.env.FIREBASE_SERVICE_ACCOUNT_JSON) {
    return JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT_JSON);
  }
  if (process.env.FIREBASE_SERVICE_ACCOUNT_PATH) {
    const fs = require('fs');
    return JSON.parse(fs.readFileSync(process.env.FIREBASE_SERVICE_ACCOUNT_PATH, 'utf8'));
  }
  return null;
};

const init = () => {
  let serviceAccount;
  try {
    serviceAccount = readServiceAccount();
  } catch (err) {
    console.error('Firebase service account could not be read — Google sign-in is misconfigured:', err.message);
    state = 'misconfigured';
    return;
  }
  if (!serviceAccount) {
    state = 'unconfigured';
    return;
  }
  try {
    const admin = require('firebase-admin');
    admin.initializeApp({
      credential: admin.credential.cert(serviceAccount)
    });
    authInstance = admin.auth();
    state = 'ready';
  } catch (err) {
    console.error('Firebase Admin SDK init failed — Google sign-in is misconfigured:', err.message);
    state = 'misconfigured';
    authInstance = null;
  }
};

const isFirebaseConfigured = () => {
  if (state === 'unconfigured') {
    init();
  }
  return state === 'ready';
};

const isFirebaseMisconfigured = () => {
  if (state === 'unconfigured') {
    init();
  }
  return state === 'misconfigured';
};

const verifyFirebaseIdToken = async (idToken) => {
  if (state === 'unconfigured') {
    init();
  }
  if (state !== 'ready') {
    const e = new Error('Google sign-in is not configured on this server');
    e.statusCode = 503;
    throw e;
  }
  try {
    // No second argument: no revocation check (see design, rev2 finding 1).
    const decoded = await authInstance.verifyIdToken(idToken);
    return {
      email: (decoded.email || '').toLowerCase(),
      email_verified: decoded.email_verified,
      name: decoded.name,
      picture: decoded.picture
    };
  } catch (err) {
    if (BAD_TOKEN_CODES.includes(err && err.code)) {
      const e = new Error('Invalid Google sign-in token');
      e.statusCode = 401;
      throw e;
    }
    const e = new Error('Could not reach Google sign-in. Try again or use email and password.');
    e.statusCode = 502;
    throw e;
  }
};

module.exports = { isFirebaseConfigured, isFirebaseMisconfigured, verifyFirebaseIdToken };
