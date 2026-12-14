import fs from 'fs';
import { Router } from 'express';
import {
  createNotification,
  db,
  generateMemberCode,
  logAudit,
  notifyAllDrh,
  recordAssignment,
  resolveActiveRepresentation,
} from '../db.ts';
import {
  generateSixDigitCode,
  getClientIp,
  hashPassword,
  requireAuth,
  requireRole,
  type AuthRequest,
} from '../auth.ts';
import { getFileBuffer, resolveSafeUploadPath, saveUploadedFile, type UploadedFilePayload } from '../uploads.ts';
import { createInvitationRecord, expireStaleInvitations, resolveSafeOrigin } from '../invitations.ts';
import type { ApplicationStatus, MissionPriority, MissionStatus, ReportType, UserRole } from '../../shared/types.ts';

const router = Router();
router.use(requireAuth);

// --- RECRUITMENT (DRH) ---
router.get('/recruitment/offers', requireRole('drh'), (_req, res) => {
  const offers = db
    .prepare(
      `SELECT o.*,
              COALESCE(c.code, wc.code, o.country_code) AS country_code,
              COALESCE(c.name, wc.name) AS country_name,
              COALESCE(c.flag_emoji, wc.flag_emoji) AS country_flag,
              d.name AS department_name,
              (SELECT COUNT(*) FROM job_applications a WHERE a.offer_id = o.id) AS applications_count
       FROM job_offers o
       LEFT JOIN countries c ON o.country_id = c.id
       LEFT JOIN world_countries wc ON UPPER(wc.code) = UPPER(COALESCE(c.code, o.country_code))
       LEFT JOIN departments d ON o.department_id = d.id
       ORDER BY o.created_at DESC`
    )
    .all();
  res.json({ offers });
});

router.post('/recruitment/offers', requireRole('drh'), (req: AuthRequest, res) => {
  try {
    const { title, description, countryId, countryCode, departmentId, positionsCount, skills, contractType } =
      req.body as {
        title: string;
        description: string;
        countryId?: number | null;
        countryCode?: string | null;
        departmentId?: number | null;
        positionsCount?: number;
        skills: string;
        contractType?: string;
      };

    if (!title?.trim() || !description?.trim() || !skills?.trim()) {
      res.status(400).json({ error: 'Titre, description et compétences requises sont obligatoires.' });
      return;
    }

    let offerCountryId: number | null = null;
    let offerCountryCode: string | null = null;
    if (countryId || countryCode?.trim()) {
      const resolvedCountry = resolveActiveRepresentation({ countryCode, countryId });
      if (!resolvedCountry) {
        res.status(400).json({ error: 'Veuillez sélectionner une représentation nationale iDEVENIR active.' });
        return;
      }
      offerCountryId = resolvedCountry.countryId;
      offerCountryCode = resolvedCountry.countryCode;
    }

    const result = db
      .prepare(
        `INSERT INTO job_offers (title, description, country_id, country_code, department_id, positions_count, skills, contract_type, status, created_by_user_id)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'open', ?)`
      )
      .run(
        title.trim(),
        description.trim(),
        offerCountryId,
        offerCountryCode,
        departmentId ?? null,
        Math.max(1, Number(positionsCount || 1)),
        skills.trim(),
        contractType?.trim() || 'Engagement / Mission',
        req.user!.id
      );

    const offerId = Number(result.lastInsertRowid);
    logAudit(req.user!.id, 'OFFER_CREATED', 'job_offer', offerId, `Publication offre : ${title.trim()}`, getClientIp(req));
    res.status(201).json({ id: offerId });
  } catch (err) {
    console.error('Create offer error:', err);
    res.status(500).json({ error: 'Erreur lors de la publication de l’offre.' });
  }
});

router.patch('/recruitment/offers/:id', requireRole('drh'), (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    const existing = db.prepare('SELECT * FROM job_offers WHERE id = ?').get(id) as
      | {
          title: string;
          description: string;
          country_id: number | null;
          country_code: string | null;
          department_id: number | null;
          positions_count: number;
          skills: string;
          contract_type: string;
          status: string;
        }
      | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Offre introuvable.' });
      return;
    }

    const { title, description, countryId, countryCode, departmentId, positionsCount, skills, contractType, status } =
      req.body as {
        title?: string;
        description?: string;
        countryId?: number | null;
        countryCode?: string | null;
        departmentId?: number | null;
        positionsCount?: number;
        skills?: string;
        contractType?: string;
        status?: 'open' | 'closed';
      };

    let nextCountryId = existing.country_id;
    let nextCountryCode = existing.country_code;
    if (countryCode !== undefined || countryId !== undefined) {
      if (!countryId && (!countryCode || !countryCode.trim())) {
        nextCountryId = null;
        nextCountryCode = null;
      } else {
        const resolved = resolveActiveRepresentation({ countryCode, countryId });
        if (!resolved) {
          res.status(400).json({ error: 'Veuillez sélectionner une représentation nationale iDEVENIR active.' });
          return;
        }
        nextCountryId = resolved.countryId;
        nextCountryCode = resolved.countryCode;
      }
    }

    db.prepare(
      `UPDATE job_offers
       SET title = ?, description = ?, country_id = ?, country_code = ?, department_id = ?, positions_count = ?, skills = ?, contract_type = ?, status = ?
       WHERE id = ?`
    ).run(
      title?.trim() ?? existing.title,
      description?.trim() ?? existing.description,
      nextCountryId,
      nextCountryCode,
      departmentId !== undefined ? departmentId : existing.department_id,
      positionsCount ? Math.max(1, Number(positionsCount)) : existing.positions_count,
      skills?.trim() ?? existing.skills,
      contractType?.trim() ?? existing.contract_type,
      status ?? existing.status,
      id
    );

    logAudit(req.user!.id, 'OFFER_UPDATED', 'job_offer', id, `Mise à jour offre #${id}`, getClientIp(req));
    res.json({ message: 'Offre mise à jour.' });
  } catch (err) {
    console.error('Update offer error:', err);
    res.status(500).json({ error: 'Erreur lors de la mise à jour de l’offre.' });
  }
});

router.get('/recruitment/applications', requireRole('drh'), (req, res) => {
  const { offerId, status } = req.query as Record<string, string | undefined>;
  const conditions: string[] = [];
  const params: (string | number)[] = [];

  if (offerId) {
    conditions.push('a.offer_id = ?');
    params.push(Number(offerId));
  }
  if (status) {
    conditions.push('a.status = ?');
    params.push(status);
  }

  const whereSql = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
  const applications = db
    .prepare(
      `SELECT a.*, o.title AS offer_title,
              COALESCE(c.code, wc.code, a.country_code) AS country_code,
              COALESCE(c.name, wc.name) AS country_name,
              COALESCE(c.flag_emoji, wc.flag_emoji) AS country_flag
       FROM job_applications a
       JOIN job_offers o ON a.offer_id = o.id
       LEFT JOIN countries c ON a.country_id = c.id
       LEFT JOIN world_countries wc ON UPPER(wc.code) = UPPER(COALESCE(c.code, a.country_code))
       ${whereSql}
       ORDER BY a.created_at DESC`
    )
    .all(...params);

  res.json({ applications });
});

