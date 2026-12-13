import crypto from 'crypto';
import { Router } from 'express';
import {
  createNotification,
  db,
  generateMemberCode,
  logAudit,
  notifyAllDrh,
  resolveActiveRepresentation,
} from '../db.ts';
import {
  createSessionForUser,
  fetchUserProfileById,
  generateSixDigitCode,
  getClientIp,
  hashPassword,
  hashToken,
  requireAuth,
  verifyPassword,
  type AuthRequest,
} from '../auth.ts';
import { saveUploadedFile, type UploadedFilePayload } from '../uploads.ts';

const router = Router();

// --- PUBLIC ENDPOINTS ---

router.get('/public/countries', (_req, res) => {
  try {
    const countries = db
      .prepare(
        "SELECT id, name, official_name, code, flag_emoji, dial_code, description FROM countries WHERE status = 'active' ORDER BY name ASC"
      )
      .all();
    res.json({ countries });
  } catch (err) {
    console.error('Public countries error:', err);
    res.status(500).json({ error: 'Impossible de charger les représentations nationales actives.' });
  }
});

router.get('/public/overview', (_req, res) => {
  try {
    const countries = db
      .prepare(
        "SELECT id, name, official_name, code, flag_emoji, dial_code, description FROM countries WHERE status = 'active' ORDER BY name ASC"
      )
      .all();
    const departments = db
      .prepare('SELECT id, name, slug, description FROM departments ORDER BY is_default DESC, name ASC')
      .all();
    const openOffersCount = (
      db.prepare("SELECT COUNT(*) as count FROM job_offers WHERE status = 'open'").get() as { count: number }
    ).count;
    const activeMembersCount = (
      db.prepare("SELECT COUNT(*) as count FROM users WHERE status = 'active'").get() as { count: number }
    ).count;
    const activeProjectsCount = (
      db.prepare("SELECT COUNT(*) as count FROM projects WHERE status IN ('en_cours', 'planifie')").get() as { count: number }
    ).count;

    res.json({
      countries,
      departments,
      stats: {
        countriesCount: countries.length,
        departmentsCount: departments.length,
        openOffersCount,
        activeMembersCount,
        activeProjectsCount,
      },
    });
  } catch (err) {
    console.error('Public overview error:', err);
    res.status(500).json({ error: 'Impossible de charger les données publiques.' });
  }
});

router.get('/public/offers', (_req, res) => {
  try {
    const offers = db
      .prepare(
        `SELECT o.id, o.title, o.description, o.country_id,
                COALESCE(c.code, wc.code, o.country_code) AS country_code,
                COALESCE(c.name, wc.name) AS country_name,
                COALESCE(c.flag_emoji, wc.flag_emoji) AS country_flag,
                o.department_id, d.name AS department_name, o.positions_count, o.skills, o.contract_type, o.status, o.created_at
         FROM job_offers o
         LEFT JOIN countries c ON o.country_id = c.id
         LEFT JOIN world_countries wc ON UPPER(wc.code) = UPPER(COALESCE(c.code, o.country_code))
         LEFT JOIN departments d ON o.department_id = d.id
         WHERE o.status = 'open'
         ORDER BY o.created_at DESC`
      )
      .all();
    res.json({ offers });
  } catch (err) {
    console.error('Public offers error:', err);
    res.status(500).json({ error: 'Impossible de charger les offres de recrutement.' });
  }
});

