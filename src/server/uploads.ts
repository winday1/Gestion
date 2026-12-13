import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { UPLOADS_DIR } from './db.ts';

const MAX_FILE_BYTES = 5 * 1024 * 1024; // 5 MB
const ALLOWED_EXTENSIONS = new Set([
  '.pdf',
  '.doc',
  '.docx',
  '.png',
  '.jpg',
  '.jpeg',
  '.txt',
  '.csv',
  '.xlsx',
]);

export interface UploadedFilePayload {
  originalName: string;
  mimeType: string;
  base64Data: string;
}

export interface StoredFileMeta {
  storedName: string;
  originalName: string;
  mimeType: string;
  fileSize: number;
}

export function saveUploadedFile(payload: UploadedFilePayload): StoredFileMeta {
  if (!payload || typeof payload.originalName !== 'string' || typeof payload.base64Data !== 'string') {
    throw new Error('Fichier invalide.');
  }

  const cleanOriginal = path.basename(payload.originalName).replace(/[^\w.\- ()]/g, '_').slice(0, 140);
  const ext = path.extname(cleanOriginal).toLowerCase();
  if (!ALLOWED_EXTENSIONS.has(ext)) {
    throw new Error(
      `Format de fichier non autorisé (${ext || 'inconnu'}). Formats acceptés : PDF, DOC, DOCX, PNG, JPG, TXT, CSV, XLSX.`
    );
  }

  const base64Clean = payload.base64Data.includes(',')
    ? payload.base64Data.split(',')[1]
    : payload.base64Data;

  const buffer = Buffer.from(base64Clean, 'base64');
  if (buffer.length === 0) {
    throw new Error('Le fichier est vide.');
  }
  if (buffer.length > MAX_FILE_BYTES) {
    throw new Error('Le fichier dépasse la taille maximale autorisée (5 Mo).');
  }

  const storedName = `${crypto.randomUUID()}${ext}`;
  const targetPath = path.resolve(UPLOADS_DIR, storedName);
  if (!targetPath.startsWith(UPLOADS_DIR + path.sep)) {
    throw new Error('Chemin de stockage invalide.');
  }

  fs.writeFileSync(targetPath, buffer);

  return {
    storedName,
    originalName: cleanOriginal || `document${ext}`,
    mimeType: String(payload.mimeType || 'application/octet-stream').slice(0, 120),
    fileSize: buffer.length,
  };
}

export function saveProfilePhoto(payload: UploadedFilePayload): StoredFileMeta {
  if (!payload || typeof payload.originalName !== 'string' || typeof payload.base64Data !== 'string') {
    throw new Error('Image invalide.');
  }
  const cleanOriginal = path.basename(payload.originalName).replace(/[^\w.\- ()]/g, '_').slice(0, 140);
  const ext = path.extname(cleanOriginal).toLowerCase();
  if (!['.png', '.jpg', '.jpeg', '.webp'].includes(ext)) {
    throw new Error('Format de photo non autorisé. Utilisez PNG, JPG ou WEBP.');
  }
  const base64Clean = payload.base64Data.includes(',')
    ? payload.base64Data.split(',')[1]
    : payload.base64Data;
  const buffer = Buffer.from(base64Clean, 'base64');
  if (buffer.length === 0 || buffer.length > 3 * 1024 * 1024) {
    throw new Error('La photo doit être inférieure à 3 Mo.');
  }
  const storedName = `avatar-${crypto.randomUUID()}${ext}`;
  const targetPath = path.resolve(UPLOADS_DIR, storedName);
  if (!targetPath.startsWith(UPLOADS_DIR + path.sep)) {
    throw new Error('Chemin de stockage invalide.');
  }
  fs.writeFileSync(targetPath, buffer);
  return {
    storedName,
    originalName: cleanOriginal || `avatar${ext}`,
    mimeType: ext === '.png' ? 'image/png' : ext === '.webp' ? 'image/webp' : 'image/jpeg',
    fileSize: buffer.length,
  };
}

export function resolveSafeUploadPath(storedName: string): string | null {
  if (!storedName || storedName.includes('..') || storedName.includes('/') || storedName.includes('\\')) {
    return null;
  }
  const resolved = path.resolve(UPLOADS_DIR, storedName);
  if (!resolved.startsWith(UPLOADS_DIR + path.sep)) {
    return null;
  }
  if (!fs.existsSync(resolved)) {
    return null;
  }
  return resolved;
}