router.get('/recruitment/applications/:id/cv', requireRole('drh'), async (req, res) => {
  const id = Number(req.params.id);
  const app = db
    .prepare('SELECT cv_filename, cv_original_name FROM job_applications WHERE id = ?')
    .get(id) as { cv_filename: string | null; cv_original_name: string | null } | undefined;

  if (!app || !app.cv_filename) {
    res.status(404).json({ error: 'Aucun CV joint pour cette candidature.' });
    return;
  }

  const fileData = await getFileBuffer(app.cv_filename);
  if (!fileData) {
    res.status(404).json({ error: 'Fichier CV introuvable sur le serveur ou dans Supabase.' });
    return;
  }

  res.setHeader('Content-Type', fileData.mimeType || 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename="${encodeURIComponent(app.cv_original_name || 'cv.pdf')}"`);
  res.send(fileData.buffer);
});

router.patch('/recruitment/applications/:id', requireRole('drh'), (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    const { status, internalNotes } = req.body as { status?: ApplicationStatus; internalNotes?: string };
    const existing = db.prepare('SELECT * FROM job_applications WHERE id = ?').get(id) as
      | { status: string; internal_notes: string | null }
      | undefined;

    if (!existing) {
      res.status(404).json({ error: 'Candidature introuvable.' });
      return;
    }

    db.prepare(
      `UPDATE job_applications SET status = ?, internal_notes = ?, updated_at = datetime('now') WHERE id = ?`
    ).run(status ?? existing.status, internalNotes !== undefined ? internalNotes : existing.internal_notes, id);

    logAudit(
      req.user!.id,
      'APPLICATION_UPDATED',
      'job_application',
      id,
      `Candidature #${id} -> statut ${status ?? existing.status}`,
      getClientIp(req)
    );
    res.json({ message: 'Candidature mise à jour.' });
  } catch (err) {
    console.error('Update application error:', err);
    res.status(500).json({ error: 'Erreur lors de la mise à jour de la candidature.' });
  }
});

router.post('/recruitment/applications/:id/convert', requireRole('drh'), (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    const { countryId, countryCode, departmentId, role, jobTitle, origin } = req.body as {
      countryId?: number | null;
      countryCode?: string | null;
      departmentId: number | null;
      role?: UserRole;
      jobTitle?: string;
      origin?: string;
    };

    const app = db.prepare('SELECT * FROM job_applications WHERE id = ?').get(id) as
      | {
          id: number;
          offer_id: number;
          first_name: string;
          last_name: string;
          email: string;
          phone: string;
          country_id: number | null;
          country_code: string | null;
          status: string;
          converted_user_id: number | null;
        }
      | undefined;

    if (!app) {
      res.status(404).json({ error: 'Candidature introuvable.' });
      return;
    }
    if (app.status !== 'acceptee') {
      res.status(400).json({ error: 'Seule une candidature acceptée peut être convertie en membre.' });
      return;
    }
    if (app.converted_user_id) {
      res.status(409).json({ error: 'Ce candidat a déjà été converti en membre.' });
      return;
    }

    if (db.prepare('SELECT id FROM users WHERE email = ?').get(app.email)) {
      res.status(409).json({ error: 'Un compte utilisateur existe déjà avec cet e-mail.' });
      return;
    }

    const targetCountryId = countryId !== undefined ? countryId : app.country_id;
    const targetCountryCode = countryCode !== undefined ? countryCode : app.country_code;
    const resolvedCountry = resolveActiveRepresentation({
      countryCode: targetCountryCode,
      countryId: targetCountryId,
    });
    if (!resolvedCountry) {
      res.status(400).json({
        error: 'Veuillez sélectionner une représentation nationale iDEVENIR active pour intégrer ce candidat.',
      });
      return;
    }

    const memberCode = generateMemberCode();
    const safeRole: 'president_national' | 'responsable_departement' | 'membre' =
      role === 'president_national' || role === 'responsable_departement' || role === 'membre' ? role : 'membre';
    const effectiveJobTitle = jobTitle?.trim() || 'Nouveau membre recruté';

    const insertUser = db
      .prepare(
        `INSERT INTO users (member_code, first_name, last_name, email, phone, country_id, country_code, department_id, role, job_title, status, joined_at, password_hash, password_salt, email_verified)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending_activation', date('now'), '', '', 0)`
      )
      .run(
        memberCode,
        app.first_name,
        app.last_name,
        app.email.toLowerCase(),
        app.phone,
        resolvedCountry.countryId,
        resolvedCountry.countryCode,
        departmentId ?? null,
        safeRole,
        effectiveJobTitle
      );

    const newUserId = Number(insertUser.lastInsertRowid);
    if (safeRole === 'president_national') {
      db.prepare('UPDATE countries SET president_user_id = ? WHERE id = ?').run(newUserId, resolvedCountry.countryId);
    }

    recordAssignment(
      newUserId,
      resolvedCountry.countryId,
      departmentId ?? null,
      safeRole,
      effectiveJobTitle,
      req.user!.id,
      'Intégration suite à recrutement',
      resolvedCountry.countryCode
    );
    db.prepare("UPDATE job_applications SET converted_user_id = ?, updated_at = datetime('now') WHERE id = ?").run(
      newUserId,
      id
    );

    const invBundle = createInvitationRecord({
      userId: newUserId,
      sourceType: 'recruitment',
      sourceId: id,
      firstName: app.first_name,
      lastName: app.last_name,
      email: app.email,
      phone: app.phone,
      role: safeRole,
      jobTitle: effectiveJobTitle,
      countryId: resolvedCountry.countryId,
      countryCode: resolvedCountry.countryCode,
      countryName: resolvedCountry.countryName,
      departmentId: departmentId ?? null,
      createdByUserId: req.user!.id,
      origin: resolveSafeOrigin(origin, req),
    });

    logAudit(
      req.user!.id,
      'CANDIDATE_CONVERTED',
      'job_application',
      id,
      `Candidat approuvé -> Membre ${memberCode} (#${newUserId}), invitation ${invBundle.invitationCode}`,
      getClientIp(req)
    );

    res.status(201).json({
      message: 'Candidat approuvé. Lien d’activation sécurisé généré pour WhatsApp.',
      userId: newUserId,
      memberCode,
      invitationCode: invBundle.invitationCode,
      invitationId: invBundle.invitationId,
      expiresAt: invBundle.expiresAt,
      activationUrl: invBundle.activationUrl,
      vercelActivationUrl: invBundle.vercelActivationUrl,
      whatsappUrl: invBundle.whatsappUrl,
    });
  } catch (err) {
    console.error('Convert candidate error:', err);
    res.status(500).json({ error: 'Erreur lors de la conversion en membre.' });
  }
});