router.post('/public/apply', (req, res) => {
  try {
    const {
      offerId,
      firstName,
      lastName,
      email,
      phone,
      countryId,
      countryCode,
      coverLetter,
      cvFile,
    } = req.body as {
      offerId: number;
      firstName: string;
      lastName: string;
      email: string;
      phone: string;
      countryId?: number | null;
      countryCode?: string | null;
      coverLetter?: string;
      cvFile?: UploadedFilePayload | null;
    };

    if (!offerId || !firstName?.trim() || !lastName?.trim() || !email?.trim() || !phone?.trim()) {
      res.status(400).json({ error: 'Veuillez renseigner tous les champs obligatoires.' });
      return;
    }

    const emailNormalized = email.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailNormalized)) {
      res.status(400).json({ error: 'Adresse e-mail invalide.' });
      return;
    }

    const offer = db
      .prepare("SELECT id, title, status FROM job_offers WHERE id = ? AND status = 'open'")
      .get(offerId) as { id: number; title: string; status: string } | undefined;

    if (!offer) {
      res.status(404).json({ error: 'Cette offre n’est plus ouverte aux candidatures.' });
      return;
    }

    let cvFilename: string | null = null;
    let cvOriginalName: string | null = null;
    if (cvFile && cvFile.base64Data) {
      const saved = saveUploadedFile(cvFile);
      cvFilename = saved.storedName;
      cvOriginalName = saved.originalName;
    }

    if (!countryId && !countryCode?.trim()) {
      res.status(400).json({ error: 'Veuillez sélectionner une représentation nationale iDEVENIR active.' });
      return;
    }

    const resolvedCountry = resolveActiveRepresentation({ countryCode, countryId });
    if (!resolvedCountry) {
      res.status(400).json({ error: 'Le pays sélectionné ne correspond à aucune représentation iDEVENIR active.' });
      return;
    }

    const result = db
      .prepare(
        `INSERT INTO job_applications (offer_id, first_name, last_name, email, phone, country_id, country_code, cv_filename, cv_original_name, cover_letter)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        offerId,
        firstName.trim(),
        lastName.trim(),
        emailNormalized,
        phone.trim(),
        resolvedCountry.countryId,
        resolvedCountry.countryCode,
        cvFilename,
        cvOriginalName,
        coverLetter?.trim() || null
      );

    notifyAllDrh(
      'Nouvelle candidature reçue',
      `${firstName.trim()} ${lastName.trim()} a postulé pour l'offre « ${offer.title} ».`,
      'recruitment'
    );

    logAudit(
      null,
      'PUBLIC_APPLICATION_SUBMITTED',
      'job_application',
      Number(result.lastInsertRowid),
      `Candidature publique pour ${offer.title} (${emailNormalized})`,
      getClientIp(req)
    );

    res.status(201).json({
      message: 'Votre candidature a bien été enregistrée. L’équipe RH iDEVENIR vous contactera après examen.',
      applicationId: Number(result.lastInsertRowid),
    });
  } catch (err) {
    console.error('Public apply error:', err);
    res.status(400).json({
      error: err instanceof Error ? err.message : 'Erreur lors de la soumission de la candidature.',
    });
  }
});

// --- BOOTSTRAP & AUTHENTICATION ---

router.get('/auth/bootstrap-status', (_req, res) => {
  const row = db.prepare("SELECT COUNT(*) as count FROM users WHERE role = 'drh'").get() as { count: number };
  const passcodeRequired = Boolean(process.env.DRH_ADMIN_PASSCODE && process.env.DRH_ADMIN_PASSCODE.trim().length > 0);
  res.json({
    drhInitialized: row.count > 0,
    passcodeRequired,
  });
});

