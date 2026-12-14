import crypto from 'crypto';
import type { Request, Response, NextFunction } from 'express';
import { db } from './db.ts';
import type { UserProfile, UserRole } from '../shared/types.ts';

export interface AuthRequest extends Request {
  user?: UserProfile;
  sessionId?: number;
}

export function hashPassword(password: string, existingSalt?: string): { hash: string; salt: string } {
  const salt = existingSalt || crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return { hash: derived, salt };
}

export function verifyPassword(password: string, salt: string, expectedHash: string): boolean {
  const derived = crypto.scryptSync(password, salt, 64);
  const expectedBuf = Buffer.from(expectedHash, 'hex');
  if (derived.length !== expectedBuf.length) {
    return false;
  }
  return crypto.timingSafeEqual(derived, expectedBuf);
}

export function hashToken(raw: string): string {
  return crypto.createHash('sha256').update(raw).digest('hex');
}

export function generateSessionToken(): string {
  return crypto.randomBytes(32).toString('hex');
}

export function generateSixDigitCode(): string {
  return String(crypto.randomInt(100000, 999999));
}

export function getClientIp(req: Request): string {
  const fwd = req.headers['x-forwarded-for'];
  if (typeof fwd === 'string' && fwd.length > 0) {
    return fwd.split(',')[0].trim();
  }
  return req.socket.remoteAddress || '0.0.0.0';
}

export function fetchUserProfileById(userId: number): UserProfile | undefined {
  const row = db
    .prepare(
      `SELECT u.id, u.member_code, u.first_name, u.last_name, u.email, u.phone,
              u.country_id,
              COALESCE(c.code, wc.code, u.country_code) AS country_code,
              COALESCE(c.name, wc.name) AS country_name,
              COALESCE(c.flag_emoji, wc.flag_emoji) AS country_flag,
              COALESCE(c.dial_code, wc.dial_code) AS country_dial_code,
              u.department_id, d.name AS department_name,
              u.role, u.job_title, u.status, u.photo_filename, u.joined_at, u.email_verified, u.created_at, u.updated_at
       FROM users u
       LEFT JOIN countries c ON u.country_id = c.id
       LEFT JOIN world_countries wc ON UPPER(wc.code) = UPPER(COALESCE(c.code, u.country_code))
       LEFT JOIN departments d ON u.department_id = d.id
       WHERE u.id = ?`
    )
    .get(userId) as UserProfile | undefined;
  return row;
}

export function createSessionForUser(userId: number, req: Request): string {
  const rawToken = generateSessionToken();
  const tokenHash = hashToken(rawToken);
  const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();
  const userAgent = String(req.headers['user-agent'] || 'Navigateur Web').slice(0, 220);
  const ip = getClientIp(req);

  db.prepare(
    'INSERT INTO sessions (token_hash, user_id, user_agent, ip_address, expires_at) VALUES (?, ?, ?, ?, ?)'
  ).run(tokenHash, userId, userAgent, ip, expiresAt);

  return rawToken;
}

export function requireAuth(req: AuthRequest, res: Response, next: NextFunction): void {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Authentification requise.' });
    return;
  }

  const rawToken = authHeader.slice('Bearer '.length).trim();
  if (!rawToken) {
    res.status(401).json({ error: 'Jeton de session manquant.' });
    return;
  }

  const tokenHash = hashToken(rawToken);
  const session = db
    .prepare('SELECT id, user_id, expires_at FROM sessions WHERE token_hash = ?')
    .get(tokenHash) as { id: number; user_id: number; expires_at: string } | undefined;

  if (!session) {
    res.status(401).json({ error: 'Session invalide ou expirée.' });
    return;
  }

  if (new Date(session.expires_at).getTime() <= Date.now()) {
    db.prepare('DELETE FROM sessions WHERE id = ?').run(session.id);
    res.status(401).json({ error: 'Session expirée. Veuillez vous reconnecter.' });
    return;
  }

  const user = fetchUserProfileById(session.user_id);
  if (!user) {
    res.status(401).json({ error: 'Compte utilisateur introuvable.' });
    return;
  }

  if (user.status === 'suspended') {
    res.status(403).json({ error: 'Votre compte est actuellement suspendu par la DRH.' });
    return;
  }

  if (user.status === 'archived') {
    res.status(403).json({ error: 'Ce compte a été archivé.' });
    return;
  }

  if (user.status === 'rejected') {
    res.status(403).json({ error: 'Votre demande d’intégration a été refusée par la DRH.' });
    return;
  }

  if (user.status === 'pending_drh_approval') {
    res.status(403).json({
      error: 'Votre acceptation est enregistrée. Votre compte reste en attente de confirmation définitive par la DRH.',
    });
    return;
  }

  if (user.status !== 'active') {
    res.status(403).json({ error: 'Compte en attente de vérification ou d’activation.' });
    return;
  }

  req.user = user;
  req.sessionId = session.id;
  next();
}

export function requireRole(...roles: UserRole[]) {
  return (req: AuthRequest, res: Response, next: NextFunction): void => {
    if (!req.user) {
      res.status(401).json({ error: 'Authentification requise.' });
      return;
    }
    if (!roles.includes(req.user.role)) {
      res.status(403).json({ error: 'Accès refusé : privilèges insuffisants pour cette action.' });
      return;
    }
    next();
  };
}