// --- MISSIONS & OBJECTIFS (STRICT TARGETING) ---
function enrichMissions(rows: Record<string, unknown>[]) {
  const stmtAssignees = db.prepare(
    `SELECT ma.user_id, u.first_name || ' ' || u.last_name AS full_name, u.member_code, u.role, ma.task_note, ma.completed
     FROM mission_assignees ma
     JOIN users u ON ma.user_id = u.id
     WHERE ma.mission_id = ?`
  );
  return rows.map((m) => ({
    ...m,
    assignees: stmtAssignees.all(Number(m.id)),
  }));
}

router.get('/missions', (req: AuthRequest, res) => {
  try {
    const user = req.user!;
    const { status, priority, search } = req.query as Record<string, string | undefined>;
    const conditions: string[] = [];
    const params: (string | number)[] = [];

    if (user.role === 'president_national') {
      conditions.push('m.country_id = ?');
      params.push(user.country_id ?? -1);
    } else if (user.role === 'responsable_departement') {
      conditions.push('m.country_id = ? AND m.department_id = ?');
      params.push(user.country_id ?? -1, user.department_id ?? -1);
    } else if (user.role === 'membre') {
      conditions.push('(m.manager_user_id = ? OR EXISTS (SELECT 1 FROM mission_assignees ma WHERE ma.mission_id = m.id AND ma.user_id = ?))');
      params.push(user.id, user.id);
    }

    if (status) {
      conditions.push('m.status = ?');
      params.push(status);
    }
    if (priority) {
      conditions.push('m.priority = ?');
      params.push(priority);
    }
    if (search && search.trim()) {
      const q = `%${search.trim()}%`;
      conditions.push('(m.title LIKE ? OR m.description LIKE ?)');
      params.push(q, q);
    }

    const whereSql = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const rows = db
      .prepare(
        `SELECT m.*, c.name AS country_name, d.name AS department_name,
                u.first_name || ' ' || u.last_name AS manager_name
         FROM missions m
         JOIN countries c ON m.country_id = c.id
         JOIN departments d ON m.department_id = d.id
         JOIN users u ON m.manager_user_id = u.id
         ${whereSql}
         ORDER BY m.due_date ASC, m.created_at DESC`
      )
      .all(...params) as Record<string, unknown>[];

    res.json({ missions: enrichMissions(rows) });
  } catch (err) {
    console.error('List missions error:', err);
    res.status(500).json({ error: 'Impossible de charger les missions.' });
  }
});

router.get('/missions/eligible-recipients', (req: AuthRequest, res) => {
  const user = req.user!;
  const countryId = req.query.countryId ? Number(req.query.countryId) : user.country_id;
  const departmentId = req.query.departmentId ? Number(req.query.departmentId) : user.department_id;

  if (user.role === 'membre') {
    res.json({ recipients: [] });
    return;
  }

  let query =
    "SELECT id, member_code, first_name, last_name, role, country_id, department_id FROM users WHERE status = 'active'";
  const params: (string | number)[] = [];

  if (user.role === 'president_national') {
    query += ' AND country_id = ?';
    params.push(user.country_id ?? -1);
    if (departmentId) {
      query += ' AND department_id = ?';
      params.push(departmentId);
    }
  } else if (user.role === 'responsable_departement') {
    query += ' AND country_id = ? AND department_id = ?';
    params.push(user.country_id ?? -1, user.department_id ?? -1);
  } else {
    // DRH
    if (countryId) {
      query += ' AND country_id = ?';
      params.push(countryId);
    }
    if (departmentId) {
      query += ' AND department_id = ?';
      params.push(departmentId);
    }
  }

  query += ' ORDER BY last_name ASC';
  const recipients = db.prepare(query).all(...params);
  res.json({ recipients });
});

router.post(
  '/missions',
  requireRole('drh', 'president_national', 'responsable_departement'),
  async (req: AuthRequest, res) => {
    try {
      const user = req.user!;
      const {
        title,
        description,
        countryId,
        departmentId,
        managerUserId,
        assigneeIds,
        startDate,
        dueDate,
        priority,
        expectedResult,
        attachment,
      } = req.body as {
        title: string;
        description: string;
        countryId: number;
        departmentId: number;
        managerUserId?: number;
        assigneeIds: number[];
        startDate: string;
        dueDate: string;
        priority: MissionPriority;
        expectedResult: string;
        attachment?: UploadedFilePayload | null;
      };

      const targetCountry = user.role === 'drh' ? Number(countryId) : user.country_id;
      const targetDept = user.role === 'responsable_departement' ? user.department_id : Number(departmentId);

      if (!title?.trim() || !description?.trim() || !targetCountry || !targetDept || !startDate || !dueDate || !expectedResult?.trim()) {
        res.status(400).json({ error: 'Tous les champs de la mission sont obligatoires.' });
        return;
      }

      if (!Array.isArray(assigneeIds) || assigneeIds.length === 0) {
        res.status(400).json({
          error: 'Une mission doit cibler explicitement au moins un destinataire autorisé (aucune diffusion générale).',
        });
        return;
      }

      let attachmentName: string | null = null;
      let attachmentPath: string | null = null;
      if (attachment && attachment.base64Data) {
        const saved = await saveUploadedFile(attachment);
        attachmentName = saved.originalName;
        attachmentPath = saved.storedName;
      }

      const effectiveManagerId = managerUserId || user.id;

      const insert = db
        .prepare(
          `INSERT INTO missions (title, description, country_id, department_id, manager_user_id, created_by_user_id, start_date, due_date, priority, expected_result, status, attachment_name, attachment_path)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'a_faire', ?, ?)`
        )
        .run(
          title.trim(),
          description.trim(),
          targetCountry,
          targetDept,
          effectiveManagerId,
          user.id,
          startDate,
          dueDate,
          priority || 'moyenne',
          expectedResult.trim(),
          attachmentName,
          attachmentPath
        );

      const missionId = Number(insert.lastInsertRowid);
      const insertAssignee = db.prepare(
        'INSERT OR IGNORE INTO mission_assignees (mission_id, user_id) VALUES (?, ?)'
      );

      for (const uid of assigneeIds) {
        const recipient = db
          .prepare("SELECT id, country_id, department_id FROM users WHERE id = ? AND status = 'active'")
          .get(Number(uid)) as { id: number; country_id: number | null; department_id: number | null } | undefined;

        if (!recipient) continue;
        if (user.role === 'president_national' && recipient.country_id !== user.country_id) continue;
        if (
          user.role === 'responsable_departement' &&
          (recipient.country_id !== user.country_id || recipient.department_id !== user.department_id)
        ) {
          continue;
        }

        insertAssignee.run(missionId, recipient.id);
        createNotification(
          recipient.id,
          'Nouvelle mission assignée',
          `Vous avez reçu la mission « ${title.trim()} » (échéance : ${dueDate}).`,
          'missions'
        );
      }

      logAudit(
        user.id,
        'MISSION_CREATED',
        'mission',
        missionId,
        `Mission « ${title.trim()} » créée pour ${assigneeIds.length} destinataire(s)`,
        getClientIp(req)
      );

      res.status(201).json({ id: missionId });
    } catch (err) {
      console.error('Create mission error:', err);
      res.status(400).json({ error: err instanceof Error ? err.message : 'Erreur lors de la création de la mission.' });
    }
  }
);