router.post('/auth/bootstrap-drh', (req, res) => {
  try {
    const existingDrh = db.prepare("SELECT COUNT(*) as count FROM users WHERE role = 'drh'").get() as { count: number };
    if (existingDrh.count > 0) {
      res.status(403).json({ error: 'L’espace DRH est déjà initialisé.' });
      return;
    }

    const { firstName, lastName, email, phone, countryId, countryCode, password, confirmPassword, passcode } =
      req.body as {
        firstName: string;
        lastName: string;
        email: string;
        phone: string;
        countryId?: number | null;
        countryCode?: string | null;
        password: string;
        confirmPassword: string;
        passcode?: string;
      };

    const envPasscode = process.env.DRH_ADMIN_PASSCODE?.trim();
    if (envPasscode) {
      const provided = String(passcode || '');
      const a = Buffer.from(envPasscode);
      const b = Buffer.from(provided);
      if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
        res.status(403).json({ error: 'Code d’autorisation DRH invalide.' });
        return;
      }
    }

    if (!firstName?.trim() || !lastName?.trim() || !email?.trim() || !phone?.trim() || !password) {
      res.status(400).json({ error: 'Tous les champs obligatoires doivent être remplis.' });
      return;
    }

    if (password.length < 8) {
      res.status(400).json({ error: 'Le mot de passe doit contenir au moins 8 caractères.' });
      return;
    }
    if (password !== confirmPassword) {
      res.status(400).json({ error: 'Les mots de passe ne correspondent pas.' });
      return;
    }

    const emailNorm = email.trim().toLowerCase();
    const rhDept = db.prepare("SELECT id FROM departments WHERE slug = 'ressources-humaines'").get() as
      | { id: number }
      | undefined;

    const { hash, salt } = hashPassword(password);
    const memberCode = generateMemberCode();
    let resolvedCountryId: number | null = null;
    let resolvedCountryCode: string | null = null;
    if (countryId || countryCode?.trim()) {
      const resolvedCountry = resolveActiveRepresentation({ countryCode, countryId });
      if (!resolvedCountry) {
        res.status(400).json({ error: 'La représentation sélectionnée n’est pas active.' });
        return;
      }
      resolvedCountryId = resolvedCountry.countryId;
      resolvedCountryCode = resolvedCountry.countryCode;
    }

    const insert = db
      .prepare(
        `INSERT INTO users (member_code, first_name, last_name, email, phone, country_id, country_code, department_id, role, job_title, status, password_hash, password_salt, email_verified)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'drh', 'Directrice des Ressources Humaines', 'active', ?, ?, 1)`
      )
      .run(
        memberCode,
        firstName.trim(),
        lastName.trim(),
        emailNorm,
        phone.trim(),
        resolvedCountryId,
        resolvedCountryCode,
        rhDept?.id ?? null,
        hash,
        salt
      );

    const userId = Number(insert.lastInsertRowid);
    const token = createSessionForUser(userId, req);
    const user = fetchUserProfileById(userId);

    logAudit(userId, 'DRH_BOOTSTRAP', 'user', userId, `Initialisation du compte DRH principal (${emailNorm})`, getClientIp(req));

    res.status(201).json({ token, user });
  } catch (err) {
    console.error('Bootstrap DRH error:', err);
    res.status(500).json({ error: 'Erreur lors de l’initialisation du compte DRH.' });
  }
});

router.post('/auth/register', (req, res) => {
  try {
    // IMPORTANT: Never accept role, departmentId, or permissions from public registration!
    const { firstName, lastName, email, phone, countryId, countryCode, password, confirmPassword } = req.body as {
      firstName: string;
      lastName: string;
      email: string;
      phone: string;
      countryId?: number | null;
      countryCode?: string | null;
      password: string;
      confirmPassword: string;
    };

    if (!firstName?.trim() || !lastName?.trim() || !email?.trim() || !phone?.trim() || (!countryId && !countryCode) || !password) {
      res.status(400).json({ error: 'Veuillez renseigner tous les champs requis.' });
      return;
    }

    const emailNorm = email.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailNorm)) {
      res.status(400).json({ error: 'Adresse e-mail invalide.' });
      return;
    }

    if (password.length < 8) {
      res.status(400).json({ error: 'Le mot de passe doit contenir au moins 8 caractères.' });
      return;
    }
    if (password !== confirmPassword) {
      res.status(400).json({ error: 'La confirmation du mot de passe ne correspond pas.' });
      return;
    }

    const resolvedCountry = resolveActiveRepresentation({ countryCode, countryId });
    if (!resolvedCountry) {
      res.status(400).json({ error: 'Veuillez sélectionner une représentation nationale iDEVENIR active.' });
      return;
    }

    const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(emailNorm);
    if (existing) {
      res.status(409).json({ error: 'Un compte existe déjà avec cette adresse e-mail.' });
      return;
    }

    const { hash, salt } = hashPassword(password);
    const verificationCode = generateSixDigitCode();
    const verificationHash = hashToken(verificationCode);
    const verificationExpires = new Date(Date.now() + 30 * 60 * 1000).toISOString();
    const memberCode = generateMemberCode();

    const insert = db
      .prepare(
        `INSERT INTO users (member_code, first_name, last_name, email, phone, country_id, country_code, department_id, role, job_title, status, password_hash, password_salt, email_verified, verification_code_hash, verification_expires_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, NULL, 'membre', 'Membre inscrit', 'pending_verification', ?, ?, 0, ?, ?)`
      )
      .run(
        memberCode,
        firstName.trim(),
        lastName.trim(),
        emailNorm,
        phone.trim(),
        resolvedCountry.countryId,
        resolvedCountry.countryCode,
        hash,
        salt,
        verificationHash,
        verificationExpires
      );

    const userId = Number(insert.lastInsertRowid);

    notifyAllDrh(
      'Nouvelle inscription à affecter',
      `${firstName.trim()} ${lastName.trim()} (${resolvedCountry.countryName}) s'est inscrit(e) et attend une vérification/affectation.`,
      'members'
    );

    logAudit(
      userId,
      'USER_REGISTERED',
      'user',
      userId,
      `Inscription publique (${emailNorm}) - Pays: ${resolvedCountry.countryName} (${resolvedCountry.countryCode})`,
      getClientIp(req)
    );

    res.status(201).json({
      message: 'Compte créé. Veuillez saisir le code de vérification pour activer votre accès.',
      requiresVerification: true,
      email: emailNorm,
      verificationPreviewCode: verificationCode,
    });
  } catch (err) {
    console.error('Register error:', err);
    res.status(500).json({ error: 'Erreur lors de la création du compte.' });
  }
});

