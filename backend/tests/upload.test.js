import { describe, it, expect, beforeEach } from 'vitest';
import { Writable } from 'stream';
import request from 'supertest';
import app from '../app.js';
import cloudinary from '../config/cloudinary.js';
import { makeUser, auth } from './helpers.js';

// A 1x1 PNG.
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=',
  'base64'
);

let received;
let lastParams;

beforeEach(() => {
  received = null;
  // Stands in for Cloudinary's streaming upload: collects the bytes and
  // answers like Cloudinary does.
  cloudinary.uploader.upload_stream = (params, callback) => {
    lastParams = params;
    const chunks = [];
    return new Writable({
      write(chunk, _enc, done) {
        chunks.push(chunk);
        done();
      },
      final(done) {
        received = Buffer.concat(chunks);
        callback(null, {
          secure_url: `https://res.cloudinary.com/test/image/upload/${params.folder}/${params.public_id}.png`,
          public_id: `${params.folder}/${params.public_id}`,
          bytes: received.length,
        });
        done();
      },
    });
  };
});

describe('image upload', () => {
  it('streams the file to Cloudinary and answers with its address and id', async () => {
    const seller = await makeUser({ role: 'seller' });
    const res = await request(app)
      .post('/api/upload/single?folder=products')
      .set(auth(seller))
      .attach('image', PNG, { filename: 'my lamp!.png', contentType: 'image/png' });

    expect(res.status).toBe(200);
    expect(received.equals(PNG)).toBe(true);
    expect(lastParams.folder).toBe('ecommerce/products');
    expect(lastParams.public_id).toMatch(/^\d+-my-lamp-$/);
    expect(res.body.image.imageUrl).toMatch(/^https:\/\/res\.cloudinary\.com\//);
    expect(res.body.image.publicId).toBe(`ecommerce/products/${lastParams.public_id}`);
  });

  it('refuses a file that is not a picture before it reaches Cloudinary', async () => {
    const seller = await makeUser({ role: 'seller' });
    const res = await request(app)
      .post('/api/upload/single?folder=products')
      .set(auth(seller))
      .attach('image', Buffer.from('#!/bin/sh\necho hi\n'), { filename: 'x.sh', contentType: 'text/x-sh' });
    expect(res.status).toBe(400);
    expect(received).toBeNull();
  });

  it('takes up to five pictures at once', async () => {
    const seller = await makeUser({ role: 'seller' });
    const res = await request(app)
      .post('/api/upload/multiple?folder=products')
      .set(auth(seller))
      .attach('images', PNG, { filename: 'a.png', contentType: 'image/png' })
      .attach('images', PNG, { filename: 'b.png', contentType: 'image/png' });
    expect(res.status).toBe(200);
    expect(res.body.images).toHaveLength(2);
  });
});
