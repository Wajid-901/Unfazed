// Unit tests for AuthService.googleSignInTherapist / googleSignInClient.
// Uses the in-memory Mongo bootstrap; no Firebase involved at this layer.

const mongoose = require('mongoose');
const Therapist = require('../../src/models/Therapist');
const Client = require('../../src/models/Client');
const Availability = require('../../src/models/Availability');
const authService = require('../../src/services/AuthService');

const makeTherapistId = async () => {
  const t = await Therapist.create({
    name: 'Host Therapist',
    email: 'host@example.com',
    password: 'Password123!x',
    slug: 'host-therapist'
  });
  await Availability.create({ therapistId: t._id });
  return t._id;
};

describe('googleSignInTherapist', () => {
  test('creates a therapist with defaults, slug, random password, and availability', async () => {
    const result = await authService.googleSignInTherapist({
      email: 'jane.doe@example.com',
      name: 'Jane Doe',
      picture: 'http://img.example.com/jane.png'
    });

    expect(result.accessToken).toBeTruthy();
    expect(result.refreshToken).toBeTruthy();
    expect(result.therapist._id).toBeTruthy();
    expect(result.therapist.password).toBeUndefined(); // toJSON strips it

    const stored = await Therapist.findOne({ email: 'jane.doe@example.com' }).select('+password');
    expect(stored.isEmailVerified).toBe(true);
    expect(stored.authProvider).toBe('google');
    expect(stored.slug).toBe('jane-doe');
    expect(stored.profileImageUrl).toBe('http://img.example.com/jane.png');
    // Default profile fields as in the register flow
    expect(stored.subscriptionPlan).toBe('FREE');
    expect(stored.title).toBe('Licensed Psychologist');

    // Password is a bcrypt hash, never a value the caller supplied
    expect(stored.password).toMatch(/^\$2[aby]?\$/);
    expect(stored.password).not.toContain('jane');
    expect(stored.password.length).toBeGreaterThanOrEqual(50);

    const availability = await Availability.findOne({ therapistId: stored._id });
    expect(availability).not.toBeNull();

    // Access token payload shape
    const jwt = require('jsonwebtoken');
    const decoded = jwt.decode(result.accessToken);
    expect(decoded.role).toBe('THERAPIST');
    expect(decoded.email).toBe('jane.doe@example.com');
    expect(decoded.slug).toBe('jane-doe');
  });

  test('falls back to the email local part when Google gives no name', async () => {
    const result = await authService.googleSignInTherapist({ email: 'smartperson@example.com' });
    expect(result.therapist.name).toBe('smartperson');
    expect(result.therapist.slug).toBe('smartperson');
  });

  test('falls back to the email local part when the display name has no Latin characters', async () => {
    const result = await authService.googleSignInTherapist({ email: 'narita@example.com', name: '成田' });
    expect(result.therapist.name).toBe('成田');
    expect(result.therapist.slug).toBe('narita'); // never an empty slug
  });

  test('links to an existing therapist, verifying email without overwriting profile', async () => {
    const existing = await Therapist.create({
      name: 'Original Name',
      email: 'linked@example.com',
      password: 'Password123!x',
      slug: 'original-name',
      isEmailVerified: false,
      title: 'Senior Counselor',
      bio: 'keep me'
    });

    const result = await authService.googleSignInTherapist({
      email: 'linked@example.com',
      name: 'New Google Name',
      picture: 'http://img.example.com/new.png'
    });

    expect(result.therapist._id.toString()).toBe(existing._id.toString());
    expect(result.therapist.name).toBe('Original Name');
    expect(result.therapist.title).toBe('Senior Counselor');
    expect(result.therapist.bio).toBe('keep me');
    expect(result.therapist.profileImageUrl).toBe(''); // no first-time profile fill

    const stored = await Therapist.findById(existing._id);
    expect(stored.isEmailVerified).toBe(true);
    expect(stored.authProvider).toBe('google');
  });

  test('second login reuses the account and does not overwrite profile fields', async () => {
    await authService.googleSignInTherapist({ email: 'repeat@example.com', name: 'First Name' });
    const first = await Therapist.findOne({ email: 'repeat@example.com' });
    first.title = 'Custom Title';
    await first.save();

    const second = await authService.googleSignInTherapist({
      email: 'repeat@example.com',
      name: 'Second Name',
      picture: 'http://img.example.com/second.png'
    });

    expect(second.therapist._id.toString()).toBe(first._id.toString());
    expect(second.therapist.title).toBe('Custom Title');
    expect(second.therapist.name).toBe('First Name');

    const stored = await Therapist.findById(first._id);
    expect(stored.authProvider).toBe('google');
  });
});

describe('googleSignInClient', () => {
  test('existing client: sets authProvider, keeps name, issues tokens', async () => {
    const therapistId = await makeTherapistId();
    const client = await Client.create({
      therapistId,
      name: 'Existing Client',
      email: 'client@example.com'
    });

    const result = await authService.googleSignInClient({
      email: 'client@example.com',
      name: 'Google Display Name'
    });

    expect(result.accessToken).toBeTruthy();
    expect(result.refreshToken).toBeTruthy();
    expect(result.client._id.toString()).toBe(client._id.toString());
    expect(result.client.name).toBe('Existing Client');

    const stored = await Client.findById(client._id);
    expect(stored.authProvider).toBe('google');

    const jwt = require('jsonwebtoken');
    const decoded = jwt.decode(result.accessToken);
    expect(decoded.role).toBe('CLIENT');
    expect(decoded.therapistId).toBe(therapistId.toString());
    expect(decoded.email).toBe('client@example.com');
  });

  test('fills name only when the client has none', async () => {
    const therapistId = await makeTherapistId();
    const client = await Client.create({
      therapistId,
      name: 'placeholder',
      email: 'nameless@example.com'
    });
    // simulate an empty name without schema validation
    await Client.updateOne({ _id: client._id }, { $set: { name: '' } });

    const result = await authService.googleSignInClient({
      email: 'nameless@example.com',
      name: 'Google Name'
    });

    expect(result.client.name).toBe('Google Name');
  });

  test('unknown client throws 404 with the invite-flow message', async () => {
    await expect(
      authService.googleSignInClient({ email: 'ghost@example.com', name: 'Ghost' })
    ).rejects.toMatchObject({
      statusCode: 404,
      message: 'No client account found for this Google email. Please use the invite link your therapist sent you, or ask them to invite you.'
    });

    const count = await Client.countDocuments({ email: 'ghost@example.com' });
    expect(count).toBe(0); // no client is ever created by Google sign-in
  });
});