router.post('/auth/verify-email', (req, res) => {
  try {
    const { email, code } = req.body as { email: string; code: string };
    if (!email?.trim() || !code?.trim()) {
      res.status(400).json({ error: 'E-mail et code de vérification requis.' });
      return;
    }

    const emailNorm = email.trim().toLowerCase();
    const userRow = db
      .prepare(
        'SELECT id, status, email_verified, verification_code_hash, verification_expires_at FROM users WHERE email = ?'
      )
      .get(emailNorm) as
      | {
          id: number;
          status: string;
          email_verified: number;
          verification_code_hash: string | null;
          verification_expires_at: string | null;
        }
      | undefined;

    if (!userRow || !userRow.verification_code_hash) {
      res.status(400).json({ error: 'Code de vérification invalide ou déjà utilisé.' });
      return;
    }

    if (userRow.verification_expires_at && new Date(userRow.verification_expires_at).getTime() < Date.now()) {
      res.status(400).json({ error: 'Le code de vérification a expiré.' });
      return;
    }

    const candidateHash = hashToken(code.trim());
    const a = Buffer.from(userRow.verification_code_hash, 'hex');
    const b = Buffer.from(candidateHash, 'hex');
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
      res.status(400).json({ error: 'Code de vérification incorrect.' });
      return;
    }

    db.prepare(
      `UPDATE users
       SET email_verified = 1, status = 'active', verification_code_hash = NULL, verification_expires_at = NULL, updated_at = datetime('now')
       WHERE id = ?`
    ).run(userRow.id);

    const token = createSessionForUser(userRow.id, req);
    const user = fetchUserProfileById(userRow.id);

    createNotification(
      userRow.id,
      'Bienvenue sur MY GESTION by iDEVENIR',
      'Votre compte est vérifié. La DRH peut désormais vous affecter à un département et vous attribuer vos missions.',
      'dashboard'
    );
    logAudit(userRow.id, 'EMAIL_VERIFIED', 'user', userRow.id, `Compte vérifié (${emailNorm})`, getClientIp(req));

    res.json({ token, user });
  } catch (err) {
    console.error('Verify email error:', err);
    res.status(500).json({ error: 'Erreur lors de la vérification du compte.' });
  }
});

