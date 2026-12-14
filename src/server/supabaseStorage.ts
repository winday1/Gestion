import fs from 'fs';
import path from 'path';
import { createClient, SupabaseClient } from '@supabase/supabase-js';
import { UPLOADS_DIR } from './db.ts';

const DEFAULT_SUPABASE_URL = 'https://kxdjpyvttdpfovlkpazm.supabase.co';
const DEFAULT_SUPABASE_ANON_KEY = 'sb_publishable_-fDvFMCyy5j_r-XQ5_oYzQ_DFZcrqbh';
const DEFAULT_BUCKET = 'mygestion';

export const SUPABASE_URL = process.env.SUPABASE_URL || DEFAULT_SUPABASE_URL;
export const SUPABASE_ANON_KEY = process.env.SUPABASE_ANON_KEY || DEFAULT_SUPABASE_ANON_KEY;
export const SUPABASE_STORAGE_BUCKET = process.env.SUPABASE_STORAGE_BUCKET || DEFAULT_BUCKET;

let supabaseInstance: SupabaseClient | null = null;

export function getSupabase(): SupabaseClient {
  if (!supabaseInstance) {
    supabaseInstance = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
      },
    });
  }
  return supabaseInstance;
}

export interface SupabaseUploadResult {
  success: boolean;
  storedName: string;
  bucket: string;
  publicUrl?: string | null;
  error?: string;
}

/**
 * Uploads a file (PDF, photo, document, attachment) to Supabase Storage
 */
