import multer from 'multer';
import cloudinary from '../config/cloudinary.js';

// Image uploads go straight from the request to Cloudinary, without touching
// the disk or holding the whole file in memory. This replaces the
// multer-storage-cloudinary package, which only works with the old Cloudinary
// SDK (version 1, which has a known security flaw).
//
// Each uploaded file ends up with the same fields that package set, which the
// upload routes read: file.path is the image's https address and
// file.filename its Cloudinary id.

const ALLOWED_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/svg+xml',
  'image/avif',
  'image/gif',
]);

const uploadParams = (req, file) => {
  // The route sets req.uploadFolder (products, categories, users, ...).
  const folder = `ecommerce/${req.uploadFolder || 'others'}`;
  // A unique, readable id from the original file name.
  const cleanName = file.originalname.replace(/\.[^/.]+$/, '').replace(/[^\w-]/g, '-').slice(0, 60);
  return {
    folder,
    public_id: `${Date.now()}-${cleanName}`,
    resource_type: 'image',
    allowed_formats: ['jpg', 'jpeg', 'png', 'webp', 'svg', 'avif', 'gif'],
    transformation: [
      { width: 500, height: 500, crop: 'fill', gravity: 'auto', fetch_format: 'auto', quality: 'auto' },
    ],
  };
};

/** A multer storage engine that streams each file to Cloudinary. */
class CloudinaryStorage {
  _handleFile(req, file, cb) {
    let done = false;
    const finish = (error, info) => {
      if (done) return;
      done = true;
      cb(error, info);
    };
    const upload = cloudinary.uploader.upload_stream(uploadParams(req, file), (error, result) => {
      if (error) return finish(new Error(error.message || 'Upload failed'));
      finish(null, {
        path: result.secure_url,
        filename: result.public_id,
        size: result.bytes,
      });
    });
    file.stream.on('error', (error) => finish(error));
    file.stream.pipe(upload);
  }

  // Called by multer when a later step fails: remove what was uploaded.
  _removeFile(req, file, cb) {
    if (!file.filename) return cb(null);
    Promise.resolve(cloudinary.uploader.destroy(file.filename))
      .catch((error) => console.error('Could not remove an uploaded image:', error?.message || error))
      .finally(() => cb(null));
  }
}

const upload = multer({
  storage: new CloudinaryStorage(),
  limits: {
    fileSize: 5 * 1024 * 1024, // 5 MB
  },
  // Only pictures are sent on to Cloudinary at all.
  fileFilter: (req, file, cb) => {
    if (ALLOWED_TYPES.has(file.mimetype)) return cb(null, true);
    cb(new Error('Only JPG, PNG, WebP, SVG, AVIF or GIF images can be uploaded'));
  },
});

export default upload;