router.post('/auth/activate-account', (req, res) => {
  try {
    const { token, password, confirmPassword } = req.body as {
      token: string;
      password: string;
      confirmPassword: string;
    };

    if (!token?.trim() || !password) {
      res.status(400).json({ error: 'Jeton d’activation et mot de passe requis.' });
      return;
    }
    if (password.length < 8) {
      res.status(400).json({ error: 'Le mot de passe doit contenir au moins 8 caractères.' });
      return;
    }
    if (password !== confirmPassword) {
      res.status(400).json({ error: 'Les mots de passe ne correspondent pas.' });
      return;
    }

    const tokenHash = hashToken(token.trim());
    const reqRow = db
      .prepare("SELECT * FROM member_requests WHERE invitation_token_hash = ? AND invitation_status != 'activated'")
      .get(tokenHash) as
      | {
          id: number;
          email: string;
          first_name: string;
          last_name: string;
          country_id: number | null;
          department_id: number | null;
          proposed_role: string;
        }
      | undefined;

    if (!reqRow) {
      res.status(400).json({ error: 'Lien d’invitation invalide ou déjà utilisé.' });
      return;
    }

    const userRow = db.prepare('SELECT id, status FROM users WHERE email = ?').get(reqRow.email) as
      | { id: number; status: string }
      | undefined;

    if (!userRow) {
      res.status(404).json({ error: 'Compte associé introuvable.' });
      return;
    }

    const { hash, salt } = hashPassword(password);
    db.prepare(
      `UPDATE users
       SET password_hash = ?, password_salt = ?, status = 'active', email_verified = 1, updated_at = datetime('now')
       WHERE id = ?`
    ).run(hash, salt, userRow.id);

    db.prepare(
      `UPDATE member_requests
       SET invitation_status = 'activated', invitation_token_hash = NULL, updated_at = datetime('now')
       WHERE id = ?`
    ).run(reqRow.id);

    const authToken = createSessionForUser(userRow.id, req);
    const user = fetchUserProfileById(userRow.id);

    createNotification(
      userRow.id,
      'Compte activé avec succès',
      'Bienvenue sur MY GESTION by iDEVENIR. Votre compte institutionnel est désormais pleinement actif.',
      'dashboard'
    );
    logAudit(userRow.id, 'ACCOUNT_ACTIVATED', 'user', userRow.id, `Activation du compte via WhatsApp (${reqRow.email})`, getClientIp(req));

    res.json({ token: authToken, user, message: 'Compte activé avec succès.' });
  } catch (err) {
    console.error('Activate account error:', err);
    res.status(500).json({ error: 'Erreur lors de l’activation du compte.' });
  }
});

router.post('/auth/login', (req, res) => {
  try {
    const { email, password } = req.body as { email: string; password: string };
    if (!email?.trim() || !password) {
      res.status(400).json({ error: 'E-mail et mot de passe requis.' });
      return;
    }

    const emailNorm = email.trim().toLowerCase();
    const row = db
      .prepare('SELECT id, password_hash, password_salt, status FROM users WHERE email = ?')
      .get(emailNorm) as
      | { id: number; password_hash: string; password_salt: string; status: string }
      | undefined;

    if (!row || !verifyPassword(password, row.password_salt, row.password_hash)) {
      res.status(401).json({ error: 'Identifiants incorrects.' });
      return;
    }

    if (row.status === 'pending_verification') {
      res.status(403).json({
        error: 'Votre adresse e-mail n’a pas encore été vérifiée.',
        needsVerification: true,
        email: emailNorm,
      });
      return;
    }

    if (row.status === 'suspended') {
      res.status(403).json({ error: 'Ce compte est suspendu. Veuillez contacter la DRH.' });
      return;
    }

    if (row.status === 'archived') {
      res.status(403).json({ error: 'Ce compte a été archivé.' });
      return;
    }

    const token = createSessionForUser(row.id, req);
    const user = fetchUserProfileById(row.id);

    logAudit(row.id, 'USER_LOGIN', 'session', null, `Connexion réussie (${emailNorm})`, getClientIp(req));

    res.json({ token, user });
  } catch (err) {
    console.error('Login error:', err);
    res.status(500).json({ error: 'Erreur lors de la connexion.' });
  }
});

