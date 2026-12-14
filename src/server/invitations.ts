import crypto from 'crypto';
import type { Request } from 'express';
import { db } from './db.ts';
import { hashToken } from './auth.ts';
import { syncInvitationToSupabase } from './supabaseAuth.ts';
import type { InvitationSourceType } from '../shared/types.ts';

export type InvitableRole = 'president_national' | 'responsable_departement' | 'membre';

const ROLE_LABELS_FR: Record<InvitableRole, string> = {
  president_national: 'Président national',
  responsable_departement: 'Responsable de département',
  membre: 'Membre',
};

const INVITATION_TTL_DAYS = 7;
export const DEFAULT_VERCEL_ORIGIN = 'https://mygestion-orpin.vercel.app';

export function resolveVercelOrigin(): string {
  const candidate = (process.env.PUBLIC_VERCEL_URL || '').trim();
  if (candidate) {
    try {
      const parsed = new URL(candidate);
      if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
        return parsed.origin;
      }
    } catch {
      // fall back to default official Vercel domain
    }
  }
  return DEFAULT_VERCEL_ORIGIN;
}

/**
 * Resolves the real deployed origin from the client (`window.location.origin`)
 * with strict protocol/URL validation and fallback to the incoming HTTP request host.
 */
export function resolveSafeOrigin(clientOrigin: unknown, req: Request): string {
  if (typeof clientOrigin === 'string' && clientOrigin.trim()) {
    try {
      const parsed = new URL(clientOrigin.trim());
      if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
        return parsed.origin;
      }
    } catch {
      // fall through to request-derived origin
    }
  }
  const forwardedProto = (req.get('x-forwarded-proto') || '').split(',')[0].trim();
  const protocol = forwardedProto === 'https' || forwardedProto === 'http' ? forwardedProto : req.protocol || 'https';
  const host = req.get('x-forwarded-host') || req.get('host') || 'localhost:3000';
  return `${protocol}://${host}`;
}

export function buildActivationUrl(origin: string, rawToken: string): string {
  return `${origin.replace(/\/+$/, '')}/activate?token=${encodeURIComponent(rawToken)}`;
}

export function buildWhatsAppInvitationUrl(params: {
  phone: string;
  firstName: string;
  lastName: string;
  role: InvitableRole;
  jobTitle?: string | null;
  countryName?: string | null;
  departmentName?: string | null;
  invitationCode: string;
  activationUrl: string;
  vercelActivationUrl?: string | null;
  expiresAt: string;
  sourceType: InvitationSourceType;
  proposerRole?: string;
  proposerName?: string;
}): string {
  const roleLabel = ROLE_LABELS_FR[params.role] || params.role;
  const functionLine = params.jobTitle ? `${params.jobTitle} (${roleLabel})` : roleLabel;
  const countryLabel = params.countryName || 'iDEVENIR';
  const deptPart = params.departmentName ? ` — Département ${params.departmentName}` : '';
  const expiryDate = params.expiresAt.slice(0, 10);

  let intro: string;
  if (params.proposerRole === 'president_national') {
    intro = `Bonjour ${params.firstName} ${params.lastName}, en qualité de Président national d'iDEVENIR (${countryLabel}), je vous invite à intégrer MY GESTION au poste de ${functionLine}${deptPart}.`;
  } else if (params.sourceType === 'nomination') {
    intro = `Bonjour ${params.firstName} ${params.lastName}, votre nomination au poste de ${functionLine} au sein de MY GESTION by iDEVENIR (${countryLabel}${deptPart}) a été préparée par la DRH.`;
  } else {
    intro = `Bonjour ${params.firstName} ${params.lastName}, vous êtes invité(e) à rejoindre MY GESTION by iDEVENIR (${countryLabel}${deptPart}) en tant que ${functionLine}.`;
  }

  const companionVercelBlock =
    params.vercelActivationUrl && params.vercelActivationUrl !== params.activationUrl
      ? `\n\nLien officiel hébergé (Vercel) :\n${params.vercelActivationUrl}`
      : '';

  const message =
    `${intro}\n\n` +
    `Référence d'invitation : ${params.invitationCode}\n` +
    `Poste proposé : ${functionLine}\n` +
    `Validité du lien : jusqu'au ${expiryDate}\n\n` +
    `Ouvrez votre lien personnel pour définir votre mot de passe, accepter l'invitation et transmettre votre dossier à la DRH pour validation finale :\n` +
    `${params.activationUrl}` +
    companionVercelBlock;

  const cleanPhone = (params.phone || '').replace(/[^0-9]/g, '');
  if (cleanPhone.length >= 6) {
    return `https://wa.me/${cleanPhone}?text=${encodeURIComponent(message)}`;
  }
  return `https://wa.me/?text=${encodeURIComponent(message)}`;
}