router.get('/missions/:id/attachment', async (req: AuthRequest, res) => {
  const id = Number(req.params.id);
  const mission = db.prepare('SELECT attachment_name, attachment_path FROM missions WHERE id = ?').get(id) as
    | { attachment_name: string | null; attachment_path: string | null }
    | undefined;

  if (!mission || !mission.attachment_path) {
    res.status(404).json({ error: 'Pièce jointe introuvable pour cette mission.' });
    return;
  }

  const fileData = await getFileBuffer(mission.attachment_path);
  if (!fileData) {
    res.status(404).json({ error: 'Fichier physique introuvable sur le serveur ou dans Supabase.' });
    return;
  }

  res.setHeader('Content-Type', fileData.mimeType || 'application/octet-stream');
  res.setHeader(
    'Content-Disposition',
    `attachment; filename="${encodeURIComponent(mission.attachment_name || 'mission-piece-jointe.pdf')}"`
  );
  res.send(fileData.buffer);
});

router.patch('/missions/:id', (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    const user = req.user!;
    const mission = db.prepare('SELECT * FROM missions WHERE id = ?').get(id) as
      | {
          id: number;
          country_id: number;
          department_id: number;
          manager_user_id: number;
          status: MissionStatus;
        }
      | undefined;

    if (!mission) {
      res.status(404).json({ error: 'Mission introuvable.' });
      return;
    }

    const isAssignee = Boolean(
      db.prepare('SELECT 1 FROM mission_assignees WHERE mission_id = ? AND user_id = ?').get(id, user.id)
    );

    const hasAccess =
      user.role === 'drh' ||
      (user.role === 'president_national' && mission.country_id === user.country_id) ||
      (user.role === 'responsable_departement' &&
        mission.country_id === user.country_id &&
        mission.department_id === user.department_id) ||
      mission.manager_user_id === user.id ||
      isAssignee;

    if (!hasAccess) {
      res.status(403).json({ error: 'Accès interdit à cette mission.' });
      return;
    }

    const { status, toggleMyCompletion, taskNote } = req.body as {
      status?: MissionStatus;
      toggleMyCompletion?: boolean;
      taskNote?: string;
    };

    if (status) {
      db.prepare("UPDATE missions SET status = ?, updated_at = datetime('now') WHERE id = ?").run(status, id);
    }

    if (toggleMyCompletion !== undefined && isAssignee) {
      db.prepare('UPDATE mission_assignees SET completed = ?, task_note = COALESCE(?, task_note) WHERE mission_id = ? AND user_id = ?').run(
        toggleMyCompletion ? 1 : 0,
        taskNote ?? null,
        id,
        user.id
      );
    }

    logAudit(user.id, 'MISSION_UPDATED', 'mission', id, `Mise à jour mission #${id}`, getClientIp(req));
    res.json({ message: 'Mission mise à jour.' });
  } catch (err) {
    console.error('Update mission error:', err);
    res.status(500).json({ error: 'Erreur lors de la mise à jour de la mission.' });
  }
});

// --- REPORTS & VALIDATION CIRCUIT ---
router.get('/reports', (req: AuthRequest, res) => {
  try {
    const user = req.user!;
    const { type, stage, search } = req.query as Record<string, string | undefined>;
    const conditions: string[] = [];
    const params: (string | number)[] = [];

    if (user.role === 'president_national') {
      conditions.push('r.country_id = ?');
      params.push(user.country_id ?? -1);
    } else if (user.role === 'responsable_departement') {
      conditions.push('r.country_id = ? AND r.department_id = ?');
      params.push(user.country_id ?? -1, user.department_id ?? -1);
    } else if (user.role === 'membre') {
      conditions.push('r.author_user_id = ?');
      params.push(user.id);
    }

    if (type) {
      conditions.push('r.type = ?');
      params.push(type);
    }
    if (stage) {
      conditions.push('r.validation_stage = ?');
      params.push(stage);
    }
    if (search && search.trim()) {
      const q = `%${search.trim()}%`;
      conditions.push('(r.title LIKE ? OR r.period LIKE ? OR r.activities_done LIKE ?)');
      params.push(q, q, q);
    }

    const whereSql = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const reports = db
      .prepare(
        `SELECT r.*, u.first_name || ' ' || u.last_name AS author_name, u.role AS author_role,
                c.name AS country_name, d.name AS department_name
         FROM reports r
         JOIN users u ON r.author_user_id = u.id
         JOIN countries c ON r.country_id = c.id
         LEFT JOIN departments d ON r.department_id = d.id
         ${whereSql}
         ORDER BY r.created_at DESC`
      )
      .all(...params);

    res.json({ reports });
  } catch (err) {
    console.error('Reports list error:', err);
    res.status(500).json({ error: 'Impossible de charger les rapports.' });
  }
});

router.get('/reports/synthesis', requireRole('drh'), (_req, res) => {
  const byCountry = db
    .prepare(
      `SELECT c.name AS country_name, c.flag_emoji, COUNT(r.id) AS total_reports,
              SUM(CASE WHEN r.validation_stage = 'valide' THEN 1 ELSE 0 END) AS validated_reports,
              SUM(CASE WHEN r.validation_stage = 'en_attente_drh' THEN 1 ELSE 0 END) AS pending_drh
       FROM countries c
       LEFT JOIN reports r ON r.country_id = c.id
       GROUP BY c.id
       ORDER BY total_reports DESC`
    )
    .all();

  const byDepartment = db
    .prepare(
      `SELECT d.name AS department_name, COUNT(r.id) AS total_reports,
              SUM(CASE WHEN r.validation_stage = 'valide' THEN 1 ELSE 0 END) AS validated_reports
       FROM departments d
       LEFT JOIN reports r ON r.department_id = d.id
       GROUP BY d.id
       ORDER BY total_reports DESC`
    )
    .all();

  res.json({ byCountry, byDepartment });
});