router.post('/auth/forgot-password', (req, res) => {
  try {
    const { email } = req.body as { email: string };
    if (!email?.trim()) {
      res.status(400).json({ error: 'Adresse e-mail requise.' });
      return;
    }
    const emailNorm = email.trim().toLowerCase();
    const userRow = db
      .prepare('SELECT id, first_name, last_name FROM users WHERE email = ?')
      .get(emailNorm) as { id: number; first_name: string; last_name: string } | undefined;

    if (userRow) {
      notifyAllDrh(
        'Demande de réinitialisation de mot de passe',
        `${userRow.first_name} ${userRow.last_name} (${emailNorm}) demande un code de réinitialisation de mot de passe.`,
        'members'
      );
      logAudit(
        userRow.id,
        'PASSWORD_RESET_REQUESTED',
        'user',
        userRow.id,
        `Demande de réinitialisation soumise pour ${emailNorm}`,
        getClientIp(req)
      );
    }

    res.json({
      message:
        'Si un compte correspond à cette adresse e-mail, la demande a été transmise à la DRH afin de générer un code de réinitialisation sécurisé.',
    });
  } catch (err) {
    console.error('Forgot password error:', err);
    res.status(500).json({ error: 'Erreur lors de la demande de réinitialisation.' });
  }
});

router.post('/auth/reset-password', (req, res) => {
  try {
    const { email, code, newPassword, confirmPassword } = req.body as {
      email: string;
      code: string;
      newPassword: string;
      confirmPassword: string;
    };

    if (!email?.trim() || !code?.trim() || !newPassword) {
      res.status(400).json({ error: 'Tous les champs sont requis.' });
      return;
    }
    if (newPassword.length < 8) {
      res.status(400).json({ error: 'Le nouveau mot de passe doit contenir au moins 8 caractères.' });
      return;
    }
    if (newPassword !== confirmPassword) {
      res.status(400).json({ error: 'Les mots de passe ne correspondent pas.' });
      return;
    }

    const emailNorm = email.trim().toLowerCase();
    const row = db
      .prepare('SELECT id, reset_code_hash, reset_expires_at FROM users WHERE email = ?')
      .get(emailNorm) as { id: number; reset_code_hash: string | null; reset_expires_at: string | null } | undefined;

    if (!row || !row.reset_code_hash) {
      res.status(400).json({ error: 'Code de réinitialisation invalide ou expiré.' });
      return;
    }

    if (row.reset_expires_at && new Date(row.reset_expires_at).getTime() < Date.now()) {
      res.status(400).json({ error: 'Ce code de réinitialisation a expiré.' });
      return;
    }

    const candidateHash = hashToken(code.trim());
    const a = Buffer.from(row.reset_code_hash, 'hex');
    const b = Buffer.from(candidateHash, 'hex');
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
      res.status(400).json({ error: 'Code de réinitialisation incorrect.' });
      return;
    }

    const { hash, salt } = hashPassword(newPassword);
    db.prepare(
      `UPDATE users
       SET password_hash = ?, password_salt = ?, reset_code_hash = NULL, reset_expires_at = NULL, updated_at = datetime('now')
       WHERE id = ?`
    ).run(hash, salt, row.id);

    db.prepare('DELETE FROM sessions WHERE user_id = ?').run(row.id);
    logAudit(row.id, 'PASSWORD_RESET_COMPLETED', 'user', row.id, `Mot de passe réinitialisé (${emailNorm})`, getClientIp(req));

    res.json({ message: 'Votre mot de passe a été réinitialisé. Vous pouvez maintenant vous connecter.' });
  } catch (err) {
    console.error('Reset password error:', err);
    res.status(500).json({ error: 'Erreur lors de la réinitialisation du mot de passe.' });
  }
});

router.get('/auth/me', requireAuth, (req: AuthRequest, res) => {
  res.json({ user: req.user });
});

