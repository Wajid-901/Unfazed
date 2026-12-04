// Unit tests for src/config/firebase.js — firebase-admin is jest-mocked,
// no real credentials are used.

let mockVerifyIdToken;

jest.mock('firebase-admin', () => ({
  initializeApp: jest.fn(),
  credential: {
    cert: jest.fn((serviceAccount) => {
      if (serviceAccount && serviceAccount.project_id === 'invalid') {
        throw new Error('Failed to parse credential');
      }
      return {};
    })
  },
  auth: jest.fn(() => ({ verifyIdToken: mockVerifyIdToken }))
}));

const VALID_SERVICE_ACCOUNT = JSON.stringify({
  project_id: 'unfazed-test',
  client_email: 'test@unfazed-test.iam.gserviceaccount.com',
  private_key: 'key'
});

const loadFreshModule = () => {
  let mod;
  jest.isolateModules(() => {
    mod = require('../../src/config/firebase');
  });
  return mod;
};

const saveEnv = {};

beforeEach(() => {
  mockVerifyIdToken = jest.fn();
  for (const key of ['FIREBASE_SERVICE_ACCOUNT_JSON', 'FIREBASE_SERVICE_ACCOUNT_PATH']) {
    saveEnv[key] = process.env[key];
    delete process.env[key];
  }
});

afterEach(() => {
  for (const key of Object.keys(saveEnv)) {
    if (saveEnv[key] === undefined) {
      delete process.env[key];
    } else {
      process.env[key] = saveEnv[key];
    }
  }
});

describe('firebase config — unconfigured', () => {
  test('no env vars leaves the SDK unconfigured and verification 503s', async () => {
    const firebase = loadFreshModule();
    expect(firebase.isFirebaseConfigured()).toBe(false);
    expect(firebase.isFirebaseMisconfigured()).toBe(false);
    await expect(firebase.verifyFirebaseIdToken('a.b.c')).rejects.toMatchObject({
      statusCode: 503
    });
  });
});

describe('firebase config — configured', () => {
  test('valid JSON env initializes and verifies a token (single argument)', async () => {
    process.env.FIREBASE_SERVICE_ACCOUNT_JSON = VALID_SERVICE_ACCOUNT;
    mockVerifyIdToken.mockResolvedValue({
      email: 'SomeUser@Example.COM',
      email_verified: true,
      name: 'Some User',
      picture: 'http://img'
    });
    const firebase = loadFreshModule();

    expect(firebase.isFirebaseConfigured()).toBe(true);

    const decoded = await firebase.verifyFirebaseIdToken('header.payload.signature');
    expect(decoded).toEqual({
      email: 'someuser@example.com',
      email_verified: true,
      name: 'Some User',
      picture: 'http://img'
    });
    expect(mockVerifyIdToken).toHaveBeenCalledTimes(1);
    // No revocation flag: exactly one argument.
    expect(mockVerifyIdToken.mock.calls[0].length).toBe(1);
    expect(mockVerifyIdToken).toHaveBeenCalledWith('header.payload.signature');
  });

  test('allowlisted bad-token code maps to 401', async () => {
    process.env.FIREBASE_SERVICE_ACCOUNT_JSON = VALID_SERVICE_ACCOUNT;
    mockVerifyIdToken.mockRejectedValue(Object.assign(new Error('bad'), { code: 'auth/invalid-id-token' }));
    const firebase = loadFreshModule();

    await expect(firebase.verifyFirebaseIdToken('a.b.c')).rejects.toMatchObject({
      statusCode: 401,
      message: 'Invalid Google sign-in token'
    });
  });

  test('other codes (network) map to 502', async () => {
    process.env.FIREBASE_SERVICE_ACCOUNT_JSON = VALID_SERVICE_ACCOUNT;
    mockVerifyIdToken.mockRejectedValue(Object.assign(new Error('net'), { code: 'auth/network-request-failed' }));
    const firebase = loadFreshModule();

    await expect(firebase.verifyFirebaseIdToken('a.b.c')).rejects.toMatchObject({
      statusCode: 502,
      message: 'Could not reach Google sign-in. Try again or use email and password.'
    });
  });
});

describe('firebase config — misconfigured', () => {
  test('malformed JSON leaves the module misconfigured', async () => {
    process.env.FIREBASE_SERVICE_ACCOUNT_JSON = '{ not valid json';
    const firebase = loadFreshModule();

    expect(firebase.isFirebaseConfigured()).toBe(false);
    expect(firebase.isFirebaseMisconfigured()).toBe(true);
  });

  test('credential.cert failure leaves the module misconfigured', async () => {
    process.env.FIREBASE_SERVICE_ACCOUNT_JSON = JSON.stringify({ project_id: 'invalid' });
    const firebase = loadFreshModule();

    expect(firebase.isFirebaseConfigured()).toBe(false);
    expect(firebase.isFirebaseMisconfigured()).toBe(true);
  });
});
