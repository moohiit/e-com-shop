import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

// The rest of the suite replaces the mailer with a stand-in (see setup.js).
// These tests load the real one, with the network and the SMTP library faked.
const sendMail = vi.fn(async () => ({}));
vi.mock('nodemailer', () => ({
  default: { createTransport: vi.fn(() => ({ sendMail })) },
}));

const { default: sendEmail } = await vi.importActual('../utils/sendEmail.js');
const { default: nodemailer } = await import('nodemailer');

const fetchMock = vi.fn();

beforeEach(() => {
  vi.stubGlobal('fetch', fetchMock);
  fetchMock.mockResolvedValue({ ok: true, status: 200, text: async () => '{"id":"email_1"}' });
});

afterEach(() => {
  vi.unstubAllGlobals();
  process.env.RESEND_API_KEY = '';
});

describe('sending email', () => {
  it('uses the Resend HTTPS API when its key is set', async () => {
    process.env.RESEND_API_KEY = 're_test_key';

    await sendEmail('buyer@example.test', 'Your order', '<p>Thanks</p>');

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, options] = fetchMock.mock.calls[0];
    expect(url).toBe('https://api.resend.com/emails');
    expect(options.method).toBe('POST');
    expect(options.headers.Authorization).toBe('Bearer re_test_key');
    expect(options.headers['Content-Type']).toBe('application/json');
    expect(JSON.parse(options.body)).toEqual({
      from: 'ShopEase <vitest@example.test>',
      to: 'buyer@example.test',
      subject: 'Your order',
      html: '<p>Thanks</p>',
    });
    expect(sendMail).not.toHaveBeenCalled();
  });

  it('reports a failure when Resend refuses the message', async () => {
    process.env.RESEND_API_KEY = 're_test_key';
    fetchMock.mockResolvedValueOnce({ ok: false, status: 422, text: async () => 'domain not verified' });
    await expect(sendEmail('buyer@example.test', 's', 'h')).rejects.toThrow('Email sending failed');

    fetchMock.mockRejectedValueOnce(new Error('network down'));
    await expect(sendEmail('buyer@example.test', 's', 'h')).rejects.toThrow('Email sending failed');
    expect(sendMail).not.toHaveBeenCalled();
  });

  it('falls back to SMTP when there is no Resend key', async () => {
    await sendEmail('buyer@example.test', 'Your order', '<p>Thanks</p>');

    expect(fetchMock).not.toHaveBeenCalled();
    expect(nodemailer.createTransport).toHaveBeenCalledWith(
      expect.objectContaining({ host: '127.0.0.1', port: 1, connectionTimeout: 10000 })
    );
    expect(sendMail).toHaveBeenCalledWith({
      from: 'ShopEase <vitest@example.test>',
      to: 'buyer@example.test',
      subject: 'Your order',
      html: '<p>Thanks</p>',
    });
  });

  it('reports a failure when the SMTP server cannot be reached', async () => {
    sendMail.mockRejectedValueOnce(new Error('connect ETIMEDOUT'));
    await expect(sendEmail('buyer@example.test', 's', 'h')).rejects.toThrow('Email sending failed');
  });

  it('never sends anything to a demo account, by either route', async () => {
    await sendEmail('buyer@demo.invalid', 'Your order', '<p>Thanks</p>');
    process.env.RESEND_API_KEY = 're_test_key';
    await sendEmail('Seller@Demo.Invalid', 'Your order', '<p>Thanks</p>');

    expect(fetchMock).not.toHaveBeenCalled();
    expect(sendMail).not.toHaveBeenCalled();
  });
});
