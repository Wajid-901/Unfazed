// Integration tests for POST /api/v1/auth/google.
// firebase-admin is jest-mocked so no real credentials or Google calls happen.

const mockTokenError = { code: 'auth/invalid-id-token', message: 'bad token' };
const mockState = {
  decoded: {
    email: 'googler@example.com',
    email_verified: true,
    name: 'Google User',
    picture: 'http://img.example.com/g.png'
  },
  valid: true
};

jest.mock('firebase-admin', () => ({
  initializeApp: jest.fn(),
  credential: { cert: jest.fn(() => ({})) },
  auth: jest.fn(() => ({
    verifyIdToken: (idToken) => {
      if (!mockState.valid) {
        return Promise.reject(Object.assign(new Error(mockTokenError.message), { code: mockTokenError.code }));
      }
      return Promise.resolve(mockState.decoded);
    }
  }))
}));

// Must be set BEFORE src/app (and the route chain) requires config/firebase.
process.env.FIREBASE_SERVICE_ACCOUNT_JSON = JSON.stringify({
  project_id: 'unfazed-test',
  client_email: 'test@unfazed-test.iam.gserviceaccount.com',
  private_key: 'key'
});

const request = require('supertest');
const app = require('../../src/app');
const Therapist = require('../../src/models/Therapist');
const Client = require('../../src/models/Client');
const Availability = require('../../src/models/Availability');

const VALID_ID_TOKEN = 'header.payload.signature';
// Distinct X-Forwarded-For values give each group of requests its own
// rate-limit bucket (app trusts 1 proxy), so the 429 test starts clean.
const ip = (n) => `10.0.0.${n}`;

describe('POST /api/v1/auth/google', () => {
  beforeEach(() => {
    mockState.valid = true;
    mockState.decoded = {
      email: 'googler@example.com',
      email_verified: true,
      name: 'Google User',
      picture: 'http://img.example.com/g.png'
    };
  });

  test('valid THERAPIST token returns 200, sets the refresh cookie, matches the login shape', async () => {
    const res = await request(app)
      .post('/api/v1/auth/google')
      .set('X-Forwarded-For', ip(1))
      .send({ idToken: VALID_ID_TOKEN, role: 'THERAPIST' });

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.accessToken).toBeTruthy();
    expect(res.body.user.role).toBe('THERAPIST');
    expect(res.body.user.email).toBe('googler@example.com');
    expect(res.body.user.slug).toBe('google-user');
    expect(res.body.user.subscriptionPlan).toBe('FREE');
    expect(res.headers['set-cookie'].join(' ')).toContain('refreshToken=');

    const therapist = await Therapist.findOne({ email: 'googler@example.com' });
    expect(therapist.authProvider).toBe('google');
    const availability = await Availability.findOne({ therapistId: therapist._id });
    expect(availability).not.toBeNull();
  });

  test('invalid Firebase token returns 401', async () => {
    mockState.valid = false;
    const res = await request(app)
      .post('/api/v1/auth/google')
      .set('X-Forwarded-For', ip(2))
      .send({ idToken: VALID_ID_TOKEN, role: 'THERAPIST' });

    expect(res.status).toBe(401);
    expect(res.body.success).toBe(false);
    expect(res.body.message).toBe('Invalid Google sign-in token');
  });

  test('missing idToken returns 400', async () => {
    const res = await request(app)
      .post('/api/v1/auth/google')
      .set('X-Forwarded-For', ip(3))
      .send({ role: 'THERAPIST' });

    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
  });

  test('non-JWT (too short) idToken returns 400', async () => {
    const res = await request(app)
      .post('/api/v1/auth/google')
      .set('X-Forwarded-For', ip(3))
      .send({ idToken: 'a.b', role: 'THERAPIST' });

    expect(res.status).toBe(400);
  });

  test('bad role returns 400', async () => {
    const res = await request(app)
      .post('/api/v1/auth/google')
      .set('X-Forwarded-For', ip(3))
      .send({ idToken: VALID_ID_TOKEN, role: 'ADMIN' });

    expect(res.status).toBe(400);
  });

  test('CLIENT email not in the database returns 404 with the invite message', async () => {
    const res = await request(app)
      .post('/api/v1/auth/google')
      .set('X-Forwarded-For', ip(4))
      .send({ idToken: VALID_ID_TOKEN, role: 'CLIENT' });

    expect(res.status).toBe(404);
    expect(res.body.success).toBe(false);
    expect(res.body.message).toBe(
      'No client account found for this Google email. Please use the invite link your therapist sent you, or ask them to invite you.'
    );
  });

  test('unverified Google email returns 401', async () => {
    mockState.decoded = { ...mockState.decoded, email_verified: false };
    const res = await request(app)
      .post('/api/v1/auth/google')
      .set('X-Forwarded-For', ip(5))
      .send({ idToken: VALID_ID_TOKEN, role: 'THERAPIST' });

    expect(res.status).toBe(401);
    expect(res.body.message).toBe('Google account email is not verified');
  });

  test('the 11th rapid request from one IP is rate limited (429)', async () => {
    let saw429 = false;
    for (let i = 1; i <= 11; i++) {
      const res = await request(app)
        .post('/api/v1/auth/google')
        .set('X-Forwarded-For', ip(9))
        .send({ idToken: VALID_ID_TOKEN, role: 'THERAPIST' });
      if (res.status === 429) {
        saw429 = true;
        expect(res.body.message).toBe('Too many authentication attempts, please try again in a minute.');
        break;
      }
    }
    expect(saw429).toBe(true);
  });
});