export async function uploadFileToSupabase(
  storedName: string,
  buffer: Buffer,
  mimeType: string
): Promise<SupabaseUploadResult> {
  const supabase = getSupabase();
  const bucket = SUPABASE_STORAGE_BUCKET;

  try {
    const { data, error } = await supabase.storage.from(bucket).upload(storedName, buffer, {
      contentType: mimeType,
      upsert: true,
    });

    if (error) {
      console.warn(`[Supabase Storage] Échec d'envoi du fichier ${storedName} vers le bucket '${bucket}':`, error.message);
      return {
        success: false,
        storedName,
        bucket,
        error: error.message,
      };
    }

    const { data: publicUrlData } = supabase.storage.from(bucket).getPublicUrl(storedName);

    return {
      success: true,
      storedName,
      bucket,
      publicUrl: publicUrlData?.publicUrl || null,
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Erreur inconnue Supabase Storage';
    console.warn(`[Supabase Storage] Erreur inattendue pour ${storedName}:`, message);
    return {
      success: false,
      storedName,
      bucket,
      error: message,
    };
  }
}

/**
 * Downloads a file from Supabase Storage by its stored name
 */
export async function downloadFileFromSupabase(
  storedName: string
): Promise<{ buffer: Buffer; mimeType?: string } | null> {
  const supabase = getSupabase();
  const bucket = SUPABASE_STORAGE_BUCKET;

  try {
    const { data, error } = await supabase.storage.from(bucket).download(storedName);
    if (error || !data) {
      return null;
    }

    const arrayBuffer = await data.arrayBuffer();
    return {
      buffer: Buffer.from(arrayBuffer),
      mimeType: data.type,
    };
  } catch (err) {
    console.warn(`[Supabase Storage] Impossible de télécharger ${storedName}:`, err);
    return null;
  }
}

/**
 * Tests connection to Supabase Storage and verifies if bucket exists
 */
export async function testSupabaseStorageConnection(): Promise<{
  connected: boolean;
  url: string;
  bucket: string;
  bucketExists: boolean;
  writable: boolean;
  detectedBuckets: string[];
  message: string;
}> {
  const supabase = getSupabase();
  const bucket = SUPABASE_STORAGE_BUCKET;

  try {
    // 1. Check list of buckets (may return [] with anon/publishable key due to RLS)
    const { data: bucketsData } = await supabase.storage.listBuckets();
    const detectedBuckets = (bucketsData || []).map((b) => b.name);

    // 2. Check getBucket first
    const { data: bucketMeta, error: bucketMetaErr } = await supabase.storage.getBucket(bucket);

    // 3. Probe real upload/remove capability so we never report a false positive
    const probeName = `__healthcheck_${Date.now()}.txt`;
    const { error: uploadErr } = await supabase.storage
      .from(bucket)
      .upload(probeName, Buffer.from('ok', 'utf8'), { contentType: 'text/plain', upsert: true });

    if (!uploadErr) {
      await supabase.storage.from(bucket).remove([probeName]);
      return {
        connected: true,
        url: SUPABASE_URL,
        bucket,
        bucketExists: true,
        writable: true,
        detectedBuckets: detectedBuckets.length > 0 ? detectedBuckets : [bucket],
        message: `Connecté avec succès à Supabase Storage. Le bucket « ${bucket} » est actif et prêt pour stocker les fichiers, PDF et photos.`,
      };
    }

    const msg = uploadErr.message || bucketMetaErr?.message || '';
    const isBucketMissing =
      msg.includes('Bucket not found') ||
      msg.includes('NoSuchBucket') ||
      (bucketMetaErr?.message?.includes('Bucket not found') ?? false);

    if (isBucketMissing) {
      return {
        connected: true,
        url: SUPABASE_URL,
        bucket,
        bucketExists: false,
        writable: false,
        detectedBuckets,
        message: `Connexion à Supabase réussie, mais le bucket « ${bucket} » n’existe pas encore. Dans votre console Supabase > Storage > New bucket, créez le bucket « ${bucket} » (cochez Public bucket et autorisez les uploads).`,
      };
    }

    // Bucket likely exists (e.g. RLS policy restricts anon upload)
    return {
      connected: true,
      url: SUPABASE_URL,
      bucket,
      bucketExists: Boolean(bucketMeta) || !isBucketMissing,
      writable: false,
      detectedBuckets,
      message: `Connexion à Supabase réussie, mais l’écriture dans le bucket « ${bucket} » est bloquée (${msg}). Ajoutez une politique Storage (INSERT/SELECT/UPDATE) sur le bucket « ${bucket} » dans Supabase.`,
    };
  } catch (err) {
    return {
      connected: false,
      url: SUPABASE_URL,
      bucket,
      bucketExists: false,
      writable: false,
      detectedBuckets: [],
      message: err instanceof Error ? err.message : 'Impossible de joindre Supabase Storage.',
    };
  }
}

/**
 * Synchronizes existing local files from /uploads to Supabase Storage
 */
export async function syncLocalFilesToSupabase(): Promise<{
  syncedCount: number;
  failedCount: number;
  errors: string[];
}> {
  if (!fs.existsSync(UPLOADS_DIR)) {
    return { syncedCount: 0, failedCount: 0, errors: [] };
  }

  const files = fs.readdirSync(UPLOADS_DIR);
  let syncedCount = 0;
  let failedCount = 0;
  const errors: string[] = [];

  for (const filename of files) {
    const fullPath = path.join(UPLOADS_DIR, filename);
    const stat = fs.statSync(fullPath);
    if (!stat.isFile()) continue;

    try {
      const buffer = fs.readFileSync(fullPath);
      const ext = path.extname(filename).toLowerCase();
      const mimeType =
        ext === '.pdf'
          ? 'application/pdf'
          : ext === '.png'
            ? 'image/png'
            : ext === '.jpg' || ext === '.jpeg'
              ? 'image/jpeg'
              : ext === '.webp'
                ? 'image/webp'
                : ext === '.docx'
                  ? 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
                  : 'application/octet-stream';

      const res = await uploadFileToSupabase(filename, buffer, mimeType);
      if (res.success) {
        syncedCount++;
      } else {
        failedCount++;
        if (res.error && !errors.includes(res.error)) {
          errors.push(res.error);
        }
      }
    } catch (err) {
      failedCount++;
      const msg = err instanceof Error ? err.message : String(err);
      if (!errors.includes(msg)) errors.push(msg);
    }
  }

  return { syncedCount, failedCount, errors };
}
