import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { UPLOADS_DIR } from './db.ts';
import { downloadFileFromSupabase, uploadFileToSupabase } from './supabaseStorage.ts';

const MAX_FILE_BYTES = 10 * 1024 * 1024; // 10 MB
const ALLOWED_EXTENSIONS = new Set([
  '.pdf',
  '.doc',
  '.docx',
  '.png',
  '.jpg',
  '.jpeg',
  '.webp',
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
  supabaseUrl?: string | null;
  storedInSupabase: boolean;
}

export async function saveUploadedFile(payload: UploadedFilePayload): Promise<StoredFileMeta> {
  if (!payload || typeof payload.originalName !== 'string' || typeof payload.base64Data !== 'string') {
    throw new Error('Fichier invalide.');
  }

  const cleanOriginal = path.basename(payload.originalName).replace(/[^\w.\- ()]/g, '_').slice(0, 140);
  const ext = path.extname(cleanOriginal).toLowerCase();
  if (!ALLOWED_EXTENSIONS.has(ext)) {
    throw new Error(
      `Format de fichier non autorisé (${ext || 'inconnu'}). Formats acceptés : PDF, DOC, DOCX, PNG, JPG, WEBP, TXT, CSV, XLSX.`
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
    throw new Error('Le fichier dépasse la taille maximale autorisée (10 Mo).');
  }

  const storedName = `${crypto.randomUUID()}${ext}`;
  const mimeType = String(payload.mimeType || (ext === '.pdf' ? 'application/pdf' : 'application/octet-stream')).slice(0, 120);

  // 1. Resilient local copy in UPLOADS_DIR
  const targetPath = path.resolve(UPLOADS_DIR, storedName);
  if (targetPath.startsWith(UPLOADS_DIR + path.sep)) {
    fs.writeFileSync(targetPath, buffer);
  }

  // 2. Cloud storage in Supabase Storage
  const supabaseRes = await uploadFileToSupabase(storedName, buffer, mimeType);

  return {
    storedName,
    originalName: cleanOriginal || `document${ext}`,
    mimeType,
    fileSize: buffer.length,
    supabaseUrl: supabaseRes.publicUrl || null,
    storedInSupabase: supabaseRes.success,
  };
}

export async function saveProfilePhoto(payload: UploadedFilePayload): Promise<StoredFileMeta> {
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
  if (buffer.length === 0 || buffer.length > 5 * 1024 * 1024) {
    throw new Error('La photo doit être inférieure à 5 Mo.');
  }
  const storedName = `avatar-${crypto.randomUUID()}${ext}`;
  const mimeType = ext === '.png' ? 'image/png' : ext === '.webp' ? 'image/webp' : 'image/jpeg';

  // 1. Resilient local copy in UPLOADS_DIR
  const targetPath = path.resolve(UPLOADS_DIR, storedName);
  if (targetPath.startsWith(UPLOADS_DIR + path.sep)) {
    fs.writeFileSync(targetPath, buffer);
  }

  // 2. Cloud storage in Supabase Storage
  const supabaseRes = await uploadFileToSupabase(storedName, buffer, mimeType);

  return {
    storedName,
    originalName: cleanOriginal || `avatar${ext}`,
    mimeType,
    fileSize: buffer.length,
    supabaseUrl: supabaseRes.publicUrl || null,
    storedInSupabase: supabaseRes.success,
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

export async function getFileBuffer(storedName: string): Promise<{ buffer: Buffer; mimeType?: string; source: 'supabase' | 'local' } | null> {
  if (!storedName || storedName.includes('..') || storedName.includes('/') || storedName.includes('\\')) {
    return null;
  }

  // Try Supabase Storage first
  const fromSupabase = await downloadFileFromSupabase(storedName);
  if (fromSupabase) {
    return {
      buffer: fromSupabase.buffer,
      mimeType: fromSupabase.mimeType,
      source: 'supabase',
    };
  }

  // Fallback to local uploads directory
  const localPath = resolveSafeUploadPath(storedName);
  if (localPath && fs.existsSync(localPath)) {
    const buffer = fs.readFileSync(localPath);
    const ext = path.extname(storedName).toLowerCase();
    const mimeType =
      ext === '.pdf'
        ? 'application/pdf'
        : ext === '.png'
          ? 'image/png'
          : ext === '.jpg' || ext === '.jpeg'
            ? 'image/jpeg'
            : ext === '.webp'
              ? 'image/webp'
              : 'application/octet-stream';
    return {
      buffer,
      mimeType,
      source: 'local',
    };
  }

  return null;
}