export async function syncInvitationRowToSupabaseById(invitationId: number): Promise<boolean> {
  const row = db
    .prepare(
      `SELECT id, invitation_code, source_type, source_id, first_name, last_name, email, phone,
              role, job_title, country_id, country_code, department_id, status, candidate_note,
              document_filename, document_original_name, rejection_reason, created_by_user_id,
              expires_at, sent_at, accepted_at, reviewed_at, activated_at
       FROM invitations WHERE id = ?`
    )
    .get(invitationId) as Parameters<typeof syncInvitationToSupabase>[0] | undefined;

  if (!row) return false;
  const synced = await syncInvitationToSupabase(row);
  if (synced) {
    db.prepare('UPDATE invitations SET supabase_synced = 1 WHERE id = ?').run(invitationId);
  }
  return synced;
}

/**
 * Marks any pending ('prepared' / 'sent') invitations whose ISO expiration timestamp has passed as 'expired'
 * and clears their token_hash so expired tokens can never be redeemed.
 */
export function expireStaleInvitations(): void {
  const nowIso = new Date().toISOString();
  const staleRows = db
    .prepare("SELECT id FROM invitations WHERE status IN ('prepared', 'sent') AND expires_at <= ?")
    .all(nowIso) as { id: number }[];
  if (staleRows.length === 0) return;

  db.prepare(
    `UPDATE invitations
     SET status = 'expired', token_hash = NULL, updated_at = datetime('now')
     WHERE status IN ('prepared', 'sent') AND expires_at <= ?`
  ).run(nowIso);

  for (const r of staleRows) {
    void syncInvitationRowToSupabaseById(r.id);
  }
}

export interface CreateInvitationParams {
  userId: number | null;
  sourceType: InvitationSourceType;
  sourceId: number | null;
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
  role: InvitableRole;
  jobTitle?: string | null;
  countryId?: number | null;
  countryCode?: string | null;
  countryName?: string | null;
  departmentId?: number | null;
  departmentName?: string | null;
  createdByUserId: number;
  proposerRole?: string;
  proposerName?: string;
  origin: string;
  ttlDays?: number;
}

export interface CreatedInvitationBundle {
  invitationId: number;
  invitationCode: string;
  expiresAt: string;
  activationUrl: string;
  vercelActivationUrl: string;
  whatsappUrl: string;
  status: 'prepared';
}

