import { describe, it, expect } from 'vitest';
import request from 'supertest';
import app from '../app.js';
import { makeUser } from './helpers.js';

const cookieFrom = (res) => (res.headers['set-cookie'] || []).find((c) => c.startsWith('jwt='));

describe('the sign-in cookie', () => {
  it('is set at login, and the session answers with the profile only', async () => {
    const user = await makeUser({ email: 'cookie@example.test' });
    const login = await request(app).post('/api/auth/login').send({ email: 'cookie@example.test', password: 'secret-password' });
    expect(login.status).toBe(200);
    const cookie = cookieFrom(login);
    expect(cookie).toMatch(/HttpOnly/i);
    expect(cookie).toMatch(/SameSite=Strict/i);

    const session = await request(app).get('/api/auth/session').set('Cookie', cookie.split(';')[0]);
    expect(session.status).toBe(200);
    expect(session.body.user).toMatchObject({ _id: user._id.toString(), email: 'cookie@example.test', role: 'user' });
    expect(session.body.user.password).toBeUndefined();
    expect(session.body.token).toBeUndefined();
  });

  it('answers 401 without a cookie', async () => {
    expect((await request(app).get('/api/auth/session')).status).toBe(401);
  });

  it('logs out with POST (and still with GET)', async () => {
    for (const method of ['post', 'get']) {
      const res = await request(app)[method]('/api/auth/logout');
      expect(res.status).toBe(200);
      expect(cookieFrom(res)).toMatch(/jwt=;/);
    }
  });
});
