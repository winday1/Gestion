import fs from 'fs';
import { Router } from 'express';
import { createNotification, db, logAudit } from '../db.ts';
import { getClientIp, requireAuth, requireRole, type AuthRequest } from '../auth.ts';
import { getFileBuffer, resolveSafeUploadPath, saveUploadedFile, type UploadedFilePayload } from '../uploads.ts';
import { addSseClient, getFirebasePublicConfig, isServerFcmConfigured } from '../push.ts';
import type { CountdownItem } from '../../shared/types.ts';

const router = Router();
router.use(requireAuth);

function isPartnershipsDeptUser(user: NonNullable<AuthRequest['user']>): boolean {
  if (user.role === 'drh' || user.role === 'president_national') return true;
  if (!user.department_id) return false;
  const dept = db.prepare('SELECT slug FROM departments WHERE id = ?').get(user.department_id) as
    | { slug: string }
    | undefined;
  return dept?.slug === 'partenariats';
}

// --- GLOBAL SEARCH (STRICTLY SCOPED) ---
router.get('/search', (req: AuthRequest, res) => {
  const user = req.user!;
  const qRaw = String(req.query.q || '').trim();
  if (qRaw.length < 2) {
    res.json({ results: [] });
    return;
  }
  const q = `%${qRaw}%`;
  const results: { type: string; id: number; title: string; subtitle: string; module: string }[] = [];

  // Missions
  let mSql = 'SELECT id, title, status FROM missions WHERE (title LIKE ? OR description LIKE ?)';
  const mParams: (string | number)[] = [q, q];
  if (user.role === 'president_national') {
    mSql += ' AND country_id = ?';
    mParams.push(user.country_id ?? -1);
  } else if (user.role === 'responsable_departement') {
    mSql += ' AND country_id = ? AND department_id = ?';
    mParams.push(user.country_id ?? -1, user.department_id ?? -1);
  } else if (user.role === 'membre') {
    mSql += ' AND (manager_user_id = ? OR EXISTS (SELECT 1 FROM mission_assignees ma WHERE ma.mission_id = missions.id AND ma.user_id = ?))';
    mParams.push(user.id, user.id);
  }
  const missions = db.prepare(`${mSql} LIMIT 5`).all(...mParams) as { id: number; title: string; status: string }[];
  for (const m of missions) {
    results.push({ type: 'Mission', id: m.id, title: m.title, subtitle: m.status, module: 'missions' });
  }

  // Members (not for basic membre)
  if (user.role !== 'membre') {
    let uSql =
      "SELECT id, first_name || ' ' || last_name AS full_name, member_code FROM users WHERE (first_name LIKE ? OR last_name LIKE ? OR member_code LIKE ? OR email LIKE ?)";
    const uParams: (string | number)[] = [q, q, q, q];
    if (user.role === 'president_national') {
      uSql += ' AND country_id = ?';
      uParams.push(user.country_id ?? -1);
    } else if (user.role === 'responsable_departement') {
      uSql += ' AND country_id = ? AND department_id = ?';
      uParams.push(user.country_id ?? -1, user.department_id ?? -1);
    }
    const users = db.prepare(`${uSql} LIMIT 5`).all(...uParams) as {
      id: number;
      full_name: string;
      member_code: string;
    }[];
    for (const u of users) {
      results.push({ type: 'Membre', id: u.id, title: u.full_name, subtitle: u.member_code, module: 'members' });
    }
  }

  // Projects
  let pSql = 'SELECT id, title, status FROM projects WHERE (title LIKE ? OR description LIKE ?)';
  const pParams: (string | number)[] = [q, q];
  if (user.role === 'president_national') {
    pSql += ' AND country_id = ?';
    pParams.push(user.country_id ?? -1);
  } else if (user.role === 'responsable_departement' || user.role === 'membre') {
    pSql += ' AND country_id = ? AND department_id = ?';
    pParams.push(user.country_id ?? -1, user.department_id ?? -1);
  }
  const projects = db.prepare(`${pSql} LIMIT 4`).all(...pParams) as { id: number; title: string; status: string }[];
  for (const p of projects) {
    results.push({ type: 'Projet', id: p.id, title: p.title, subtitle: p.status, module: 'projects' });
  }

  res.json({ results });
});

// --- PROJECTS ---
router.get('/projects', (req: AuthRequest, res) => {
  const user = req.user!;
  const conditions: string[] = [];
  const params: (string | number)[] = [];

  if (user.role === 'president_national') {
    conditions.push('p.country_id = ?');
    params.push(user.country_id ?? -1);
  } else if (user.role === 'responsable_departement' || user.role === 'membre') {
    conditions.push('p.country_id = ? AND p.department_id = ?');
    params.push(user.country_id ?? -1, user.department_id ?? -1);
  }

  const whereSql = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
  const projects = db
    .prepare(
      `SELECT p.*, c.name AS country_name, d.name AS department_name,
              u.first_name || ' ' || u.last_name AS lead_name
       FROM projects p
       JOIN countries c ON p.country_id = c.id
       JOIN departments d ON p.department_id = d.id
       LEFT JOIN users u ON p.lead_user_id = u.id
       ${whereSql}
       ORDER BY p.created_at DESC`
    )
    .all(...params);

  res.json({ projects });
});