router.patch('/auth/profile', requireAuth, (req: AuthRequest, res) => {
  try {
    const body = req.body as Record<string, unknown>;
    if (
      body.role !== undefined ||
      body.status !== undefined ||
      body.permissions !== undefined ||
      body.countryId !== undefined ||
      body.country_id !== undefined ||
      body.departmentId !== undefined ||
      body.department_id !== undefined
    ) {
      res.status(403).json({ error: 'Vous n’êtes pas autorisé à modifier votre rôle, statut ou affectation.' });
      return;
    }

    const { firstName, lastName, phone } = req.body as {
      firstName: string;
      lastName: string;
      phone: string;
    };

    if (!firstName?.trim() || !lastName?.trim() || !phone?.trim()) {
      res.status(400).json({ error: 'Nom, prénom et téléphone sont requis.' });
      return;
    }

    db.prepare(
      `UPDATE users SET first_name = ?, last_name = ?, phone = ?, updated_at = datetime('now') WHERE id = ?`
    ).run(firstName.trim(), lastName.trim(), phone.trim(), req.user!.id);

    const updated = fetchUserProfileById(req.user!.id);
    logAudit(req.user!.id, 'PROFILE_UPDATED', 'user', req.user!.id, 'Mise à jour du profil personnel', getClientIp(req));
    res.json({ user: updated });
  } catch (err) {
    console.error('Update profile error:', err);
    res.status(500).json({ error: 'Impossible de mettre à jour le profil.' });
  }
});

router.post('/auth/change-password', requireAuth, (req: AuthRequest, res) => {
  try {
    const { currentPassword, newPassword, confirmPassword } = req.body as {
      currentPassword: string;
      newPassword: string;
      confirmPassword: string;
    };

    if (!currentPassword || !newPassword || newPassword !== confirmPassword) {
      res.status(400).json({ error: 'Vérifiez votre mot de passe actuel et la confirmation.' });
      return;
    }
    if (newPassword.length < 8) {
      res.status(400).json({ error: 'Le nouveau mot de passe doit contenir au moins 8 caractères.' });
      return;
    }

    const row = db
      .prepare('SELECT password_hash, password_salt FROM users WHERE id = ?')
      .get(req.user!.id) as { password_hash: string; password_salt: string };

    if (!verifyPassword(currentPassword, row.password_salt, row.password_hash)) {
      res.status(401).json({ error: 'Mot de passe actuel incorrect.' });
      return;
    }

    const { hash, salt } = hashPassword(newPassword);
    db.prepare("UPDATE users SET password_hash = ?, password_salt = ?, updated_at = datetime('now') WHERE id = ?").run(
      hash,
      salt,
      req.user!.id
    );

    logAudit(req.user!.id, 'PASSWORD_CHANGED', 'user', req.user!.id, 'Changement de mot de passe effectué', getClientIp(req));
    res.json({ message: 'Mot de passe modifié avec succès.' });
  } catch (err) {
    console.error('Change password error:', err);
    res.status(500).json({ error: 'Impossible de modifier le mot de passe.' });
  }
});

router.get('/auth/sessions', requireAuth, (req: AuthRequest, res) => {
  const rows = db
    .prepare(
      'SELECT id, user_agent, ip_address, expires_at, created_at FROM sessions WHERE user_id = ? ORDER BY created_at DESC'
    )
    .all(req.user!.id) as {
    id: number;
    user_agent: string;
    ip_address: string;
    expires_at: string;
    created_at: string;
  }[];

  res.json({
    sessions: rows.map((s) => ({
      ...s,
      is_current: s.id === req.sessionId,
    })),
  });
});

router.delete('/auth/sessions/:id', requireAuth, (req: AuthRequest, res) => {
  const sessionId = Number(req.params.id);
  const existing = db
    .prepare('SELECT id, user_id FROM sessions WHERE id = ?')
    .get(sessionId) as { id: number; user_id: number } | undefined;

  if (!existing || existing.user_id !== req.user!.id) {
    res.status(404).json({ error: 'Session introuvable.' });
    return;
  }

  db.prepare('DELETE FROM sessions WHERE id = ?').run(sessionId);
  logAudit(req.user!.id, 'SESSION_REVOKED', 'session', sessionId, 'Révocation d’une session active', getClientIp(req));
  res.json({ message: 'Session révoquée.' });
});

router.post('/auth/logout', requireAuth, (req: AuthRequest, res) => {
  if (req.sessionId) {
    db.prepare('DELETE FROM sessions WHERE id = ?').run(req.sessionId);
  }
  logAudit(req.user!.id, 'USER_LOGOUT', 'session', req.sessionId ?? null, 'Déconnexion', getClientIp(req));
  res.json({ message: 'Déconnexion réussie.' });
});

export default router;
