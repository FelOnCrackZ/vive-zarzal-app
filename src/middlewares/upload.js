import path from 'node:path';
import multer from 'multer';
import { config } from '../config/config.js';
import {
  DEFAULT_UPLOADS_DIR,
  getImageStorage,
} from '../storage/imageStorage.js';
import { CSRF_FIELD } from '../utils/csrf.js';

export const uploadsDir = DEFAULT_UPLOADS_DIR;

const ALLOWED_IMAGE_TYPES = [
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
];

const MIME_EXTENSIONS = {
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
  'image/gif': '.gif',
};

const fileFilter = (req, file, cb) => {
  if (!ALLOWED_IMAGE_TYPES.includes(file.mimetype)) {
    const error = new Error('Solo se permiten imágenes JPG, PNG, WEBP o GIF');
    error.status = 400;
    return cb(error);
  }

  return cb(null, true);
};

const uploadMiddleware = multer({
  storage: multer.memoryStorage(),
  fileFilter,
  limits: { fileSize: config.uploadMaxSizeMb * 1024 * 1024 },
}).single('image');

export const generateImageFilename = (file) => {
  const originalExt = path.extname(file.originalname || '').toLowerCase();
  const extension = originalExt || MIME_EXTENSIONS[file.mimetype] || '.jpg';
  return `${Date.now()}-${Math.round(Math.random() * 1e9)}${extension}`;
};

export const uploadPublicationImage = (req, res, next) => {
  uploadMiddleware(req, res, (err) => {
    if (err) {
      return next(err);
    }

    // multer deja los campos del multipart en req.body. El token CSRF ya se
    // verificó con el de la URL (middlewares/csrf.js) y no debe llegar a Joi.
    if (req.body && CSRF_FIELD in req.body) {
      delete req.body[CSRF_FIELD];
    }

    if (req.file) {
      req.file.filename = generateImageFilename(req.file);
    }

    return next();
  });
};

export const saveUploadedImage = async (file) => {
  if (!file?.buffer) {
    return null;
  }

  const key = file.filename || generateImageFilename(file);
  const stored = await getImageStorage().save({
    buffer: file.buffer,
    key,
    contentType: file.mimetype,
  });

  return stored.url;
};

export const deleteStoredImage = async (imageUrl) => {
  if (!imageUrl) {
    return;
  }

  try {
    await getImageStorage().delete(imageUrl);
  } catch {
    // Evita que un fallo transitorio de borrado en disco/S3 rompa el flujo HTTP.
  }
};