router.post('/projects', requireRole('drh', 'president_national', 'responsable_departement'), (req: AuthRequest, res) => {
  try {
    const user = req.user!;
    const { title, description, countryId, departmentId, leadUserId, status, startDate, endDate, budgetNote } =
      req.body as {
        title: string;
        description: string;
        countryId?: number;
        departmentId?: number;
        leadUserId?: number | null;
        status?: 'planifie' | 'en_cours' | 'termine' | 'suspendu';
        startDate: string;
        endDate: string;
        budgetNote?: string;
      };

    const effectiveCountry = user.role === 'drh' ? Number(countryId) : user.country_id;
    const effectiveDept = user.role === 'responsable_departement' ? user.department_id : Number(departmentId);

    if (!title?.trim() || !description?.trim() || !effectiveCountry || !effectiveDept || !startDate || !endDate) {
      res.status(400).json({ error: 'Champs obligatoires du projet manquants.' });
      return;
    }

    const insert = db
      .prepare(
        `INSERT INTO projects (title, description, country_id, department_id, lead_user_id, status, start_date, end_date, budget_note)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        title.trim(),
        description.trim(),
        effectiveCountry,
        effectiveDept,
        leadUserId ?? user.id,
        status || 'planifie',
        startDate,
        endDate,
        budgetNote?.trim() || null
      );

    const pid = Number(insert.lastInsertRowid);
    logAudit(user.id, 'PROJECT_CREATED', 'project', pid, `Projet créé : ${title.trim()}`, getClientIp(req));
    res.status(201).json({ id: pid });
  } catch (err) {
    console.error('Create project error:', err);
    res.status(500).json({ error: 'Erreur lors de la création du projet.' });
  }
});

router.patch('/projects/:id', requireRole('drh', 'president_national', 'responsable_departement'), (req: AuthRequest, res) => {
  const id = Number(req.params.id);
  const user = req.user!;
  const project = db.prepare('SELECT * FROM projects WHERE id = ?').get(id) as
    | { country_id: number; department_id: number; status: string }
    | undefined;
  if (!project) {
    res.status(404).json({ error: 'Projet introuvable.' });
    return;
  }
  if (user.role === 'president_national' && project.country_id !== user.country_id) {
    res.status(403).json({ error: 'Accès interdit.' });
    return;
  }
  if (
    user.role === 'responsable_departement' &&
    (project.country_id !== user.country_id || project.department_id !== user.department_id)
  ) {
    res.status(403).json({ error: 'Accès interdit.' });
    return;
  }

  const { status } = req.body as { status: string };
  db.prepare('UPDATE projects SET status = ? WHERE id = ?').run(status || project.status, id);
  logAudit(user.id, 'PROJECT_UPDATED', 'project', id, `Statut projet #${id} -> ${status}`, getClientIp(req));
  res.json({ message: 'Projet mis à jour.' });
});

// --- TRAININGS & iDEVENIR ACADEMY ---
router.get('/trainings', (req: AuthRequest, res) => {
  const user = req.user!;
  const conditions: string[] = [];
  const params: (string | number)[] = [];

  if (user.role !== 'drh') {
    conditions.push('(t.country_id IS NULL OR t.country_id = ?)');
    params.push(user.country_id ?? -1);
  }
  if (user.role === 'responsable_departement' || user.role === 'membre') {
    conditions.push('(t.department_id IS NULL OR t.department_id = ?)');
    params.push(user.department_id ?? -1);
  }

  const whereSql = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
  const trainings = db
    .prepare(
      `SELECT t.*, c.name AS country_name, d.name AS department_name,
              (SELECT COUNT(*) FROM training_enrollments te WHERE te.training_id = t.id) AS enrolled_count,
              EXISTS(SELECT 1 FROM training_enrollments te2 WHERE te2.training_id = t.id AND te2.user_id = ?) AS is_enrolled
       FROM trainings t
       LEFT JOIN countries c ON t.country_id = c.id
       LEFT JOIN departments d ON t.department_id = d.id
       ${whereSql}
       ORDER BY t.schedule_date ASC`
    )
    .all(user.id, ...params);

  res.json({ trainings });
});

router.post('/trainings', requireRole('drh', 'president_national', 'responsable_departement'), (req: AuthRequest, res) => {
  try {
    const user = req.user!;
    const { title, description, category, instructor, countryId, departmentId, scheduleDate, format, capacity } =
      req.body as {
        title: string;
        description: string;
        category: string;
        instructor: string;
        countryId?: number | null;
        departmentId?: number | null;
        scheduleDate: string;
        format?: 'en_ligne' | 'presentiel' | 'hybride';
        capacity?: number;
      };

    if (!title?.trim() || !description?.trim() || !category?.trim() || !instructor?.trim() || !scheduleDate) {
      res.status(400).json({ error: 'Champs obligatoires de la formation manquants.' });
      return;
    }

    const effectiveCountry = user.role === 'drh' ? (countryId ?? null) : user.country_id;
    const effectiveDept = user.role === 'responsable_departement' ? user.department_id : (departmentId ?? null);

    const insert = db
      .prepare(
        `INSERT INTO trainings (title, description, category, instructor, country_id, department_id, schedule_date, format, capacity, status, created_by_user_id)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'ouverte', ?)`
      )
      .run(
        title.trim(),
        description.trim(),
        category.trim(),
        instructor.trim(),
        effectiveCountry,
        effectiveDept,
        scheduleDate,
        format || 'en_ligne',
        Math.max(1, Number(capacity || 30)),
        user.id
      );

    logAudit(user.id, 'TRAINING_CREATED', 'training', Number(insert.lastInsertRowid), `Formation créée : ${title.trim()}`, getClientIp(req));
    res.status(201).json({ id: Number(insert.lastInsertRowid) });
  } catch (err) {
    console.error('Create training error:', err);
    res.status(500).json({ error: 'Erreur lors de la création de la formation.' });
  }
});

router.post('/trainings/:id/enroll', (req: AuthRequest, res) => {
  const id = Number(req.params.id);
  const user = req.user!;
  const training = db.prepare('SELECT id, title, capacity FROM trainings WHERE id = ?').get(id) as
    | { id: number; title: string; capacity: number }
    | undefined;
  if (!training) {
    res.status(404).json({ error: 'Formation introuvable.' });
    return;
  }

  const enrolledCount = (
    db.prepare('SELECT COUNT(*) as c FROM training_enrollments WHERE training_id = ?').get(id) as { c: number }
  ).c;
  if (enrolledCount >= training.capacity) {
    res.status(400).json({ error: 'Capacité maximale atteinte pour cette session.' });
    return;
  }

  db.prepare('INSERT OR IGNORE INTO training_enrollments (training_id, user_id) VALUES (?, ?)').run(id, user.id);
  createNotification(user.id, 'Inscription iDEVENIR ACADEMY confirmée', `Vous êtes inscrit(e) à « ${training.title} ».`, 'trainings');
  res.json({ message: 'Inscription confirmée.' });
});

// --- PARTNERSHIPS (CONFIDENTIAL TO DRH, PRESIDENT, PARTENARIATS DEPT) ---
router.get('/partnerships', (req: AuthRequest, res) => {
  const user = req.user!;
  if (!isPartnershipsDeptUser(user)) {
    res.status(403).json({
      error: 'Accès restreint : les données de partenariats sont réservées au département Partenariats, aux Présidents nationaux et à la DRH.',
    });
    return;
  }

  const conditions: string[] = [];
  const params: (string | number)[] = [];
  if (user.role !== 'drh') {
    conditions.push('p.country_id = ?');
    params.push(user.country_id ?? -1);
  }
  const whereSql = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
  const partnerships = db
    .prepare(
      `SELECT p.*, c.name AS country_name, d.name AS department_name
       FROM partnerships p
       JOIN countries c ON p.country_id = c.id
       LEFT JOIN departments d ON p.department_id = d.id
       ${whereSql}
       ORDER BY p.created_at DESC`
    )
    .all(...params);

  res.json({ partnerships });
});

router.post('/partnerships', (req: AuthRequest, res) => {
  const user = req.user!;
  if (!isPartnershipsDeptUser(user) || user.role === 'membre') {
    res.status(403).json({ error: 'Action non autorisée pour votre rôle ou département.' });
    return;
  }

  const { organizationName, sector, countryId, contactName, contactEmail, partnershipType, status, notes, signedAt } =
    req.body as {
      organizationName: string;
      sector: string;
      countryId?: number;
      contactName: string;
      contactEmail: string;
      partnershipType: string;
      status?: 'prospection' | 'actif' | 'renouvellement' | 'cloture';
      notes?: string;
      signedAt?: string;
    };

  const effectiveCountry = user.role === 'drh' ? Number(countryId) : user.country_id;
  if (!organizationName?.trim() || !sector?.trim() || !effectiveCountry || !contactName?.trim() || !contactEmail?.trim() || !partnershipType?.trim()) {
    res.status(400).json({ error: 'Tous les champs obligatoires du partenariat sont requis.' });
    return;
  }

  const partDept = db.prepare("SELECT id FROM departments WHERE slug = 'partenariats'").get() as { id: number } | undefined;

  const insert = db
    .prepare(
      `INSERT INTO partnerships (organization_name, sector, country_id, department_id, contact_name, contact_email, partnership_type, status, notes, signed_at, created_by_user_id)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      organizationName.trim(),
      sector.trim(),
      effectiveCountry,
      partDept?.id ?? null,
      contactName.trim(),
      contactEmail.trim(),
      partnershipType.trim(),
      status || 'prospection',
      notes?.trim() || null,
      signedAt || null,
      user.id
    );

  logAudit(user.id, 'PARTNERSHIP_CREATED', 'partnership', Number(insert.lastInsertRowid), `Partenariat : ${organizationName.trim()}`, getClientIp(req));
  res.status(201).json({ id: Number(insert.lastInsertRowid) });
});

// --- MEETINGS & CALENDAR ---
router.get('/meetings', (req: AuthRequest, res) => {
  const user = req.user!;
  const conditions: string[] = [];
  const params: (string | number)[] = [];

  if (user.role === 'president_national') {
    conditions.push('(m.country_id IS NULL OR m.country_id = ?)');
    params.push(user.country_id ?? -1);
  } else if (user.role === 'responsable_departement' || user.role === 'membre') {
    conditions.push('(m.country_id IS NULL OR m.country_id = ?) AND (m.department_id IS NULL OR m.department_id = ?)');
    params.push(user.country_id ?? -1, user.department_id ?? -1);
  }

  const whereSql = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
  const meetings = db
    .prepare(
      `SELECT m.*, c.name AS country_name, d.name AS department_name,
              u.first_name || ' ' || u.last_name AS organizer_name
       FROM meetings m
       LEFT JOIN countries c ON m.country_id = c.id
       LEFT JOIN departments d ON m.department_id = d.id
       JOIN users u ON m.organizer_user_id = u.id
       ${whereSql}
       ORDER BY m.meeting_date ASC`
    )
    .all(...params);

  res.json({ meetings });
});

router.post('/meetings', requireRole('drh', 'president_national', 'responsable_departement'), (req: AuthRequest, res) => {
  const user = req.user!;
  const { title, agenda, countryId, departmentId, meetingDate, locationOrLink, minutes } = req.body as {
    title: string;
    agenda: string;
    countryId?: number | null;
    departmentId?: number | null;
    meetingDate: string;
    locationOrLink: string;
    minutes?: string;
  };

  if (!title?.trim() || !agenda?.trim() || !meetingDate || !locationOrLink?.trim()) {
    res.status(400).json({ error: 'Titre, ordre du jour, date et lieu/lien requis.' });
    return;
  }

  const effectiveCountry = user.role === 'drh' ? (countryId ?? null) : user.country_id;
  const effectiveDept = user.role === 'responsable_departement' ? user.department_id : (departmentId ?? null);

  const insert = db
    .prepare(
      `INSERT INTO meetings (title, agenda, country_id, department_id, meeting_date, location_or_link, organizer_user_id, minutes)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      title.trim(),
      agenda.trim(),
      effectiveCountry,
      effectiveDept,
      meetingDate,
      locationOrLink.trim(),
      user.id,
      minutes?.trim() || null
    );

  logAudit(user.id, 'MEETING_CREATED', 'meeting', Number(insert.lastInsertRowid), `Réunion planifiée : ${title.trim()}`, getClientIp(req));
  res.status(201).json({ id: Number(insert.lastInsertRowid) });
});

// --- DOCUMENTS & ARCHIVES ---
function canAccessDocument(
  user: NonNullable<AuthRequest['user']>,
  doc: { visibility: string; country_id: number | null; department_id: number | null; uploaded_by_user_id: number }
): boolean {
  if (user.role === 'drh') return true;
  if (doc.visibility === 'global') return true;
  if (doc.visibility === 'pays') return doc.country_id === user.country_id;
  if (doc.visibility === 'departement') {
    if (user.role === 'president_national') return doc.country_id === user.country_id;
    return doc.country_id === user.country_id && doc.department_id === user.department_id;
  }
  return doc.uploaded_by_user_id === user.id;
}

router.get('/documents', (req: AuthRequest, res) => {
  const user = req.user!;
  const allDocs = db
    .prepare(
      `SELECT doc.*, c.name AS country_name, d.name AS department_name,
              u.first_name || ' ' || u.last_name AS uploaded_by_name
       FROM documents doc
       LEFT JOIN countries c ON doc.country_id = c.id
       LEFT JOIN departments d ON doc.department_id = d.id
       JOIN users u ON doc.uploaded_by_user_id = u.id
       ORDER BY doc.created_at DESC`
    )
    .all() as (Record<string, unknown> & {
    visibility: string;
    country_id: number | null;
    department_id: number | null;
    uploaded_by_user_id: number;
  })[];

  const accessible = allDocs.filter((d) => canAccessDocument(user, d));
  res.json({ documents: accessible });
});

router.post('/documents', async (req: AuthRequest, res) => {
  try {
    const user = req.user!;
    const { title, category, countryId, departmentId, visibility, file } = req.body as {
      title: string;
      category: string;
      countryId?: number | null;
      departmentId?: number | null;
      visibility: 'global' | 'pays' | 'departement' | 'prive';
      file: UploadedFilePayload;
    };

    if (!title?.trim() || !category?.trim() || !file?.base64Data) {
      res.status(400).json({ error: 'Titre, catégorie et fichier requis.' });
      return;
    }

    let safeVisibility = visibility || 'departement';
    if (user.role !== 'drh' && safeVisibility === 'global') {
      safeVisibility = user.role === 'president_national' ? 'pays' : 'departement';
    }

    const effectiveCountry = user.role === 'drh' ? (countryId ?? null) : user.country_id;
    const effectiveDept =
      user.role === 'responsable_departement' || user.role === 'membre' ? user.department_id : (departmentId ?? null);

    const saved = await saveUploadedFile(file);

    const insert = db
      .prepare(
        `INSERT INTO documents (title, category, country_id, department_id, visibility, file_name, original_name, mime_type, file_size, uploaded_by_user_id)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        title.trim(),
        category.trim(),
        effectiveCountry,
        effectiveDept,
        safeVisibility,
        saved.storedName,
        saved.originalName,
        saved.mimeType,
        saved.fileSize,
        user.id
      );

    logAudit(user.id, 'DOCUMENT_UPLOADED', 'document', Number(insert.lastInsertRowid), `Document archivé : ${title.trim()}`, getClientIp(req));
    res.status(201).json({ id: Number(insert.lastInsertRowid), storedInSupabase: saved.storedInSupabase });
  } catch (err) {
    console.error('Upload doc error:', err);
    res.status(400).json({ error: err instanceof Error ? err.message : 'Erreur lors du dépôt du document.' });
  }
});

router.get('/documents/:id/download', async (req: AuthRequest, res) => {
  const id = Number(req.params.id);
  const doc = db.prepare('SELECT * FROM documents WHERE id = ?').get(id) as
    | {
        id: number;
        file_name: string;
        original_name: string;
        mime_type: string;
        visibility: string;
        country_id: number | null;
        department_id: number | null;
        uploaded_by_user_id: number;
      }
    | undefined;

  if (!doc) {
    res.status(404).json({ error: 'Document introuvable.' });
    return;
  }

  if (!canAccessDocument(req.user!, doc)) {
    res.status(403).json({ error: 'Accès non autorisé à ce document.' });
    return;
  }

  const fileData = await getFileBuffer(doc.file_name);
  if (!fileData) {
    res.status(404).json({ error: 'Fichier physique introuvable.' });
    return;
  }

  res.setHeader('Content-Type', doc.mime_type || fileData.mimeType || 'application/octet-stream');
  res.setHeader('Content-Disposition', `attachment; filename="${encodeURIComponent(doc.original_name)}"`);
  res.send(fileData.buffer);
});

// --- ANNOUNCEMENTS ---
router.get('/announcements', (req: AuthRequest, res) => {
  const user = req.user!;
  const rows = db
    .prepare(
      `SELECT a.*, c.name AS country_name, d.name AS department_name,
              u.first_name || ' ' || u.last_name AS author_name
       FROM announcements a
       LEFT JOIN countries c ON a.country_id = c.id
       LEFT JOIN departments d ON a.department_id = d.id
       JOIN users u ON a.author_user_id = u.id
       WHERE (? = 'drh')
          OR a.scope = 'global'
          OR (a.scope = 'pays' AND a.country_id = ?)
          OR (a.scope = 'departement' AND a.country_id = ? AND (a.department_id = ? OR ? = 'president_national'))
       ORDER BY a.created_at DESC`
    )
    .all(user.role, user.country_id ?? -1, user.country_id ?? -1, user.department_id ?? -1, user.role);

  res.json({ announcements: rows });
});

router.post('/announcements', requireRole('drh', 'president_national', 'responsable_departement'), (req: AuthRequest, res) => {
  const user = req.user!;
  const { title, content, scope, countryId, departmentId, priority } = req.body as {
    title: string;
    content: string;
    scope: 'global' | 'pays' | 'departement';
    countryId?: number | null;
    departmentId?: number | null;
    priority?: 'info' | 'important' | 'urgent';
  };

  if (!title?.trim() || !content?.trim()) {
    res.status(400).json({ error: 'Titre et contenu requis.' });
    return;
  }

  let effectiveScope = scope || 'departement';
  if (user.role === 'president_national' && effectiveScope === 'global') effectiveScope = 'pays';
  if (user.role === 'responsable_departement') effectiveScope = 'departement';

  const effectiveCountry = user.role === 'drh' ? (countryId ?? null) : user.country_id;
  const effectiveDept = user.role === 'responsable_departement' ? user.department_id : (departmentId ?? null);

  const insert = db
    .prepare(
      `INSERT INTO announcements (title, content, scope, country_id, department_id, priority, author_user_id)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    )
    .run(title.trim(), content.trim(), effectiveScope, effectiveCountry, effectiveDept, priority || 'info', user.id);

  logAudit(user.id, 'ANNOUNCEMENT_PUBLISHED', 'announcement', Number(insert.lastInsertRowid), `Annonce : ${title.trim()}`, getClientIp(req));
  res.status(201).json({ id: Number(insert.lastInsertRowid) });
});

// --- NOTIFICATIONS ---
router.get('/notifications', (req: AuthRequest, res) => {
  const notifications = db
    .prepare('SELECT * FROM notifications WHERE user_id = ? ORDER BY created_at DESC LIMIT 50')
    .all(req.user!.id);
  res.json({ notifications });
});

router.patch('/notifications/:id/read', (req: AuthRequest, res) => {
  db.prepare('UPDATE notifications SET is_read = 1 WHERE id = ? AND user_id = ?').run(Number(req.params.id), req.user!.id);
  res.json({ message: 'Notification lue.' });
});

router.post('/notifications/read-all', (req: AuthRequest, res) => {
  db.prepare('UPDATE notifications SET is_read = 1 WHERE user_id = ?').run(req.user!.id);
  res.json({ message: 'Toutes les notifications marquées comme lues.' });
});

router.get('/notifications/stream', (req: AuthRequest, res) => {
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders?.();
  res.write(`event: ready\ndata: ${JSON.stringify({ ok: true })}\n\n`);

  const remove = addSseClient(req.user!.id, res);
  req.on('close', () => {
    remove();
  });
});

// --- FIREBASE PUSH NOTIFICATIONS ---
router.get('/push/config', (_req: AuthRequest, res) => {
  const config = getFirebasePublicConfig();
  res.json({
    enabled: config !== null,
    serverPushConfigured: isServerFcmConfigured(),
    config,
  });
});

router.get('/push/status', (req: AuthRequest, res) => {
  const rows = db
    .prepare('SELECT id, fcm_token, device_label, updated_at FROM push_subscriptions WHERE user_id = ? ORDER BY updated_at DESC')
    .all(req.user!.id) as { id: number; fcm_token: string; device_label: string | null; updated_at: string }[];

  res.json({
    enabled: getFirebasePublicConfig() !== null,
    serverPushConfigured: isServerFcmConfigured(),
    subscriptionsCount: rows.length,
    devices: rows.map((r) => ({
      id: r.id,
      device_label: r.device_label || 'Navigateur Web',
      token_preview: `${r.fcm_token.slice(0, 14)}...${r.fcm_token.slice(-8)}`,
      fcm_token: r.fcm_token,
      updated_at: r.updated_at,
    })),
  });
});

router.post('/push/subscribe', (req: AuthRequest, res) => {
  const { fcmToken, deviceLabel } = req.body as { fcmToken?: string; deviceLabel?: string };
  const cleanToken = (fcmToken || '').trim();
  if (!cleanToken || cleanToken.length < 20 || cleanToken.length > 4096) {
    res.status(400).json({ error: 'Jeton FCM invalide.' });
    return;
  }

  const label = (deviceLabel || req.headers['user-agent'] || 'Navigateur Web').toString().slice(0, 120);
  db.prepare(
    `INSERT INTO push_subscriptions (user_id, fcm_token, device_label, updated_at)
     VALUES (?, ?, ?, datetime('now'))
     ON CONFLICT(fcm_token) DO UPDATE SET
       user_id = excluded.user_id,
       device_label = excluded.device_label,
       updated_at = datetime('now')`
  ).run(req.user!.id, cleanToken, label);

  logAudit(req.user!.id, 'PUSH_SUBSCRIBED', 'push_subscription', req.user!.id, 'Activation des notifications push Firebase', getClientIp(req));
  res.status(201).json({ message: 'Notifications push activées pour cet appareil.' });
});

router.delete('/push/subscribe', (req: AuthRequest, res) => {
  const { fcmToken } = (req.body || {}) as { fcmToken?: string };
  if (fcmToken?.trim()) {
    db.prepare('DELETE FROM push_subscriptions WHERE user_id = ? AND fcm_token = ?').run(req.user!.id, fcmToken.trim());
  } else {
    db.prepare('DELETE FROM push_subscriptions WHERE user_id = ?').run(req.user!.id);
  }
  res.json({ message: 'Notifications push désactivées.' });
});

router.post('/push/test', (req: AuthRequest, res) => {
  const user = req.user!;
  createNotification(
    user.id,
    'Test MY GESTION by iDEVENIR',
    `Bonjour ${user.first_name}, les notifications push et alertes en temps réel fonctionnent correctement.`,
    'settings'
  );
  res.json({ message: 'Notification test envoyée.' });
});

// --- IMPORTANT COUNTDOWNS ---
function toEndOfDayIso(dateStr: string): string {
  const s = (dateStr || '').trim();
  if (!s) return new Date(Date.now() + 86400000).toISOString();
  if (s.includes('T') || s.includes(' ')) {
    const parsed = new Date(s.replace(' ', 'T'));
    return Number.isNaN(parsed.getTime()) ? s : parsed.toISOString();
  }
  const parsed = new Date(`${s}T18:00:00`);
  return Number.isNaN(parsed.getTime()) ? s : parsed.toISOString();
}

router.get('/countdowns', (req: AuthRequest, res) => {
  const user = req.user!;
  const items: CountdownItem[] = [];

  // 1. Custom important countdowns scoped to the user
  const customRows = db
    .prepare(
      `SELECT ic.*, c.name AS country_name, c.flag_emoji AS country_flag, d.name AS department_name
       FROM important_countdowns ic
       LEFT JOIN countries c ON ic.country_id = c.id
       LEFT JOIN departments d ON ic.department_id = d.id
       WHERE (
         ? = 'drh'
         OR ic.scope = 'global'
         OR (ic.scope = 'pays' AND ic.country_id = ?)
         OR (ic.scope = 'departement' AND ic.country_id = ? AND (ic.department_id = ? OR ? = 'president_national'))
       )
       ORDER BY ic.target_at ASC`
    )
    .all(user.role, user.country_id ?? -1, user.country_id ?? -1, user.department_id ?? -1, user.role) as {
    id: number;
    title: string;
    description: string;
    category: CountdownItem['category'];
    target_at: string;
    importance: CountdownItem['importance'];
    scope: CountdownItem['scope'];
    country_id: number | null;
    country_name: string | null;
    country_flag: string | null;
    department_name: string | null;
    link_module: string | null;
    created_by_user_id: number | null;
  }[];

  for (const r of customRows) {
    items.push({
      id: `custom-${r.id}`,
      source: 'custom',
      source_id: r.id,
      title: r.title,
      description: r.description,
      category: r.category,
      target_at: r.target_at,
      importance: r.importance,
      scope: r.scope,
      country_name: r.country_name,
      country_flag: r.country_flag,
      department_name: r.department_name,
      link_module: r.link_module || 'countdowns',
      can_delete:
        user.role === 'drh' ||
        r.created_by_user_id === user.id ||
        (user.role === 'president_national' && r.country_id === user.country_id),
    });
  }

  // 2. Active Mission deadlines (scoped)
  let mSql = `SELECT m.id, m.title, m.due_date, m.priority, c.name AS country_name, c.flag_emoji AS country_flag, d.name AS department_name
              FROM missions m
              JOIN countries c ON m.country_id = c.id
              JOIN departments d ON m.department_id = d.id
              WHERE m.status IN ('a_faire', 'en_cours', 'en_attente')`;
  const mParams: (string | number)[] = [];
  if (user.role === 'president_national') {
    mSql += ' AND m.country_id = ?';
    mParams.push(user.country_id ?? -1);
  } else if (user.role === 'responsable_departement') {
    mSql += ' AND m.country_id = ? AND m.department_id = ?';
    mParams.push(user.country_id ?? -1, user.department_id ?? -1);
  } else if (user.role === 'membre') {
    mSql += ' AND (m.manager_user_id = ? OR EXISTS (SELECT 1 FROM mission_assignees ma WHERE ma.mission_id = m.id AND ma.user_id = ?))';
    mParams.push(user.id, user.id);
  }
  const missionRows = db.prepare(`${mSql} ORDER BY m.due_date ASC LIMIT 12`).all(...mParams) as {
    id: number;
    title: string;
    due_date: string;
    priority: string;
    country_name: string;
    country_flag: string;
    department_name: string;
  }[];

  for (const m of missionRows) {
    items.push({
      id: `mission-${m.id}`,
      source: 'mission',
      source_id: m.id,
      title: `Échéance mission : ${m.title}`,
      description: `${m.department_name} · ${m.country_name}`,
      category: 'mission',
      target_at: toEndOfDayIso(m.due_date),
      importance: m.priority === 'critique' ? 'critique' : m.priority === 'haute' ? 'important' : 'normal',
      scope: 'departement',
      country_name: m.country_name,
      country_flag: m.country_flag,
      department_name: m.department_name,
      link_module: 'missions',
      can_delete: false,
    });
  }

  // 3. Upcoming Meetings (scoped)
  let mtSql = `SELECT mt.id, mt.title, mt.meeting_date, mt.location_or_link, c.name AS country_name, c.flag_emoji AS country_flag, d.name AS department_name
               FROM meetings mt
               LEFT JOIN countries c ON mt.country_id = c.id
               LEFT JOIN departments d ON mt.department_id = d.id
               WHERE 1=1`;
  const mtParams: (string | number)[] = [];
  if (user.role === 'president_national') {
    mtSql += ' AND (mt.country_id IS NULL OR mt.country_id = ?)';
    mtParams.push(user.country_id ?? -1);
  } else if (user.role === 'responsable_departement' || user.role === 'membre') {
    mtSql += ' AND (mt.country_id IS NULL OR (mt.country_id = ? AND (mt.department_id IS NULL OR mt.department_id = ?)))';
    mtParams.push(user.country_id ?? -1, user.department_id ?? -1);
  }
  const meetingRows = db.prepare(`${mtSql} ORDER BY mt.meeting_date ASC LIMIT 10`).all(...mtParams) as {
    id: number;
    title: string;
    meeting_date: string;
    location_or_link: string;
    country_name: string | null;
    country_flag: string | null;
    department_name: string | null;
  }[];

  for (const mt of meetingRows) {
    items.push({
      id: `meeting-${mt.id}`,
      source: 'meeting',
      source_id: mt.id,
      title: `Réunion : ${mt.title}`,
      description: mt.location_or_link,
      category: 'assemblee',
      target_at: toEndOfDayIso(mt.meeting_date),
      importance: 'important',
      scope: mt.country_name ? 'pays' : 'global',
      country_name: mt.country_name,
      country_flag: mt.country_flag,
      department_name: mt.department_name,
      link_module: 'meetings',
      can_delete: false,
    });
  }

  // 4. Upcoming Trainings & Active Projects
  let trSql = `SELECT t.id, t.title, t.schedule_date, t.instructor, c.name AS country_name, c.flag_emoji AS country_flag
               FROM trainings t
               LEFT JOIN countries c ON t.country_id = c.id
               WHERE t.status IN ('planifiee', 'ouverte')`;
  const trParams: (string | number)[] = [];
  if (user.role !== 'drh') {
    trSql += ' AND (t.country_id IS NULL OR t.country_id = ?)';
    trParams.push(user.country_id ?? -1);
  }
  const trainingRows = db.prepare(`${trSql} ORDER BY t.schedule_date ASC LIMIT 8`).all(...trParams) as {
    id: number;
    title: string;
    schedule_date: string;
    instructor: string;
    country_name: string | null;
    country_flag: string | null;
  }[];

  for (const tr of trainingRows) {
    items.push({
      id: `training-${tr.id}`,
      source: 'training',
      source_id: tr.id,
      title: `Formation : ${tr.title}`,
      description: `Animateur : ${tr.instructor}`,
      category: 'formation',
      target_at: toEndOfDayIso(tr.schedule_date),
      importance: 'normal',
      scope: tr.country_name ? 'pays' : 'global',
      country_name: tr.country_name,
      country_flag: tr.country_flag,
      department_name: null,
      link_module: 'trainings',
      can_delete: false,
    });
  }

  items.sort((a, b) => new Date(a.target_at).getTime() - new Date(b.target_at).getTime());
  res.json({ countdowns: items });
});

router.post(
  '/countdowns',
  requireRole('drh', 'president_national', 'responsable_departement'),
  (req: AuthRequest, res) => {
    const user = req.user!;
    const { title, description, category, targetAt, importance, scope, countryId, departmentId, linkModule } =
      req.body as {
        title: string;
        description?: string;
        category?: CountdownItem['category'];
        targetAt: string;
        importance?: CountdownItem['importance'];
        scope?: 'global' | 'pays' | 'departement';
        countryId?: number | null;
        departmentId?: number | null;
        linkModule?: string;
      };

    if (!title?.trim() || !targetAt?.trim()) {
      res.status(400).json({ error: 'Titre et date/heure cible requis.' });
      return;
    }

    const parsedDate = new Date(targetAt);
    if (Number.isNaN(parsedDate.getTime())) {
      res.status(400).json({ error: 'Format de date ou d’heure invalide.' });
      return;
    }

    let safeScope: 'global' | 'pays' | 'departement' = scope || 'global';
    if (user.role === 'president_national' && safeScope === 'global') safeScope = 'pays';
    if (user.role === 'responsable_departement') safeScope = 'departement';

    const effectiveCountry = safeScope === 'global' ? null : user.role === 'drh' ? (countryId ?? null) : user.country_id;
    const effectiveDept =
      safeScope !== 'departement'
        ? null
        : user.role === 'responsable_departement'
          ? user.department_id
          : (departmentId ?? null);

    if (safeScope !== 'global' && !effectiveCountry) {
      res.status(400).json({ error: 'Veuillez sélectionner une représentation nationale pour ce compte à rebours.' });
      return;
    }

    const insert = db
      .prepare(
        `INSERT INTO important_countdowns
           (title, description, category, target_at, importance, scope, country_id, department_id, link_module, created_by_user_id)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        title.trim(),
        (description || '').trim(),
        category || 'echeance',
        parsedDate.toISOString(),
        importance || 'important',
        safeScope,
        effectiveCountry,
        effectiveDept,
        linkModule || 'countdowns',
        user.id
      );

    const newId = Number(insert.lastInsertRowid);

    let targetsSql = "SELECT id FROM users WHERE status = 'active' AND id != ?";
    const tParams: (string | number)[] = [user.id];
    if (safeScope === 'pays') {
      targetsSql += ' AND country_id = ?';
      tParams.push(effectiveCountry ?? -1);
    } else if (safeScope === 'departement') {
      targetsSql += ' AND country_id = ? AND department_id = ?';
      tParams.push(effectiveCountry ?? -1, effectiveDept ?? -1);
    }
    const recipients = db.prepare(targetsSql).all(...tParams) as { id: number }[];
    for (const r of recipients) {
      createNotification(
        r.id,
        `Échéance importante : ${title.trim()}`,
        `Nouveau compte à rebours planifié pour le ${parsedDate.toLocaleDateString('fr-FR')}.`,
        'countdowns'
      );
    }

    logAudit(user.id, 'COUNTDOWN_CREATED', 'countdown', newId, `Compte à rebours : ${title.trim()}`, getClientIp(req));
    res.status(201).json({ id: newId });
  }
);

router.delete('/countdowns/:id', (req: AuthRequest, res) => {
  const user = req.user!;
  const id = Number(req.params.id);
  const existing = db.prepare('SELECT * FROM important_countdowns WHERE id = ?').get(id) as
    | { id: number; created_by_user_id: number | null; country_id: number | null; title: string }
    | undefined;

  if (!existing) {
    res.status(404).json({ error: 'Compte à rebours introuvable.' });
    return;
  }

  const allowed =
    user.role === 'drh' ||
    existing.created_by_user_id === user.id ||
    (user.role === 'president_national' && existing.country_id === user.country_id);

  if (!allowed) {
    res.status(403).json({ error: 'Vous n’êtes pas autorisé à supprimer ce compte à rebours.' });
    return;
  }

  db.prepare('DELETE FROM important_countdowns WHERE id = ?').run(id);
  logAudit(user.id, 'COUNTDOWN_DELETED', 'countdown', id, `Suppression compte à rebours : ${existing.title}`, getClientIp(req));
  res.json({ message: 'Compte à rebours supprimé.' });
});

// --- AUDIT LOGS ---
router.get('/audit-logs', requireRole('drh', 'president_national'), (req: AuthRequest, res) => {
  const user = req.user!;
  const logs =
    user.role === 'drh'
      ? db
          .prepare(
            `SELECT a.*, u.first_name || ' ' || u.last_name AS actor_name, u.role AS actor_role
             FROM audit_logs a
             LEFT JOIN users u ON a.actor_user_id = u.id
             ORDER BY a.created_at DESC LIMIT 120`
          )
          .all()
      : db
          .prepare(
            `SELECT a.*, u.first_name || ' ' || u.last_name AS actor_name, u.role AS actor_role
             FROM audit_logs a
             JOIN users u ON a.actor_user_id = u.id
             WHERE u.country_id = ?
             ORDER BY a.created_at DESC LIMIT 80`
          )
          .all(user.country_id ?? -1);

  res.json({ logs });
});

export default router;