router.post('/reports', async (req: AuthRequest, res) => {
  try {
    const user = req.user!;
    const {
      title,
      type,
      countryId,
      departmentId,
      period,
      activitiesDone,
      results,
      difficulties,
      unmetObjectives,
      nextActions,
      attachment,
    } = req.body as {
      title: string;
      type: ReportType;
      countryId?: number;
      departmentId?: number | null;
      period: string;
      activitiesDone: string;
      results: string;
      difficulties?: string;
      unmetObjectives?: string;
      nextActions: string;
      attachment?: UploadedFilePayload | null;
    };

    const effectiveCountry = user.role === 'drh' ? Number(countryId) : user.country_id;
    const effectiveDept =
      user.role === 'responsable_departement' || user.role === 'membre'
        ? user.department_id
        : departmentId ?? null;

    if (!title?.trim() || !effectiveCountry || !period?.trim() || !activitiesDone?.trim() || !results?.trim() || !nextActions?.trim()) {
      res.status(400).json({ error: 'Veuillez renseigner tous les champs obligatoires du rapport.' });
      return;
    }

    let attachmentName: string | null = null;
    let attachmentPath: string | null = null;
    if (attachment && attachment.base64Data) {
      const saved = await saveUploadedFile(attachment);
      attachmentName = saved.originalName;
      attachmentPath = saved.storedName;
    }

    // Circuit: Responsable départemental -> Président national -> DRH
    let initialStage = 'en_attente_responsable';
    if (user.role === 'responsable_departement') {
      initialStage = 'en_attente_president';
    } else if (user.role === 'president_national') {
      initialStage = 'en_attente_drh';
    } else if (user.role === 'drh') {
      initialStage = 'valide';
    }

    const insert = db
      .prepare(
        `INSERT INTO reports (title, type, author_user_id, country_id, department_id, period, activities_done, results, difficulties, unmet_objectives, next_actions, attachment_name, attachment_path, validation_stage)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        title.trim(),
        type || 'hebdomadaire',
        user.id,
        effectiveCountry,
        effectiveDept,
        period.trim(),
        activitiesDone.trim(),
        results.trim(),
        difficulties?.trim() || '',
        unmetObjectives?.trim() || '',
        nextActions.trim(),
        attachmentName,
        attachmentPath,
        initialStage
      );

    const reportId = Number(insert.lastInsertRowid);

    if (initialStage === 'en_attente_responsable' && effectiveDept) {
      const heads = db
        .prepare(
          "SELECT id FROM users WHERE country_id = ? AND department_id = ? AND role = 'responsable_departement' AND status = 'active'"
        )
        .all(effectiveCountry, effectiveDept) as { id: number }[];
      for (const h of heads) {
        createNotification(h.id, 'Nouveau rapport à valider', `${user.first_name} ${user.last_name} a soumis « ${title.trim()} ».`, 'reports');
      }
    } else if (initialStage === 'en_attente_president') {
      const presidents = db
        .prepare("SELECT id FROM users WHERE country_id = ? AND role = 'president_national' AND status = 'active'")
        .all(effectiveCountry) as { id: number }[];
      for (const p of presidents) {
        createNotification(p.id, 'Rapport départemental à viser', `Le rapport « ${title.trim()} » attend votre validation nationale.`, 'reports');
      }
    } else if (initialStage === 'en_attente_drh') {
      notifyAllDrh('Rapport national soumis', `Le rapport « ${title.trim()} » attend la validation finale de la DRH.`, 'reports');
    }

    logAudit(user.id, 'REPORT_SUBMITTED', 'report', reportId, `Rapport « ${title.trim()} » (${initialStage})`, getClientIp(req));
    res.status(201).json({ id: reportId, validationStage: initialStage });
  } catch (err) {
    console.error('Create report error:', err);
    res.status(400).json({ error: err instanceof Error ? err.message : 'Erreur lors de la création du rapport.' });
  }
});

router.get('/reports/:id/attachment', async (req: AuthRequest, res) => {
  const id = Number(req.params.id);
  const report = db.prepare('SELECT attachment_name, attachment_path FROM reports WHERE id = ?').get(id) as
    | { attachment_name: string | null; attachment_path: string | null }
    | undefined;

  if (!report || !report.attachment_path) {
    res.status(404).json({ error: 'Pièce jointe introuvable pour ce rapport.' });
    return;
  }

  const fileData = await getFileBuffer(report.attachment_path);
  if (!fileData) {
    res.status(404).json({ error: 'Fichier physique introuvable sur le serveur ou dans Supabase.' });
    return;
  }

  res.setHeader('Content-Type', fileData.mimeType || 'application/octet-stream');
  res.setHeader(
    'Content-Disposition',
    `attachment; filename="${encodeURIComponent(report.attachment_name || 'rapport-piece-jointe.pdf')}"`
  );
  res.send(fileData.buffer);
});

router.patch(
  '/reports/:id/validate',
  requireRole('drh', 'president_national', 'responsable_departement'),
  (req: AuthRequest, res) => {
    try {
      const id = Number(req.params.id);
      const user = req.user!;
      const { decision, comment } = req.body as { decision: 'approve' | 'reject'; comment?: string };

      const report = db.prepare('SELECT * FROM reports WHERE id = ?').get(id) as
        | {
            id: number;
            title: string;
            author_user_id: number;
            country_id: number;
            department_id: number | null;
            validation_stage: string;
          }
        | undefined;

      if (!report) {
        res.status(404).json({ error: 'Rapport introuvable.' });
        return;
      }

      if (user.role === 'responsable_departement') {
        if (
          report.country_id !== user.country_id ||
          report.department_id !== user.department_id ||
          report.validation_stage !== 'en_attente_responsable'
        ) {
          res.status(403).json({ error: 'Vous ne pouvez pas valider ce rapport à cette étape.' });
          return;
        }
        const nextStage = decision === 'approve' ? 'en_attente_president' : 'refuse';
        db.prepare(
          "UPDATE reports SET validation_stage = ?, responsable_comment = ?, updated_at = datetime('now') WHERE id = ?"
        ).run(nextStage, comment?.trim() || null, id);

        if (decision === 'approve') {
          const presidents = db
            .prepare("SELECT id FROM users WHERE country_id = ? AND role = 'president_national' AND status = 'active'")
            .all(report.country_id) as { id: number }[];
          for (const p of presidents) {
            createNotification(p.id, 'Rapport transmis pour visa national', `« ${report.title} » attend votre validation.`, 'reports');
          }
        } else {
          createNotification(report.author_user_id, 'Rapport refusé par le responsable', `Motif : ${comment?.trim() || 'Non précisé'}`, 'reports');
        }
      } else if (user.role === 'president_national') {
        if (
          report.country_id !== user.country_id ||
          !['en_attente_president', 'en_attente_responsable'].includes(report.validation_stage)
        ) {
          res.status(403).json({ error: 'Vous ne pouvez pas valider ce rapport à cette étape.' });
          return;
        }
        const nextStage = decision === 'approve' ? 'en_attente_drh' : 'refuse';
        db.prepare(
          "UPDATE reports SET validation_stage = ?, president_comment = ?, updated_at = datetime('now') WHERE id = ?"
        ).run(nextStage, comment?.trim() || null, id);

        if (decision === 'approve') {
          notifyAllDrh('Rapport validé au niveau national', `Le rapport « ${report.title} » est prêt pour validation DRH.`, 'reports');
        } else {
          createNotification(report.author_user_id, 'Rapport refusé par le Président national', `Motif : ${comment?.trim() || 'Non précisé'}`, 'reports');
        }
      } else {
        // DRH
        const nextStage = decision === 'approve' ? 'valide' : 'refuse';
        db.prepare(
          "UPDATE reports SET validation_stage = ?, drh_comment = ?, updated_at = datetime('now') WHERE id = ?"
        ).run(nextStage, comment?.trim() || null, id);
        createNotification(
          report.author_user_id,
          decision === 'approve' ? 'Rapport validé par la DRH' : 'Rapport refusé par la DRH',
          `« ${report.title} » : ${comment?.trim() || nextStage}`,
          'reports'
        );
      }

      logAudit(user.id, 'REPORT_VALIDATED', 'report', id, `Décision ${decision} par ${user.role}`, getClientIp(req));
      res.json({ message: 'Validation enregistrée.' });
    } catch (err) {
      console.error('Validate report error:', err);
      res.status(500).json({ error: 'Erreur lors de la validation du rapport.' });
    }
  }
);

// --- NOMINATIONS & LETTRES DE MISSION (V2) ---
function buildNominationLetter(nom: {
  id: number;
  first_name: string;
  last_name: string;
  member_code: string;
  job_title: string;
  nomination_category: string;
  proposed_role: UserRole;
  country_name: string;
  department_name: string | null;
  justification: string;
  responsibilities: string | null;
  mandate_duration: string | null;
  nomination_date: string | null;
}) {
  const year = new Date().getFullYear();
  const ref = `LM-IDV-${year}-${String(nom.id).padStart(4, '0')}`;
  const categoryLabel =
    nom.nomination_category === 'president_national'
      ? 'Président National'
      : nom.nomination_category === 'responsable_departement'
        ? 'Responsable de Département'
        : nom.nomination_category === 'coordinateur'
          ? 'Coordinateur'
          : 'Responsable institutionnel';
  const dateLabel = nom.nomination_date || new Date().toISOString().slice(0, 10);
  const mandateLabel = nom.mandate_duration || 'Indéterminée';
  const respText = nom.responsibilities || nom.justification;

  const letterBody = `LETTRE DE MISSION OFFICIELLE — Réf. ${ref}
Date d'effet : ${dateLabel} · Durée du mandat : ${mandateLabel}

L'organisation iDEVENIR, par décision de la Direction des Ressources Humaines, nomme officiellement ${nom.first_name} ${nom.last_name} (${nom.member_code}) aux fonctions de ${nom.job_title} (${categoryLabel}), au sein de la représentation nationale ${nom.country_name}${nom.department_name ? ` — Département ${nom.department_name}` : ''}.

Objet et responsabilités principales :
${respText}

Motivation et cadre institutionnel :
${nom.justification}

Fait pour servir et valoir ce que de droit.
La Direction des Ressources Humaines — MY GESTION by iDEVENIR.`;

  return { ref, letterBody };
}

router.get('/nominations', (req: AuthRequest, res) => {
  expireStaleInvitations();
  const user = req.user!;
  const { category, status } = req.query as Record<string, string | undefined>;
  const conditions: string[] = [];
  const params: (string | number)[] = [];

  if (user.role === 'president_national') {
    conditions.push('n.country_id = ?');
    params.push(user.country_id ?? -1);
  } else if (user.role !== 'drh') {
    conditions.push('n.candidate_user_id = ?');
    params.push(user.id);
  }

  if (category) {
    conditions.push('n.nomination_category = ?');
    params.push(category);
  }
  if (status) {
    conditions.push('n.status = ?');
    params.push(status);
  }

  const whereSql = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
  const nominations = db
    .prepare(
      `SELECT n.*,
              cu.first_name || ' ' || cu.last_name AS candidate_name,
              cu.member_code AS candidate_code,
              cu.phone AS candidate_phone,
              cu.email AS candidate_email,
              pu.first_name || ' ' || pu.last_name AS proposed_by_name,
              c.name AS country_name, d.name AS department_name,
              inv.id AS invitation_id,
              COALESCE(inv.status, n.invitation_status) AS invitation_status,
              COALESCE(inv.invitation_code, n.invitation_code) AS invitation_code,
              inv.expires_at AS invitation_expires_at,
              COALESCE(inv.sent_at, n.invitation_sent_at) AS invitation_sent_at
       FROM nominations n
       JOIN users cu ON n.candidate_user_id = cu.id
       JOIN users pu ON n.proposed_by_user_id = pu.id
       JOIN countries c ON n.country_id = c.id
       LEFT JOIN departments d ON n.department_id = d.id
       LEFT JOIN invitations inv ON inv.id = (
         SELECT i2.id FROM invitations i2
         WHERE i2.source_type = 'nomination' AND i2.source_id = n.id
         ORDER BY i2.id DESC LIMIT 1
       )
       ${whereSql}
       ORDER BY n.created_at DESC`
    )
    .all(...params);

  res.json({ nominations });
});

router.post('/nominations', requireRole('drh', 'president_national'), (req: AuthRequest, res) => {
  try {
    const user = req.user!;
    const {
      candidateUserId,
      nominationCategory,
      proposedRole,
      countryId,
      departmentId,
      jobTitle,
      justification,
      responsibilities,
      mandateDuration,
      nominationDate,
    } = req.body as {
      candidateUserId: number;
      nominationCategory?: 'president_national' | 'responsable_departement' | 'coordinateur' | 'autre_responsable';
      proposedRole?: UserRole;
      countryId?: number;
      departmentId?: number | null;
      jobTitle: string;
      justification: string;
      responsibilities?: string;
      mandateDuration?: string;
      nominationDate?: string;
    };

    const effectiveCountry = user.role === 'drh' ? Number(countryId) : user.country_id;
    if (!candidateUserId || !effectiveCountry || !jobTitle?.trim() || !justification?.trim()) {
      res.status(400).json({ error: 'Candidat, pays, fonction et justification requis.' });
      return;
    }

    const category =
      nominationCategory &&
      ['president_national', 'responsable_departement', 'coordinateur', 'autre_responsable'].includes(nominationCategory)
        ? nominationCategory
        : proposedRole === 'president_national'
          ? 'president_national'
          : 'responsable_departement';

    if (category === 'president_national' && user.role !== 'drh') {
      res.status(403).json({ error: 'Seule la DRH peut initier une nomination de Président national.' });
      return;
    }

    let safeRole: 'president_national' | 'responsable_departement' | 'membre' = 'responsable_departement';
    if (category === 'president_national') {
      safeRole = 'president_national';
    } else if (category === 'coordinateur' || category === 'autre_responsable') {
      safeRole = proposedRole === 'responsable_departement' ? 'responsable_departement' : 'membre';
    } else {
      safeRole = 'responsable_departement';
    }

    const effectiveDate = nominationDate?.trim() || new Date().toISOString().slice(0, 10);

    const insert = db
      .prepare(
        `INSERT INTO nominations (
          candidate_user_id, nomination_category, proposed_role, country_id, department_id,
          job_title, justification, responsibilities, mandate_duration, nomination_date,
          proposed_by_user_id, status
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'proposee')`
      )
      .run(
        candidateUserId,
        category,
        safeRole,
        effectiveCountry,
        departmentId ?? null,
        jobTitle.trim(),
        justification.trim(),
        responsibilities?.trim() || justification.trim(),
        mandateDuration?.trim() || '12 mois renouvelable',
        effectiveDate,
        user.id
      );

    const nomId = Number(insert.lastInsertRowid);
    notifyAllDrh(
      'Nouvelle proposition de nomination',
      `${user.first_name} ${user.last_name} a soumis une nomination au poste de ${jobTitle.trim()}.`,
      'nominations'
    );
    logAudit(user.id, 'NOMINATION_PROPOSED', 'nomination', nomId, `Proposition de nomination #${nomId} (${category})`, getClientIp(req));
    res.status(201).json({ id: nomId });
  } catch (err) {
    console.error('Create nomination error:', err);
    res.status(500).json({ error: 'Erreur lors de la proposition de nomination.' });
  }
});

router.patch('/nominations/:id', requireRole('drh'), (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    const existing = db
      .prepare(
        `SELECT n.*, cu.first_name, cu.last_name, cu.member_code, c.name AS country_name, d.name AS department_name
         FROM nominations n
         JOIN users cu ON n.candidate_user_id = cu.id
         JOIN countries c ON n.country_id = c.id
         LEFT JOIN departments d ON n.department_id = d.id
         WHERE n.id = ?`
      )
      .get(id) as
      | {
          id: number;
          candidate_user_id: number;
          nomination_category: string;
          proposed_role: UserRole;
          country_id: number;
          department_id: number | null;
          job_title: string;
          justification: string;
          responsibilities: string | null;
          mandate_duration: string | null;
          nomination_date: string | null;
          status: string;
          first_name: string;
          last_name: string;
          member_code: string;
          country_name: string;
          department_name: string | null;
        }
      | undefined;

    if (!existing) {
      res.status(404).json({ error: 'Nomination introuvable.' });
      return;
    }

    const {
      nominationCategory,
      proposedRole,
      countryId,
      departmentId,
      jobTitle,
      justification,
      responsibilities,
      mandateDuration,
      nominationDate,
    } = req.body as {
      nominationCategory?: 'president_national' | 'responsable_departement' | 'coordinateur' | 'autre_responsable';
      proposedRole?: UserRole;
      countryId?: number;
      departmentId?: number | null;
      jobTitle?: string;
      justification?: string;
      responsibilities?: string;
      mandateDuration?: string;
      nominationDate?: string;
    };

    const nextCategory = nominationCategory ?? existing.nomination_category;
    const nextRole =
      proposedRole && ['president_national', 'responsable_departement', 'membre'].includes(proposedRole)
        ? proposedRole
        : existing.proposed_role;
    const nextCountry = countryId !== undefined ? Number(countryId) : existing.country_id;
    const nextDept = departmentId !== undefined ? departmentId : existing.department_id;
    const nextJobTitle = jobTitle?.trim() || existing.job_title;
    const nextJustification = justification?.trim() || existing.justification;
    const nextResponsibilities = responsibilities !== undefined ? responsibilities.trim() : existing.responsibilities;
    const nextMandate = mandateDuration !== undefined ? mandateDuration.trim() : existing.mandate_duration;
    const nextDate = nominationDate !== undefined ? nominationDate.trim() : existing.nomination_date;

    db.prepare(
      `UPDATE nominations
       SET nomination_category = ?, proposed_role = ?, country_id = ?, department_id = ?,
           job_title = ?, justification = ?, responsibilities = ?, mandate_duration = ?,
           nomination_date = ?, updated_at = datetime('now')
       WHERE id = ?`
    ).run(
      nextCategory,
      nextRole,
      nextCountry,
      nextDept,
      nextJobTitle,
      nextJustification,
      nextResponsibilities,
      nextMandate,
      nextDate,
      id
    );

    if (existing.status === 'validee') {
      const countryRow = db.prepare('SELECT name FROM countries WHERE id = ?').get(nextCountry) as { name: string } | undefined;
      const deptRow = nextDept
        ? (db.prepare('SELECT name FROM departments WHERE id = ?').get(nextDept) as { name: string } | undefined)
        : undefined;

      const { ref, letterBody } = buildNominationLetter({
        id,
        first_name: existing.first_name,
        last_name: existing.last_name,
        member_code: existing.member_code,
        job_title: nextJobTitle,
        nomination_category: nextCategory,
        proposed_role: nextRole,
        country_name: countryRow?.name || existing.country_name,
        department_name: deptRow?.name ?? null,
        justification: nextJustification,
        responsibilities: nextResponsibilities,
        mandate_duration: nextMandate,
        nomination_date: nextDate,
      });

      db.prepare('UPDATE nominations SET mission_letter_ref = ?, mission_letter_body = ? WHERE id = ?').run(
        ref,
        letterBody,
        id
      );

      db.prepare(
        `UPDATE users SET role = ?, country_id = ?, department_id = ?, job_title = ?, updated_at = datetime('now') WHERE id = ?`
      ).run(nextRole, nextCountry, nextDept, nextJobTitle, existing.candidate_user_id);

      if (nextRole === 'president_national') {
        db.prepare('UPDATE countries SET president_user_id = ? WHERE id = ?').run(existing.candidate_user_id, nextCountry);
      }

      db.prepare(
        `INSERT INTO member_assignments (user_id, country_id, department_id, role, job_title, assigned_by_user_id, note)
         VALUES (?, ?, ?, ?, ?, ?, ?)`
      ).run(
        existing.candidate_user_id,
        nextCountry,
        nextDept,
        nextRole,
        nextJobTitle,
        req.user!.id,
        `Modification de nomination (${ref})`
      );
    }

    logAudit(req.user!.id, 'NOMINATION_UPDATED', 'nomination', id, `Modification nomination #${id}`, getClientIp(req));
    res.json({ message: 'Nomination mise à jour.' });
  } catch (err) {
    console.error('Update nomination error:', err);
    res.status(500).json({ error: 'Erreur lors de la modification de la nomination.' });
  }
});

