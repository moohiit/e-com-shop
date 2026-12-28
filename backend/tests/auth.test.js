import { describe, it, expect } from 'vitest';
import request from 'supertest';
import app from '../app.js';
import User from '../models/User.js';
import sendEmail from '../utils/sendEmail.js';
import { makeUser, auth } from './helpers.js';

const register = (body) => request(app).post('/api/auth/register').send(body);
const login = (body) => request(app).post('/api/auth/login').send(body);

/** The six-digit code from the last password-reset email. */
const lastOtp = () => {
  const html = sendEmail.mock.calls.at(-1)[2];
  return html.match(/<strong>(\d{6})<\/strong>/)[1];
};

describe('sign-up', () => {
  it('never creates an admin, whatever role the request asks for', async () => {
    for (const role of ['admin', 'superadmin', { $ne: 'user' }, ['admin']]) {
      const email = `wannabe${Math.random()}@example.test`;
      const res = await register({ name: 'Mallory', email, password: 'secret-password', role });
      expect(res.status).toBe(201);
      expect(res.body.user.role).toBe('user');
      expect((await User.findOne({ email })).role).toBe('user');
    }
  });

  it('still lets a seller sign up as a seller', async () => {
    const res = await register({
      name: 'Sam',
      email: 'sam@example.test',
      password: 'secret-password',
      role: 'seller',
    });
    expect(res.status).toBe(201);
    expect(res.body.user.role).toBe('seller');
  });

  it('rejects an email or password that is not text', async () => {
    const a = await register({ name: 'A', email: { $ne: null }, password: 'secret-password' });
    expect(a.status).toBe(400);
    const b = await register({ name: 'A', email: 'a@example.test', password: { $ne: null } });
    expect(b.status).toBe(400);
    expect(await User.countDocuments()).toBe(0);
  });

  it('keeps the account when the verification email cannot be sent', async () => {
    sendEmail.mockRejectedValueOnce(new Error('Email sending failed'));
    const res = await register({ name: 'Eve', email: 'eve@example.test', password: 'secret-password' });
    expect(res.status).toBe(201);
    expect(res.body.emailSent).toBe(false);
    expect(await User.countDocuments({ email: 'eve@example.test' })).toBe(1);
  });
});

describe('login', () => {
  it('gives no token to an unverified address', async () => {
    await makeUser({ email: 'new@example.test', isEmailVerified: false });
    const res = await login({ email: 'new@example.test', password: 'secret-password' });
    expect(res.status).toBe(403);
    expect(res.body.code).toBe('EMAIL_NOT_VERIFIED');
    expect(res.body.token).toBeUndefined();
    expect(res.headers['set-cookie']).toBeUndefined();
  });

  it('logs a verified user in', async () => {
    await makeUser({ email: 'ok@example.test' });
    const res = await login({ email: 'ok@example.test', password: 'secret-password' });
    expect(res.status).toBe(200);
    expect(res.body.token).toBeTruthy();
  });

  it('rejects a login whose email is an object', async () => {
    await makeUser({ email: 'ok@example.test' });
    const res = await login({ email: { $ne: null }, password: 'secret-password' });
    expect(res.status).toBe(400);
  });
});

describe('a token issued earlier', () => {
  it('stops working when the account is unverified or deactivated', async () => {
    const unverified = await makeUser({ isEmailVerified: false });
    const a = await request(app).get('/api/user/profile').set(auth(unverified));
    expect(a.status).toBe(403);

    const inactive = await makeUser({ isActive: false });
    const b = await request(app).get('/api/user/profile').set(auth(inactive));
    expect(b.status).toBe(401);

    const fine = await makeUser();
    const c = await request(app).get('/api/user/profile').set(auth(fine));
    expect(c.status).toBe(200);
  });
});

describe('password reset', () => {
  const forgot = (email) => request(app).post('/api/auth/forgot-password').send({ email });
  const reset = (body) => request(app).post('/api/auth/reset-password').send(body);
  const verify = (body) => request(app).post('/api/auth/verify-otp').send(body);

  it('refuses an operator object in place of the code', async () => {
    await makeUser({ email: 'victim@example.test' });
    await forgot('victim@example.test');

    for (const otp of [{ $ne: null }, { $gt: '' }, { $regex: '.*' }, ['123456'], 123456, true]) {
      const v = await verify({ email: 'victim@example.test', otp });
      expect(v.status).toBe(400);
      const r = await reset({ email: 'victim@example.test', otp, newPassword: 'attacker-password' });
      expect(r.status).toBe(400);
    }

    const old = await login({ email: 'victim@example.test', password: 'secret-password' });
    expect(old.status).toBe(200);
    const stolen = await login({ email: 'victim@example.test', password: 'attacker-password' });
    expect(stolen.status).toBe(401);
  });

  it('accepts the real code once, and stores only its hash', async () => {
    await makeUser({ email: 'me@example.test' });
    await forgot('me@example.test');
    const otp = lastOtp();

    const stored = (await User.findOne({ email: 'me@example.test' })).otp;
    expect(stored).not.toBe(otp);
    expect(stored).toMatch(/^[a-f0-9]{64}$/);

    expect((await verify({ email: 'me@example.test', otp })).status).toBe(200);
    const res = await reset({ email: 'me@example.test', otp, newPassword: 'brand-new-password' });
    expect(res.status).toBe(200);

    expect((await login({ email: 'me@example.test', password: 'brand-new-password' })).status).toBe(200);
    // The code is spent
    const again = await reset({ email: 'me@example.test', otp, newPassword: 'another-password' });
    expect(again.status).toBe(400);
  });

  it('cancels the code after five wrong tries', async () => {
    await makeUser({ email: 'me@example.test' });
    await forgot('me@example.test');
    const otp = lastOtp();
    const wrong = otp === '000000' ? '000001' : '000000';

    for (let i = 0; i < 5; i++) {
      const res = await reset({ email: 'me@example.test', otp: wrong, newPassword: 'attacker-password' });
      expect(res.status).toBe(400);
    }
    const res = await reset({ email: 'me@example.test', otp, newPassword: 'brand-new-password' });
    expect(res.status).toBe(400);
  });

  it('rejects a new password that is too short', async () => {
    await makeUser({ email: 'me@example.test' });
    await forgot('me@example.test');
    const res = await reset({ email: 'me@example.test', otp: lastOtp(), newPassword: '123' });
    expect(res.status).toBe(400);
  });
});