function generateUniqueInvitationCode(): string {
  for (let i = 0; i < 8; i++) {
    const code = `INV-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
    const existing = db.prepare('SELECT id FROM invitations WHERE invitation_code = ?').get(code);
    if (!existing) return code;
  }
  return `INV-${Date.now().toString(36).toUpperCase()}`;
}

/**
 * Creates a single-use, random, expiring invitation token stored as SHA-256 hash.
 * Revokes prior unactivated ('prepared' / 'sent') tokens for the same user/email so only the newest link works.
 * IMPORTANT: Never pass the returned raw activation token to audit logs or console logs.
 */
export function createInvitationRecord(params: CreateInvitationParams): CreatedInvitationBundle {
  expireStaleInvitations();

  const emailNorm = params.email.trim().toLowerCase();
  const rawToken = crypto.randomBytes(32).toString('hex');
  const tokenHash = hashToken(rawToken);
  const invitationCode = generateUniqueInvitationCode();
  const ttlMs = (params.ttlDays ?? INVITATION_TTL_DAYS) * 24 * 60 * 60 * 1000;
  const expiresAt = new Date(Date.now() + ttlMs).toISOString();

  // Revoke any previous pending invitations for the same user or email
  if (params.userId) {
    db.prepare(
      `UPDATE invitations
       SET status = 'revoked', token_hash = NULL, updated_at = datetime('now')
       WHERE user_id = ? AND status IN ('prepared', 'sent')`
    ).run(params.userId);
  }
  db.prepare(
    `UPDATE invitations
     SET status = 'revoked', token_hash = NULL, updated_at = datetime('now')
     WHERE LOWER(email) = ? AND status IN ('prepared', 'sent')`
  ).run(emailNorm);

  let countryName = params.countryName || null;
  let countryCode = params.countryCode || null;
  if (params.countryId && (!countryName || !countryCode)) {
    const cRow = db.prepare('SELECT name, code FROM countries WHERE id = ?').get(params.countryId) as
      | { name: string; code: string }
      | undefined;
    if (cRow) {
      countryName = countryName || cRow.name;
      countryCode = countryCode || cRow.code;
    }
  }

  let departmentName = params.departmentName || null;
  if (params.departmentId && !departmentName) {
    const dRow = db.prepare('SELECT name FROM departments WHERE id = ?').get(params.departmentId) as
      | { name: string }
      | undefined;
    if (dRow) departmentName = dRow.name;
  }

  let proposerRole = params.proposerRole;
  let proposerName = params.proposerName;
  if (!proposerRole && params.createdByUserId) {
    const uRow = db
      .prepare("SELECT role, first_name || ' ' || last_name AS full_name FROM users WHERE id = ?")
      .get(params.createdByUserId) as { role: string; full_name: string } | undefined;
    if (uRow) {
      proposerRole = uRow.role;
      proposerName = proposerName || uRow.full_name;
    }
  }

  const insert = db
    .prepare(
      `INSERT INTO invitations (
        user_id, source_type, source_id, invitation_code, token_hash,
        first_name, last_name, email, phone, role, job_title,
        country_id, country_code, department_id, status, expires_at, created_by_user_id
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'prepared', ?, ?)`
    )
    .run(
      params.userId,
      params.sourceType,
      params.sourceId,
      invitationCode,
      tokenHash,
      params.firstName.trim(),
      params.lastName.trim(),
      emailNorm,
      params.phone.trim(),
      params.role,
      params.jobTitle?.trim() || null,
      params.countryId ?? null,
      countryCode,
      params.departmentId ?? null,
      expiresAt,
      params.createdByUserId
    );

  const invitationId = Number(insert.lastInsertRowid);

  if (params.sourceType === 'nomination' && params.sourceId) {
    db.prepare(
      `UPDATE nominations
       SET invitation_code = ?, invitation_status = 'prepared', invitation_token_hash = ?, invitation_sent_at = NULL, updated_at = datetime('now')
       WHERE id = ?`
    ).run(invitationCode, tokenHash, params.sourceId);
  } else if (params.sourceType === 'member_request' && params.sourceId) {
    db.prepare(
      `UPDATE member_requests
       SET invitation_code = ?, invitation_status = 'prepared', invitation_token_hash = ?, invitation_sent_at = NULL, updated_at = datetime('now')
       WHERE id = ?`
    ).run(invitationCode, tokenHash, params.sourceId);
  }

  void syncInvitationRowToSupabaseById(invitationId);

  const activationUrl = buildActivationUrl(params.origin, rawToken);
  const vercelOrigin = resolveVercelOrigin();
  const vercelActivationUrl = buildActivationUrl(vercelOrigin, rawToken);
  const whatsappUrl = buildWhatsAppInvitationUrl({
    phone: params.phone.trim(),
    firstName: params.firstName.trim(),
    lastName: params.lastName.trim(),
    role: params.role,
    jobTitle: params.jobTitle?.trim() || null,
    countryName,
    departmentName,
    invitationCode,
    activationUrl,
    vercelActivationUrl: vercelActivationUrl !== activationUrl ? vercelActivationUrl : null,
    expiresAt,
    sourceType: params.sourceType,
    proposerRole,
    proposerName,
  });

  return {
    invitationId,
    invitationCode,
    expiresAt,
    activationUrl,
    vercelActivationUrl,
    whatsappUrl,
    status: 'prepared',
  };
}