router.patch('/nominations/:id/review', requireRole('drh'), (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    const { decision, origin } = req.body as { decision: 'validee' | 'refusee'; origin?: string };

    const nom = db
      .prepare(
        `SELECT n.*, cu.first_name, cu.last_name, cu.member_code, cu.email AS candidate_email, cu.phone AS candidate_phone,
                c.name AS country_name, c.code AS country_code, d.name AS department_name
         FROM nominations n
         JOIN users cu ON n.candidate_user_id = cu.id
         JOIN countries c ON n.country_id = c.id
         LEFT JOIN departments d ON n.department_id = d.id
         WHERE n.id = ?`
      )
      .get(id) as
      | {
          id: number;
          candidate_user_id: number;
          nomination_category: string;
          proposed_role: 'president_national' | 'responsable_departement' | 'membre';
          country_id: number;
          country_code: string;
          department_id: number | null;
          job_title: string;
          justification: string;
          responsibilities: string | null;
          mandate_duration: string | null;
          nomination_date: string | null;
          first_name: string;
          last_name: string;
          member_code: string;
          candidate_email: string;
          candidate_phone: string;
          country_name: string;
          department_name: string | null;
        }
      | undefined;

    if (!nom) {
      res.status(404).json({ error: 'Nomination introuvable.' });
      return;
    }

    if (decision === 'validee') {
      const { ref, letterBody } = buildNominationLetter(nom);

      db.prepare(
        `UPDATE nominations SET status = 'validee', mission_letter_ref = ?, mission_letter_body = ?, reviewed_by_user_id = ?, updated_at = datetime('now') WHERE id = ?`
      ).run(ref, letterBody, req.user!.id, id);

      db.prepare(
        `UPDATE users SET role = ?, country_id = ?, country_code = ?, department_id = ?, job_title = ?, updated_at = datetime('now') WHERE id = ?`
      ).run(nom.proposed_role, nom.country_id, nom.country_code, nom.department_id, nom.job_title, nom.candidate_user_id);

      if (nom.proposed_role === 'president_national') {
        db.prepare('UPDATE countries SET president_user_id = ? WHERE id = ?').run(nom.candidate_user_id, nom.country_id);
      }

      db.prepare(
        `INSERT INTO member_assignments (user_id, country_id, country_code, department_id, role, job_title, assigned_by_user_id, note)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        nom.candidate_user_id,
        nom.country_id,
        nom.country_code,
        nom.department_id,
        nom.proposed_role,
        nom.job_title,
        req.user!.id,
        `Nomination officielle validée (${ref})`
      );

      const invBundle = createInvitationRecord({
        userId: nom.candidate_user_id,
        sourceType: 'nomination',
        sourceId: id,
        firstName: nom.first_name,
        lastName: nom.last_name,
        email: nom.candidate_email,
        phone: nom.candidate_phone,
        role: nom.proposed_role,
        jobTitle: nom.job_title,
        countryId: nom.country_id,
        countryCode: nom.country_code,
        countryName: nom.country_name,
        departmentId: nom.department_id,
        departmentName: nom.department_name,
        createdByUserId: req.user!.id,
        origin: resolveSafeOrigin(origin, req),
      });

      createNotification(
        nom.candidate_user_id,
        'Nomination officielle validée',
        `Votre lettre de mission (${ref}) pour le poste de ${nom.job_title} est disponible.`,
        'nominations'
      );
      logAudit(
        req.user!.id,
        'NOMINATION_VALIDATED',
        'nomination',
        id,
        `Nomination validée (${ref}) — Invitation ${invBundle.invitationCode} préparée`,
        getClientIp(req)
      );

      res.json({
        message: 'Nomination validée, lettre de mission émise et invitation d’activation générée.',
        missionLetterRef: ref,
        invitationId: invBundle.invitationId,
        invitationCode: invBundle.invitationCode,
        expiresAt: invBundle.expiresAt,
        activationUrl: invBundle.activationUrl,
        vercelActivationUrl: invBundle.vercelActivationUrl,
        whatsappUrl: invBundle.whatsappUrl,
        candidateName: `${nom.first_name} ${nom.last_name}`,
        candidatePhone: nom.candidate_phone,
      });
      return;
    } else {
      db.prepare(
        `UPDATE nominations SET status = 'refusee', reviewed_by_user_id = ?, updated_at = datetime('now') WHERE id = ?`
      ).run(req.user!.id, id);
      createNotification(
        nom.candidate_user_id,
        'Proposition de nomination non retenue',
        `La proposition concernant ${nom.job_title} n’a pas été retenue.`,
        'nominations'
      );
      logAudit(req.user!.id, 'NOMINATION_REFUSED', 'nomination', id, `Nomination refusée #${id}`, getClientIp(req));
    }

    res.json({ message: 'Nomination traitée.' });
  } catch (err) {
    console.error('Review nomination error:', err);
    res.status(500).json({ error: 'Erreur lors du traitement de la nomination.' });
  }
});

router.patch('/nominations/:id/revoke', requireRole('drh'), (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    const { reason } = req.body as { reason?: string };

    const nom = db
      .prepare('SELECT id, candidate_user_id, proposed_role, country_id, department_id, job_title, status FROM nominations WHERE id = ?')
      .get(id) as
      | {
          id: number;
          candidate_user_id: number;
          proposed_role: UserRole;
          country_id: number;
          department_id: number | null;
          job_title: string;
          status: string;
        }
      | undefined;

    if (!nom) {
      res.status(404).json({ error: 'Nomination introuvable.' });
      return;
    }

    const revokeReason = reason?.trim() || 'Révocation administrative par la DRH';

    db.prepare(
      `UPDATE nominations
       SET status = 'revoquee', revoked_at = datetime('now'), revoked_reason = ?, reviewed_by_user_id = ?, updated_at = datetime('now')
       WHERE id = ?`
    ).run(revokeReason, req.user!.id, id);

    // Check if candidate still holds another validated nomination
    const otherActive = db
      .prepare("SELECT proposed_role, country_id, department_id, job_title FROM nominations WHERE candidate_user_id = ? AND id != ? AND status = 'validee' ORDER BY updated_at DESC LIMIT 1")
      .get(nom.candidate_user_id, id) as
      | { proposed_role: UserRole; country_id: number; department_id: number | null; job_title: string }
      | undefined;

    const candidateUser = db.prepare('SELECT role FROM users WHERE id = ?').get(nom.candidate_user_id) as
      | { role: UserRole }
      | undefined;

    if (candidateUser && candidateUser.role !== 'drh') {
      if (otherActive) {
        db.prepare("UPDATE users SET role = ?, job_title = ?, updated_at = datetime('now') WHERE id = ?").run(
          otherActive.proposed_role,
          otherActive.job_title,
          nom.candidate_user_id
        );
      } else {
        db.prepare("UPDATE users SET role = 'membre', updated_at = datetime('now') WHERE id = ?").run(
          nom.candidate_user_id
        );
      }
    }

    db.prepare('UPDATE countries SET president_user_id = NULL WHERE id = ? AND president_user_id = ?').run(
      nom.country_id,
      nom.candidate_user_id
    );

    db.prepare(
      `INSERT INTO member_assignments (user_id, country_id, department_id, role, job_title, assigned_by_user_id, note)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    ).run(
      nom.candidate_user_id,
      nom.country_id,
      nom.department_id,
      otherActive ? otherActive.proposed_role : 'membre',
      nom.job_title,
      req.user!.id,
      `Nomination révoquée : ${revokeReason}`
    );

    createNotification(
      nom.candidate_user_id,
      'Fin ou révocation de nomination',
      `Votre nomination au poste de ${nom.job_title} a été révoquée par la DRH. Motif : ${revokeReason}`,
      'nominations'
    );
    logAudit(req.user!.id, 'NOMINATION_REVOKED', 'nomination', id, `Nomination #${id} révoquée : ${revokeReason}`, getClientIp(req));

    res.json({ message: 'Nomination révoquée avec succès.' });
  } catch (err) {
    console.error('Revoke nomination error:', err);
    res.status(500).json({ error: 'Erreur lors de la révocation de la nomination.' });
  }
});

export default router;
