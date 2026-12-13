import fs from 'fs';
import crypto from 'crypto';
import { Router } from 'express';
import {
  createNotification,
  db,
  generateMemberCode,
  logAudit,
  notifyAllDrh,
  recordAssignment,
  resolveActiveRepresentation,
  resolveAnyRepresentation,
} from '../db.ts';
import {
  generateSixDigitCode,
  getClientIp,
  hashPassword,
  hashToken,
  requireAuth,
  requireRole,
  type AuthRequest,
} from '../auth.ts';
import { resolveSafeUploadPath, saveProfilePhoto, type UploadedFilePayload } from '../uploads.ts';
import type { UserRole, UserStatus } from '../../shared/types.ts';

const router = Router();
router.use(requireAuth);

// --- DASHBOARD (4 ROLE-TAILORED VIEWS) ---
router.get('/dashboard', (req: AuthRequest, res) => {
  try {
    const user = req.user!;
    const unreadNotifications = (
      db.prepare('SELECT COUNT(*) as c FROM notifications WHERE user_id = ? AND is_read = 0').get(user.id) as {
        c: number;
      }
    ).c;

    if (user.role === 'drh') {
      const membersTotal = (db.prepare("SELECT COUNT(*) as c FROM users WHERE status = 'active'").get() as { c: number }).c;
      const pendingRequests = (
        db.prepare("SELECT COUNT(*) as c FROM member_requests WHERE status = 'pending'").get() as { c: number }
      ).c;
      const countriesActive = (
        db.prepare("SELECT COUNT(*) as c FROM countries WHERE status = 'active'").get() as { c: number }
      ).c;
      const departmentsTotal = (db.prepare('SELECT COUNT(*) as c FROM departments').get() as { c: number }).c;
      const activeMissions = (
        db.prepare("SELECT COUNT(*) as c FROM missions WHERE status IN ('a_faire', 'en_cours', 'en_attente')").get() as {
          c: number;
        }
      ).c;
      const pendingReports = (
        db.prepare("SELECT COUNT(*) as c FROM reports WHERE validation_stage = 'en_attente_drh'").get() as {
          c: number;
        }
      ).c;
      const openOffers = (
        db.prepare("SELECT COUNT(*) as c FROM job_offers WHERE status = 'open'").get() as { c: number }
      ).c;
      const newApplications = (
        db.prepare("SELECT COUNT(*) as c FROM job_applications WHERE status = 'nouvelle'").get() as { c: number }
      ).c;
      const pendingNominations = (
        db.prepare("SELECT COUNT(*) as c FROM nominations WHERE status = 'proposee'").get() as { c: number }
      ).c;

      const countryBreakdown = db
        .prepare(
          `SELECT c.id, c.name, c.flag_emoji, c.status,
                  (SELECT first_name || ' ' || last_name FROM users p WHERE p.id = c.president_user_id) AS president_name,
                  (SELECT COUNT(*) FROM users u WHERE u.country_id = c.id AND u.status = 'active') AS member_count,
                  (SELECT COUNT(*) FROM missions m WHERE m.country_id = c.id AND m.status IN ('a_faire','en_cours')) AS active_missions
           FROM countries c
           ORDER BY member_count DESC, c.name ASC`
        )
        .all();

      const recentReports = db
        .prepare(
          `SELECT r.id, r.title, r.type, r.period, r.validation_stage, r.created_at,
                  u.first_name || ' ' || u.last_name AS author_name,
                  c.name AS country_name, d.name AS department_name
           FROM reports r
           JOIN users u ON r.author_user_id = u.id
           JOIN countries c ON r.country_id = c.id
           LEFT JOIN departments d ON r.department_id = d.id
           ORDER BY r.created_at DESC LIMIT 6`
        )
        .all();

      const recentAudit = db
        .prepare(
          `SELECT a.id, a.action, a.target_type, a.details, a.created_at,
                  u.first_name || ' ' || u.last_name AS actor_name
           FROM audit_logs a
           LEFT JOIN users u ON a.actor_user_id = u.id
           ORDER BY a.created_at DESC LIMIT 8`
        )
        .all();

      res.json({
        role: 'drh',
        unreadNotifications,
        kpis: {
          membersTotal,
          pendingRequests,
          countriesActive,
          departmentsTotal,
          activeMissions,
          pendingReports,
          openOffers,
          newApplications,
          pendingNominations,
        },
        countryBreakdown,
        recentReports,
        recentAudit,
      });
      return;
    }

    if (user.role === 'president_national') {
      if (!user.country_id) {
        res.json({
          role: 'president_national',
          unreadNotifications,
          unassigned: true,
          kpis: {},
        });
        return;
      }

      const membersCount = (
        db.prepare("SELECT COUNT(*) as c FROM users WHERE country_id = ? AND status = 'active'").get(user.country_id) as {
          c: number;
        }
      ).c;
      const activeMissions = (
        db
          .prepare("SELECT COUNT(*) as c FROM missions WHERE country_id = ? AND status IN ('a_faire','en_cours','en_attente')")
          .get(user.country_id) as { c: number }
      ).c;
      const pendingReports = (
        db
          .prepare("SELECT COUNT(*) as c FROM reports WHERE country_id = ? AND validation_stage = 'en_attente_president'")
          .get(user.country_id) as { c: number }
      ).c;
      const activeProjects = (
        db
          .prepare("SELECT COUNT(*) as c FROM projects WHERE country_id = ? AND status IN ('planifie','en_cours')")
          .get(user.country_id) as { c: number }
      ).c;
      const pendingMemberRequests = (
        db
          .prepare("SELECT COUNT(*) as c FROM member_requests WHERE country_id = ? AND status = 'pending'")
          .get(user.country_id) as { c: number }
      ).c;

      const departmentSummary = db
        .prepare(
          `SELECT d.id, d.name,
                  (SELECT COUNT(*) FROM users u WHERE u.country_id = ? AND u.department_id = d.id AND u.status = 'active') AS member_count,
                  (SELECT first_name || ' ' || last_name FROM users h WHERE h.country_id = ? AND h.department_id = d.id AND h.role = 'responsable_departement' AND h.status = 'active' LIMIT 1) AS head_name,
                  (SELECT COUNT(*) FROM missions m WHERE m.country_id = ? AND m.department_id = d.id AND m.status IN ('a_faire','en_cours')) AS active_missions
           FROM departments d
           ORDER BY d.is_default DESC, d.name ASC`
        )
        .all(user.country_id, user.country_id, user.country_id);

      const recentReports = db
        .prepare(
          `SELECT r.id, r.title, r.type, r.period, r.validation_stage, r.created_at,
                  u.first_name || ' ' || u.last_name AS author_name,
                  d.name AS department_name
           FROM reports r
           JOIN users u ON r.author_user_id = u.id
           LEFT JOIN departments d ON r.department_id = d.id
           WHERE r.country_id = ?
           ORDER BY r.created_at DESC LIMIT 6`
        )
        .all(user.country_id);

      const upcomingMeetings = db
        .prepare(
          `SELECT id, title, meeting_date, location_or_link
           FROM meetings
           WHERE (country_id = ? OR country_id IS NULL)
           ORDER BY meeting_date ASC LIMIT 5`
        )
        .all(user.country_id);

      res.json({
        role: 'president_national',
        unreadNotifications,
        kpis: {
          membersCount,
          activeMissions,
          pendingReports,
          activeProjects,
          pendingMemberRequests,
        },
        departmentSummary,
        recentReports,
        upcomingMeetings,
      });
      return;
    }

    if (user.role === 'responsable_departement') {
      if (!user.country_id || !user.department_id) {
        res.json({
          role: 'responsable_departement',
          unreadNotifications,
          unassigned: true,
          kpis: {},
        });
        return;
      }

      const teamCount = (
        db
          .prepare("SELECT COUNT(*) as c FROM users WHERE country_id = ? AND department_id = ? AND status = 'active'")
          .get(user.country_id, user.department_id) as { c: number }
      ).c;
      const activeMissions = (
        db
          .prepare(
            "SELECT COUNT(*) as c FROM missions WHERE country_id = ? AND department_id = ? AND status IN ('a_faire','en_cours','en_attente')"
          )
          .get(user.country_id, user.department_id) as { c: number }
      ).c;
      const pendingReports = (
        db
          .prepare(
            "SELECT COUNT(*) as c FROM reports WHERE country_id = ? AND department_id = ? AND validation_stage = 'en_attente_responsable'"
          )
          .get(user.country_id, user.department_id) as { c: number }
      ).c;
      const deptProjects = (
        db
          .prepare(
            "SELECT COUNT(*) as c FROM projects WHERE country_id = ? AND department_id = ? AND status IN ('planifie','en_cours')"
          )
          .get(user.country_id, user.department_id) as { c: number }
      ).c;

      const teamMembers = db
        .prepare(
          `SELECT id, member_code, first_name, last_name, job_title, role, email
           FROM users
           WHERE country_id = ? AND department_id = ? AND status = 'active'
           ORDER BY role DESC, last_name ASC`
        )
        .all(user.country_id, user.department_id);

      const recentMissions = db
        .prepare(
          `SELECT id, title, due_date, priority, status
           FROM missions
           WHERE country_id = ? AND department_id = ?
           ORDER BY due_date ASC LIMIT 6`
        )
        .all(user.country_id, user.department_id);

      res.json({
        role: 'responsable_departement',
        unreadNotifications,
        kpis: {
          teamCount,
          activeMissions,
          pendingReports,
          deptProjects,
        },
        teamMembers,
        recentMissions,
      });
      return;
    }

    // MEMBRE
    const myMissionsCount = (
      db
        .prepare(
          `SELECT COUNT(DISTINCT m.id) as c
           FROM missions m
           LEFT JOIN mission_assignees ma ON ma.mission_id = m.id
           WHERE (ma.user_id = ? OR m.manager_user_id = ?) AND m.status IN ('a_faire','en_cours','en_attente')`
        )
        .get(user.id, user.id) as { c: number }
    ).c;

    const completedMissionsCount = (
      db
        .prepare(
          `SELECT COUNT(DISTINCT m.id) as c
           FROM missions m
           LEFT JOIN mission_assignees ma ON ma.mission_id = m.id
           WHERE (ma.user_id = ? OR m.manager_user_id = ?) AND m.status = 'terminee'`
        )
        .get(user.id, user.id) as { c: number }
    ).c;

    const myReportsCount = (
      db.prepare('SELECT COUNT(*) as c FROM reports WHERE author_user_id = ?').get(user.id) as { c: number }
    ).c;

    const myTrainingsCount = (
      db.prepare('SELECT COUNT(*) as c FROM training_enrollments WHERE user_id = ?').get(user.id) as { c: number }
    ).c;

    const myMissions = db
      .prepare(
        `SELECT DISTINCT m.id, m.title, m.due_date, m.priority, m.status, d.name AS department_name
         FROM missions m
         JOIN departments d ON m.department_id = d.id
         LEFT JOIN mission_assignees ma ON ma.mission_id = m.id
         WHERE ma.user_id = ? OR m.manager_user_id = ?
         ORDER BY m.due_date ASC LIMIT 6`
      )
      .all(user.id, user.id);

    const recentAnnouncements = db
      .prepare(
        `SELECT a.id, a.title, a.content, a.priority, a.scope, a.created_at
         FROM announcements a
         WHERE a.scope = 'global'
            OR (a.scope = 'pays' AND a.country_id = ?)
            OR (a.scope = 'departement' AND a.country_id = ? AND a.department_id = ?)
         ORDER BY a.created_at DESC LIMIT 4`
      )
      .all(user.country_id ?? -1, user.country_id ?? -1, user.department_id ?? -1);

    res.json({
      role: 'membre',
      unreadNotifications,
      kpis: {
        myMissionsCount,
        completedMissionsCount,
        myReportsCount,
        myTrainingsCount,
      },
      myMissions,
      recentAnnouncements,
    });
  } catch (err) {
    console.error('Dashboard error:', err);
    res.status(500).json({ error: 'Erreur lors du chargement du tableau de bord.' });
  }
});

// --- WORLD COUNTRIES CATALOG (DRH ONLY) ---
router.get('/world-countries', requireRole('drh'), (_req, res) => {
  try {
    const countries = db
      .prepare('SELECT code, iso3, name, official_name, flag_emoji, dial_code FROM world_countries ORDER BY name ASC')
      .all();
    res.json({ countries });
  } catch (err) {
    console.error('World countries error:', err);
    res.status(500).json({ error: 'Impossible de charger le catalogue mondial des pays.' });
  }
});

// --- COUNTRIES / NATIONAL REPRESENTATIONS ---
router.get('/countries', (req: AuthRequest, res) => {
  try {
    const user = req.user!;
    let whereClause = '';
    const params: (string | number)[] = [];

    if (user.role !== 'drh') {
      if (!user.country_id) {
        res.json({ countries: [] });
        return;
      }
      whereClause = 'WHERE c.id = ?';
      params.push(user.country_id);
    }

    const countries = db
      .prepare(
        `SELECT c.*,
                (SELECT p.first_name || ' ' || p.last_name FROM users p WHERE p.id = c.president_user_id) AS president_name,
                (SELECT COUNT(*) FROM users u WHERE u.country_id = c.id AND u.status = 'active') AS member_count,
                (SELECT COUNT(*) FROM users u WHERE u.country_id = c.id AND u.role = 'responsable_departement' AND u.status = 'active') AS department_head_count,
                (SELECT COUNT(*) FROM departments d WHERE d.status = 'active' AND (d.country_id = c.id OR EXISTS (SELECT 1 FROM users u WHERE u.country_id = c.id AND u.department_id = d.id AND u.status = 'active'))) AS active_department_count,
                (SELECT COUNT(*) FROM projects pr WHERE pr.country_id = c.id) AS project_count
         FROM countries c
         ${whereClause}
         ORDER BY c.name ASC`
      )
      .all(...params);

    res.json({ countries });
  } catch (err) {
    console.error('Countries list error:', err);
    res.status(500).json({ error: 'Impossible de charger les représentations nationales.' });
  }
});

router.get('/countries/:id/details', (req: AuthRequest, res) => {
  try {
    const countryId = Number(req.params.id);
    const user = req.user!;

    if (user.role !== 'drh' && user.country_id !== countryId) {
      res.status(403).json({ error: 'Accès interdit aux données d’un autre pays.' });
      return;
    }

    const country = db
      .prepare(
        `SELECT c.*, (SELECT p.first_name || ' ' || p.last_name FROM users p WHERE p.id = c.president_user_id) AS president_name
         FROM countries c WHERE c.id = ?`
      )
      .get(countryId);

    if (!country) {
      res.status(404).json({ error: 'Pays introuvable.' });
      return;
    }

    let membersQuery = `SELECT u.id, u.member_code, u.first_name, u.last_name, u.email, u.phone, u.role, u.job_title, u.status, u.photo_filename, u.joined_at, d.name AS department_name
                        FROM users u LEFT JOIN departments d ON u.department_id = d.id
                        WHERE u.country_id = ?`;
    const memberParams: (string | number)[] = [countryId];
    if (user.role === 'responsable_departement') {
      membersQuery += ' AND u.department_id = ?';
      memberParams.push(user.department_id ?? -1);
    } else if (user.role === 'membre') {
      membersQuery += ' AND u.id = ?';
      memberParams.push(user.id);
    }
    membersQuery += ' ORDER BY u.role ASC, u.last_name ASC';

    const members = db.prepare(membersQuery).all(...memberParams);

    const departmentHeads =
      user.role === 'responsable_departement' || user.role === 'membre'
        ? db
            .prepare(
              `SELECT u.id, u.member_code, u.first_name, u.last_name, u.job_title, d.name AS department_name
               FROM users u LEFT JOIN departments d ON u.department_id = d.id
               WHERE u.country_id = ? AND u.department_id = ? AND u.role = 'responsable_departement' AND u.status = 'active'`
            )
            .all(countryId, user.department_id ?? -1)
        : db
            .prepare(
              `SELECT u.id, u.member_code, u.first_name, u.last_name, u.job_title, d.name AS department_name
               FROM users u LEFT JOIN departments d ON u.department_id = d.id
               WHERE u.country_id = ? AND u.role = 'responsable_departement' AND u.status = 'active'`
            )
            .all(countryId);

    const deptConditions =
      user.role === 'responsable_departement' || user.role === 'membre'
        ? 'AND d.id = ?'
        : '';
    const deptParams: (string | number)[] =
      user.role === 'responsable_departement' || user.role === 'membre'
        ? [countryId, countryId, user.department_id ?? -1]
        : [countryId, countryId];

    const activeDepartments = db
      .prepare(
        `SELECT d.id, d.name, d.description, d.status,
                (SELECT COUNT(*) FROM users u WHERE u.country_id = ? AND u.department_id = d.id AND u.status = 'active') AS member_count,
                (SELECT u.first_name || ' ' || u.last_name FROM users u WHERE u.country_id = ? AND u.department_id = d.id AND u.role = 'responsable_departement' AND u.status = 'active' LIMIT 1) AS head_name
         FROM departments d
         WHERE d.status = 'active' ${deptConditions}
         ORDER BY d.is_default DESC, d.name ASC`
      )
      .all(...deptParams);

    const projects =
      user.role === 'responsable_departement' || user.role === 'membre'
        ? db
            .prepare(
              `SELECT p.*, d.name AS department_name FROM projects p
               JOIN departments d ON p.department_id = d.id
               WHERE p.country_id = ? AND p.department_id = ?
               ORDER BY p.created_at DESC`
            )
            .all(countryId, user.department_id ?? -1)
        : db
            .prepare(
              `SELECT p.*, d.name AS department_name FROM projects p
               JOIN departments d ON p.department_id = d.id
               WHERE p.country_id = ?
               ORDER BY p.created_at DESC`
            )
            .all(countryId);

    const meetings = db
      .prepare('SELECT * FROM meetings WHERE country_id = ? ORDER BY meeting_date DESC LIMIT 10')
      .all(countryId);

    const reports =
      user.role === 'responsable_departement'
        ? db
            .prepare(
              `SELECT r.id, r.title, r.type, r.period, r.validation_stage, r.created_at,
                      u.first_name || ' ' || u.last_name AS author_name, d.name AS department_name
               FROM reports r
               JOIN users u ON r.author_user_id = u.id
               LEFT JOIN departments d ON r.department_id = d.id
               WHERE r.country_id = ? AND r.department_id = ?
               ORDER BY r.created_at DESC LIMIT 15`
            )
            .all(countryId, user.department_id ?? -1)
        : user.role === 'membre'
          ? db
              .prepare(
                `SELECT r.id, r.title, r.type, r.period, r.validation_stage, r.created_at,
                        u.first_name || ' ' || u.last_name AS author_name, d.name AS department_name
                 FROM reports r
                 JOIN users u ON r.author_user_id = u.id
                 LEFT JOIN departments d ON r.department_id = d.id
                 WHERE r.country_id = ? AND r.author_user_id = ?
                 ORDER BY r.created_at DESC LIMIT 15`
              )
              .all(countryId, user.id)
          : db
              .prepare(
                `SELECT r.id, r.title, r.type, r.period, r.validation_stage, r.created_at,
                        u.first_name || ' ' || u.last_name AS author_name, d.name AS department_name
                 FROM reports r
                 JOIN users u ON r.author_user_id = u.id
                 LEFT JOIN departments d ON r.department_id = d.id
                 WHERE r.country_id = ?
                 ORDER BY r.created_at DESC LIMIT 15`
              )
              .all(countryId);

    res.json({ country, members, departmentHeads, activeDepartments, projects, meetings, reports });
  } catch (err) {
    console.error('Country details error:', err);
    res.status(500).json({ error: 'Erreur lors du chargement du pays.' });
  }
});

router.post('/countries', requireRole('drh'), (req: AuthRequest, res) => {
  try {
    const { countryCode, name, officialName, code, flagEmoji, dialCode, status, presidentUserId, description } =
      req.body as {
        countryCode?: string;
        name?: string;
        officialName?: string;
        code?: string;
        flagEmoji?: string;
        dialCode?: string;
        status?: 'active' | 'inactive';
        presidentUserId?: number | null;
        description?: string;
      };

    const lookupCode = (countryCode || code || '').trim().toUpperCase();
    const worldEntry = lookupCode
      ? (db
          .prepare('SELECT code, iso3, name, official_name, flag_emoji, dial_code FROM world_countries WHERE code = ?')
          .get(lookupCode) as
          | { code: string; iso3: string; name: string; official_name: string; flag_emoji: string; dial_code: string }
          | undefined)
      : undefined;

    const finalName = (name?.trim() || worldEntry?.name || '').trim();
    const finalOfficialName = (officialName?.trim() || worldEntry?.official_name || finalName).trim();
    const finalCode = (code?.trim() || worldEntry?.code || lookupCode).trim().toUpperCase();
    const finalFlag = (flagEmoji?.trim() || worldEntry?.flag_emoji || '🌍').trim();
    const finalDial = (dialCode?.trim() || worldEntry?.dial_code || '').trim();
    const finalStatus: 'active' | 'inactive' = status === 'inactive' ? 'inactive' : 'active';
    const nextPresidentId = presidentUserId ? Number(presidentUserId) : null;

    if (!finalName || !finalCode || !/^[A-Z]{2,4}$/.test(finalCode)) {
      res.status(400).json({ error: 'Nom du pays et code ISO valide (2 à 4 lettres) requis.' });
      return;
    }

    if (status !== undefined && status !== 'active' && status !== 'inactive') {
      res.status(400).json({ error: 'Statut invalide (actif ou inactif uniquement).' });
      return;
    }

    let targetPresident: { id: number; department_id: number | null; job_title: string | null } | undefined;
    if (nextPresidentId) {
      targetPresident = db
        .prepare("SELECT id, department_id, job_title FROM users WHERE id = ? AND status = 'active'")
        .get(nextPresidentId) as { id: number; department_id: number | null; job_title: string | null } | undefined;
      if (!targetPresident) {
        res.status(400).json({ error: 'Le Président national sélectionné est introuvable ou inactif.' });
        return;
      }
    }

    const result = db
      .prepare(
        `INSERT INTO countries (name, official_name, code, flag_emoji, dial_code, president_user_id, status, description)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        finalName,
        finalOfficialName,
        finalCode,
        finalFlag,
        finalDial,
        nextPresidentId,
        finalStatus,
        description?.trim() || null
      );

    const newId = Number(result.lastInsertRowid);

    // Automatically attach existing members, requests, offers & applications referencing this ISO code
    db.prepare('UPDATE users SET country_id = ? WHERE UPPER(country_code) = ? AND country_id IS NULL').run(
      newId,
      finalCode
    );
    db.prepare('UPDATE member_requests SET country_id = ? WHERE UPPER(country_code) = ? AND country_id IS NULL').run(
      newId,
      finalCode
    );
    db.prepare('UPDATE job_offers SET country_id = ? WHERE UPPER(country_code) = ? AND country_id IS NULL').run(
      newId,
      finalCode
    );
    db.prepare('UPDATE job_applications SET country_id = ? WHERE UPPER(country_code) = ? AND country_id IS NULL').run(
      newId,
      finalCode
    );
    db.prepare('UPDATE member_assignments SET country_id = ? WHERE UPPER(country_code) = ? AND country_id IS NULL').run(
      newId,
      finalCode
    );

    if (nextPresidentId && targetPresident) {
      db.prepare(
        "UPDATE users SET role = 'president_national', country_id = ?, country_code = ?, job_title = COALESCE(NULLIF(job_title, ''), 'Président national'), updated_at = datetime('now') WHERE id = ?"
      ).run(newId, finalCode, nextPresidentId);
      recordAssignment(
        nextPresidentId,
        newId,
        targetPresident.department_id ?? null,
        'president_national',
        targetPresident.job_title || 'Président national',
        req.user!.id,
        'Nomination en tant que Président national lors de la création de la représentation',
        finalCode
      );
      createNotification(
        nextPresidentId,
        'Nomination comme Président national',
        `Vous avez été désigné(e) Président national pour ${finalName}.`,
        'countries'
      );
    }

    logAudit(
      req.user!.id,
      'COUNTRY_CREATED',
      'country',
      newId,
      `Création de la représentation : ${finalName} (${finalCode}, statut=${finalStatus})`,
      getClientIp(req)
    );
    res.status(201).json({ id: newId });
  } catch (err) {
    console.error('Create country error:', err);
    res.status(400).json({ error: 'Cette représentation nationale ou ce code ISO existe déjà.' });
  }
});

router.patch('/countries/:id', requireRole('drh'), (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    const { name, officialName, code, flagEmoji, dialCode, status, presidentUserId, description } = req.body as {
      name?: string;
      officialName?: string;
      code?: string;
      flagEmoji?: string;
      dialCode?: string;
      status?: 'active' | 'inactive';
      presidentUserId?: number | null;
      description?: string;
    };

    if (status !== undefined && status !== 'active' && status !== 'inactive') {
      res.status(400).json({ error: 'Statut invalide (actif ou inactif uniquement).' });
      return;
    }

    const existing = db.prepare('SELECT * FROM countries WHERE id = ?').get(id) as
      | {
          name: string;
          official_name: string | null;
          code: string;
          flag_emoji: string;
          dial_code: string | null;
          status: string;
          president_user_id: number | null;
          description: string | null;
        }
      | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Pays introuvable.' });
      return;
    }

    const nextCode = code?.trim().toUpperCase() ?? existing.code;
    if (!/^[A-Z]{2,4}$/.test(nextCode)) {
      res.status(400).json({ error: 'Code ISO invalide.' });
      return;
    }

    const worldEntry = db
      .prepare('SELECT official_name, dial_code FROM world_countries WHERE code = ?')
      .get(nextCode) as { official_name: string; dial_code: string } | undefined;

    const nextPresidentId = presidentUserId !== undefined ? presidentUserId : existing.president_user_id;
    if (nextPresidentId) {
      const presExists = db
        .prepare("SELECT id FROM users WHERE id = ? AND status = 'active'")
        .get(nextPresidentId);
      if (!presExists) {
        res.status(400).json({ error: 'Le Président national sélectionné est introuvable ou inactif.' });
        return;
      }
    }

    db.prepare(
      `UPDATE countries
       SET name = ?, official_name = ?, code = ?, flag_emoji = ?, dial_code = ?, status = ?, president_user_id = ?, description = ?
       WHERE id = ?`
    ).run(
      name?.trim() ?? existing.name,
      officialName?.trim() ?? existing.official_name ?? worldEntry?.official_name ?? null,
      nextCode,
      flagEmoji?.trim() ?? existing.flag_emoji,
      dialCode?.trim() ?? existing.dial_code ?? worldEntry?.dial_code ?? null,
      status ?? existing.status,
      nextPresidentId,
      description !== undefined ? description : existing.description,
      id
    );

    if (presidentUserId && presidentUserId !== existing.president_user_id) {
      const targetUser = db
        .prepare('SELECT department_id, job_title FROM users WHERE id = ?')
        .get(presidentUserId) as { department_id: number | null; job_title: string | null } | undefined;
      db.prepare(
        "UPDATE users SET role = 'president_national', country_id = ?, country_code = ?, job_title = COALESCE(NULLIF(job_title, ''), 'Président national'), updated_at = datetime('now') WHERE id = ?"
      ).run(id, nextCode, presidentUserId);
      recordAssignment(
        presidentUserId,
        id,
        targetUser?.department_id ?? null,
        'president_national',
        targetUser?.job_title || 'Président national',
        req.user!.id,
        'Nomination en tant que Président national',
        nextCode
      );
      createNotification(
        presidentUserId,
        'Nomination comme Président national',
        `Vous avez été désigné(e) Président national pour ${name?.trim() ?? existing.name}.`,
        'countries'
      );
    }

    logAudit(req.user!.id, 'COUNTRY_UPDATED', 'country', id, `Mise à jour du pays #${id}`, getClientIp(req));
    res.json({ message: 'Représentation nationale mise à jour.' });
  } catch (err) {
    console.error('Update country error:', err);
    res.status(500).json({ error: 'Impossible de mettre à jour ce pays.' });
  }
});

// --- DEPARTMENTS ---
router.get('/departments', (req: AuthRequest, res) => {
  try {
    const user = req.user!;
    const countryFilter = req.query.countryId ? Number(req.query.countryId) : null;

    let depts = db
      .prepare(
        `SELECT d.*, c.name AS country_name
         FROM departments d
         LEFT JOIN countries c ON d.country_id = c.id
         ORDER BY d.is_default DESC, d.name ASC`
      )
      .all() as {
      id: number;
      name: string;
      slug: string;
      description: string;
      is_default: number;
      status: 'active' | 'inactive';
      country_id: number | null;
      country_name: string | null;
      created_at: string;
    }[];

    if (user.role === 'responsable_departement' || user.role === 'membre') {
      depts = depts.filter((d) => d.id === user.department_id);
    }

    const enriched = depts.map((d) => {
      let memberCount = 0;
      let missionCount = 0;
      let projectCount = 0;
      let headName: string | null = null;
      let headUserId: number | null = null;

      if (user.role === 'drh') {
        const effectiveCountry = countryFilter ?? d.country_id;
        if (effectiveCountry) {
          memberCount = (
            db
              .prepare("SELECT COUNT(*) as c FROM users WHERE department_id = ? AND country_id = ? AND status = 'active'")
              .get(d.id, effectiveCountry) as { c: number }
          ).c;
          missionCount = (
            db
              .prepare("SELECT COUNT(*) as c FROM missions WHERE department_id = ? AND country_id = ? AND status != 'annulee'")
              .get(d.id, effectiveCountry) as { c: number }
          ).c;
          projectCount = (
            db
              .prepare('SELECT COUNT(*) as c FROM projects WHERE department_id = ? AND country_id = ?')
              .get(d.id, effectiveCountry) as { c: number }
          ).c;
          const head = db
            .prepare(
              "SELECT id, first_name || ' ' || last_name AS full_name FROM users WHERE department_id = ? AND country_id = ? AND role = 'responsable_departement' AND status = 'active' LIMIT 1"
            )
            .get(d.id, effectiveCountry) as { id: number; full_name: string } | undefined;
          headName = head?.full_name ?? null;
          headUserId = head?.id ?? null;
        } else {
          memberCount = (
            db.prepare("SELECT COUNT(*) as c FROM users WHERE department_id = ? AND status = 'active'").get(d.id) as {
              c: number;
            }
          ).c;
          missionCount = (
            db.prepare("SELECT COUNT(*) as c FROM missions WHERE department_id = ? AND status != 'annulee'").get(d.id) as {
              c: number;
            }
          ).c;
          projectCount = (
            db.prepare('SELECT COUNT(*) as c FROM projects WHERE department_id = ?').get(d.id) as { c: number }
          ).c;
          const head = db
            .prepare(
              "SELECT id, first_name || ' ' || last_name AS full_name FROM users WHERE department_id = ? AND role = 'responsable_departement' AND status = 'active' LIMIT 1"
            )
            .get(d.id) as { id: number; full_name: string } | undefined;
          headName = head?.full_name ?? null;
          headUserId = head?.id ?? null;
        }
      } else if (user.country_id) {
        memberCount = (
          db
            .prepare("SELECT COUNT(*) as c FROM users WHERE department_id = ? AND country_id = ? AND status = 'active'")
            .get(d.id, user.country_id) as { c: number }
        ).c;
        missionCount = (
          db
            .prepare("SELECT COUNT(*) as c FROM missions WHERE department_id = ? AND country_id = ? AND status != 'annulee'")
            .get(d.id, user.country_id) as { c: number }
        ).c;
        projectCount = (
          db
            .prepare('SELECT COUNT(*) as c FROM projects WHERE department_id = ? AND country_id = ?')
            .get(d.id, user.country_id) as { c: number }
        ).c;
        const head = db
          .prepare(
            "SELECT id, first_name || ' ' || last_name AS full_name FROM users WHERE department_id = ? AND country_id = ? AND role = 'responsable_departement' AND status = 'active' LIMIT 1"
          )
          .get(d.id, user.country_id) as { id: number; full_name: string } | undefined;
        headName = head?.full_name ?? null;
        headUserId = head?.id ?? null;
      }

      return {
        ...d,
        member_count: memberCount,
        mission_count: missionCount,
        project_count: projectCount,
        head_name: headName,
        head_user_id: headUserId,
      };
    });

    res.json({ departments: enriched });
  } catch (err) {
    console.error('Departments list error:', err);
    res.status(500).json({ error: 'Impossible de charger les départements.' });
  }
});

router.get('/departments/:id/details', (req: AuthRequest, res) => {
  try {
    const deptId = Number(req.params.id);
    const user = req.user!;

    if ((user.role === 'responsable_departement' || user.role === 'membre') && user.department_id !== deptId) {
      res.status(403).json({ error: 'Accès interdit aux données d’un autre département.' });
      return;
    }

    const department = db
      .prepare(
        `SELECT d.*, c.name AS country_name
         FROM departments d
         LEFT JOIN countries c ON d.country_id = c.id
         WHERE d.id = ?`
      )
      .get(deptId);

    if (!department) {
      res.status(404).json({ error: 'Département introuvable.' });
      return;
    }

    const scopedCountryId =
      user.role === 'drh'
        ? req.query.countryId
          ? Number(req.query.countryId)
          : null
        : user.country_id ?? -1;

    const countryClause = scopedCountryId ? ' AND u.country_id = ?' : '';
    const countryArgs = scopedCountryId ? [deptId, scopedCountryId] : [deptId];

    let membersSql = `SELECT u.id, u.member_code, u.first_name, u.last_name, u.email, u.phone, u.role, u.job_title, u.status, u.photo_filename, u.joined_at, c.name AS country_name, c.flag_emoji AS country_flag
                      FROM users u
                      LEFT JOIN countries c ON u.country_id = c.id
                      WHERE u.department_id = ? ${countryClause}`;
    const membersArgs: (string | number)[] = [...countryArgs];
    if (user.role === 'membre') {
      membersSql += ' AND u.id = ?';
      membersArgs.push(user.id);
    }
    membersSql += ' ORDER BY u.role ASC, u.last_name ASC';
    const members = db.prepare(membersSql).all(...membersArgs);

    const heads = db
      .prepare(
        `SELECT u.id, u.member_code, u.first_name, u.last_name, u.job_title, c.name AS country_name, c.flag_emoji AS country_flag
         FROM users u
         LEFT JOIN countries c ON u.country_id = c.id
         WHERE u.department_id = ? ${countryClause} AND u.role = 'responsable_departement' AND u.status = 'active'`
      )
      .all(...countryArgs);

    const pCountryClause = scopedCountryId ? ' AND p.country_id = ?' : '';
    const projects = db
      .prepare(
        `SELECT p.*, c.name AS country_name
         FROM projects p
         JOIN countries c ON p.country_id = c.id
         WHERE p.department_id = ? ${pCountryClause}
         ORDER BY p.created_at DESC LIMIT 20`
      )
      .all(...countryArgs);

    const mCountryClause = scopedCountryId ? ' AND m.country_id = ?' : '';
    const missions = db
      .prepare(
        `SELECT m.id, m.title, m.due_date, m.priority, m.status, c.name AS country_name
         FROM missions m
         JOIN countries c ON m.country_id = c.id
         WHERE m.department_id = ? ${mCountryClause}
         ORDER BY m.due_date ASC LIMIT 20`
      )
      .all(...countryArgs);

    const rCountryClause = scopedCountryId ? ' AND r.country_id = ?' : '';
    const reports = db
      .prepare(
        `SELECT r.id, r.title, r.type, r.period, r.validation_stage, r.created_at,
                u.first_name || ' ' || u.last_name AS author_name, c.name AS country_name
         FROM reports r
         JOIN users u ON r.author_user_id = u.id
         JOIN countries c ON r.country_id = c.id
         WHERE r.department_id = ? ${rCountryClause}
         ORDER BY r.created_at DESC LIMIT 20`
      )
      .all(...countryArgs);

    res.json({ department, members, heads, projects, missions, reports });
  } catch (err) {
    console.error('Department details error:', err);
    res.status(500).json({ error: 'Erreur lors du chargement du département.' });
  }
});

router.post('/departments', requireRole('drh'), (req: AuthRequest, res) => {
  try {
    const { name, description, countryId } = req.body as {
      name: string;
      description: string;
      countryId?: number | null;
    };
    if (!name?.trim() || !description?.trim()) {
      res.status(400).json({ error: 'Nom et description requis.' });
      return;
    }

    const slug = name
      .trim()
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '');

    const result = db
      .prepare("INSERT INTO departments (name, slug, description, is_default, status, country_id) VALUES (?, ?, ?, 0, 'active', ?)")
      .run(name.trim(), slug, description.trim(), countryId ?? null);

    logAudit(
      req.user!.id,
      'DEPARTMENT_CREATED',
      'department',
      Number(result.lastInsertRowid),
      `Création du département ${name.trim()}`,
      getClientIp(req)
    );
    res.status(201).json({ id: Number(result.lastInsertRowid) });
  } catch (err) {
    console.error('Create dept error:', err);
    res.status(400).json({ error: 'Un département avec ce nom existe déjà.' });
  }
});

router.patch('/departments/:id', requireRole('drh'), (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    const { name, description, status, countryId } = req.body as {
      name?: string;
      description?: string;
      status?: 'active' | 'inactive';
      countryId?: number | null;
    };
    const existing = db.prepare('SELECT * FROM departments WHERE id = ?').get(id) as
      | { name: string; description: string; status: string; country_id: number | null }
      | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Département introuvable.' });
      return;
    }

    db.prepare('UPDATE departments SET name = ?, description = ?, status = ?, country_id = ? WHERE id = ?').run(
      name?.trim() || existing.name,
      description?.trim() || existing.description,
      status ?? existing.status,
      countryId !== undefined ? countryId : existing.country_id,
      id
    );
    logAudit(req.user!.id, 'DEPARTMENT_UPDATED', 'department', id, `Modification département #${id}`, getClientIp(req));
    res.json({ message: 'Département mis à jour.' });
  } catch (err) {
    console.error('Update dept error:', err);
    res.status(500).json({ error: 'Erreur lors de la mise à jour du département.' });
  }
});

router.post('/departments/:id/members', requireRole('drh'), (req: AuthRequest, res) => {
  try {
    const deptId = Number(req.params.id);
    const { userId, makeHead, jobTitle } = req.body as {
      userId: number;
      makeHead?: boolean;
      jobTitle?: string;
    };

    const dept = db.prepare('SELECT id, name, country_id FROM departments WHERE id = ?').get(deptId) as
      | { id: number; name: string; country_id: number | null }
      | undefined;
    if (!dept) {
      res.status(404).json({ error: 'Département introuvable.' });
      return;
    }

    const target = db.prepare('SELECT id, country_id, role, job_title FROM users WHERE id = ?').get(Number(userId)) as
      | { id: number; country_id: number | null; role: UserRole; job_title: string | null }
      | undefined;
    if (!target) {
      res.status(404).json({ error: 'Membre introuvable.' });
      return;
    }

    const nextRole: UserRole = makeHead ? 'responsable_departement' : target.role;
    const nextCountryId = target.country_id ?? dept.country_id ?? null;
    const nextJobTitle = jobTitle?.trim() || (makeHead ? `Responsable ${dept.name}` : target.job_title);

    db.prepare(
      "UPDATE users SET department_id = ?, country_id = ?, role = ?, job_title = ?, updated_at = datetime('now') WHERE id = ?"
    ).run(deptId, nextCountryId, nextRole, nextJobTitle, target.id);

    recordAssignment(
      target.id,
      nextCountryId,
      deptId,
      nextRole,
      nextJobTitle,
      req.user!.id,
      makeHead ? `Nommé responsable du département ${dept.name}` : `Affecté au département ${dept.name}`
    );

    createNotification(
      target.id,
      makeHead ? `Nomination responsable — ${dept.name}` : `Affectation département — ${dept.name}`,
      makeHead
        ? `Vous avez été désigné(e) responsable du département ${dept.name}.`
        : `Vous avez été rattaché(e) au département ${dept.name}.`,
      'departments'
    );
    logAudit(
      req.user!.id,
      makeHead ? 'DEPARTMENT_HEAD_APPOINTED' : 'DEPARTMENT_MEMBER_ADDED',
      'department',
      deptId,
      `Membre #${target.id} -> département ${dept.name} (responsable=${Boolean(makeHead)})`,
      getClientIp(req)
    );

    res.json({ message: makeHead ? 'Responsable nommé avec succès.' : 'Membre affecté au département.' });
  } catch (err) {
    console.error('Add dept member error:', err);
    res.status(500).json({ error: 'Impossible d’affecter ce membre au département.' });
  }
});

router.delete('/departments/:id/members/:userId', requireRole('drh'), (req: AuthRequest, res) => {
  try {
    const deptId = Number(req.params.id);
    const userId = Number(req.params.userId);

    const dept = db.prepare('SELECT id, name FROM departments WHERE id = ?').get(deptId) as
      | { id: number; name: string }
      | undefined;
    const target = db.prepare('SELECT id, country_id, department_id, role, job_title FROM users WHERE id = ?').get(userId) as
      | { id: number; country_id: number | null; department_id: number | null; role: UserRole; job_title: string | null }
      | undefined;

    if (!dept || !target || target.department_id !== deptId) {
      res.status(404).json({ error: 'Affectation introuvable dans ce département.' });
      return;
    }

    const nextRole: UserRole = target.role === 'responsable_departement' ? 'membre' : target.role;
    db.prepare(
      "UPDATE users SET department_id = NULL, role = ?, updated_at = datetime('now') WHERE id = ?"
    ).run(nextRole, userId);

    recordAssignment(
      userId,
      target.country_id,
      null,
      nextRole,
      target.job_title,
      req.user!.id,
      `Retiré du département ${dept.name}`
    );

    createNotification(
      userId,
      `Retrait du département ${dept.name}`,
      `Votre affectation au département ${dept.name} a été clôturée par la DRH.`,
      'departments'
    );
    logAudit(
      req.user!.id,
      'DEPARTMENT_MEMBER_REMOVED',
      'department',
      deptId,
      `Membre #${userId} retiré du département ${dept.name}`,
      getClientIp(req)
    );

    res.json({ message: 'Membre retiré du département.' });
  } catch (err) {
    console.error('Remove dept member error:', err);
    res.status(500).json({ error: 'Impossible de retirer ce membre du département.' });
  }
});

// --- MEMBERS (STRICT SCOPING) ---
router.get('/members', (req: AuthRequest, res) => {
  try {
    const user = req.user!;
    const { search, countryId, countryCode, departmentId, role, status, jobTitle } = req.query as Record<
      string,
      string | undefined
    >;

    const conditions: string[] = [];
    const params: (string | number)[] = [];

    // Mandatory server-side scope enforcement
    if (user.role === 'president_national') {
      conditions.push('u.country_id = ?');
      params.push(user.country_id ?? -1);
    } else if (user.role === 'responsable_departement') {
      conditions.push('u.country_id = ? AND u.department_id = ?');
      params.push(user.country_id ?? -1, user.department_id ?? -1);
    } else if (user.role === 'membre') {
      conditions.push('u.id = ?');
      params.push(user.id);
    }

    if (user.role === 'drh' && countryId) {
      conditions.push('u.country_id = ?');
      params.push(Number(countryId));
    }
    if (user.role === 'drh' && countryCode && countryCode.trim()) {
      conditions.push('UPPER(COALESCE(c.code, u.country_code)) = ?');
      params.push(countryCode.trim().toUpperCase());
    }
    if ((user.role === 'drh' || user.role === 'president_national') && departmentId) {
      conditions.push('u.department_id = ?');
      params.push(Number(departmentId));
    }
    if (role) {
      conditions.push('u.role = ?');
      params.push(role);
    }
    if (status) {
      conditions.push('u.status = ?');
      params.push(status);
    }
    if (jobTitle && jobTitle.trim()) {
      conditions.push('u.job_title LIKE ?');
      params.push(`%${jobTitle.trim()}%`);
    }
    if (search && search.trim()) {
      const q = `%${search.trim()}%`;
      conditions.push('(u.first_name LIKE ? OR u.last_name LIKE ? OR u.email LIKE ? OR u.member_code LIKE ? OR u.job_title LIKE ?)');
      params.push(q, q, q, q, q);
    }

    const whereSql = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const members = db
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
         ${whereSql}
         ORDER BY u.created_at DESC`
      )
      .all(...params);

    res.json({ members });
  } catch (err) {
    console.error('Members list error:', err);
    res.status(500).json({ error: 'Impossible de charger la liste des membres.' });
  }
});

function canAccessMemberProfile(requester: NonNullable<AuthRequest['user']>, target: { id: number; country_id: number | null; department_id: number | null }) {
  if (requester.role === 'drh') return true;
  if (requester.role === 'president_national') return target.country_id === requester.country_id;
  if (requester.role === 'responsable_departement') {
    return target.country_id === requester.country_id && target.department_id === requester.department_id;
  }
  return target.id === requester.id;
}

router.get('/members/:id/profile', (req: AuthRequest, res) => {
  try {
    const memberId = Number(req.params.id);
    const member = db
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
      .get(memberId) as
      | { id: number; country_id: number | null; department_id: number | null }
      | undefined;

    if (!member) {
      res.status(404).json({ error: 'Membre introuvable.' });
      return;
    }

    if (!canAccessMemberProfile(req.user!, member)) {
      res.status(403).json({ error: 'Accès interdit au profil de ce membre.' });
      return;
    }

    const assignments = db
      .prepare(
        `SELECT ma.*,
                COALESCE(c.code, wc.code, ma.country_code) AS country_code,
                COALESCE(c.name, wc.name) AS country_name,
                d.name AS department_name,
                ab.first_name || ' ' || ab.last_name AS assigned_by_name
         FROM member_assignments ma
         LEFT JOIN countries c ON ma.country_id = c.id
         LEFT JOIN world_countries wc ON UPPER(wc.code) = UPPER(COALESCE(c.code, ma.country_code))
         LEFT JOIN departments d ON ma.department_id = d.id
         LEFT JOIN users ab ON ma.assigned_by_user_id = ab.id
         WHERE ma.user_id = ?
         ORDER BY ma.effective_date DESC, ma.id DESC`
      )
      .all(memberId);

    res.json({ member, assignments });
  } catch (err) {
    console.error('Member profile error:', err);
    res.status(500).json({ error: 'Erreur lors du chargement du profil membre.' });
  }
});

router.get('/members/:id/photo', (req: AuthRequest, res) => {
  try {
    const memberId = Number(req.params.id);
    const target = db
      .prepare('SELECT id, country_id, department_id, photo_filename FROM users WHERE id = ?')
      .get(memberId) as
      | { id: number; country_id: number | null; department_id: number | null; photo_filename: string | null }
      | undefined;

    if (!target || !target.photo_filename) {
      res.status(404).json({ error: 'Photo introuvable.' });
      return;
    }

    if (!canAccessMemberProfile(req.user!, target)) {
      res.status(403).json({ error: 'Accès refusé.' });
      return;
    }

    const safePath = resolveSafeUploadPath(target.photo_filename);
    if (!safePath) {
      res.status(404).json({ error: 'Fichier photo introuvable.' });
      return;
    }

    fs.createReadStream(safePath).pipe(res);
  } catch (err) {
    console.error('Member photo error:', err);
    res.status(500).json({ error: 'Erreur de chargement photo.' });
  }
});

router.post('/members', requireRole('drh'), (req: AuthRequest, res) => {
  try {
    const {
      firstName,
      lastName,
      email,
      phone,
      countryId,
      countryCode,
      departmentId,
      role,
      jobTitle,
      password,
      joinedAt,
      photo,
    } = req.body as {
      firstName: string;
      lastName: string;
      email: string;
      phone: string;
      countryId?: number | null;
      countryCode?: string | null;
      departmentId: number | null;
      role: UserRole;
      jobTitle?: string;
      password: string;
      joinedAt?: string;
      photo?: UploadedFilePayload | null;
    };

    if (!firstName?.trim() || !lastName?.trim() || !email?.trim() || !phone?.trim() || !password || password.length < 8) {
      res.status(400).json({ error: 'Champs obligatoires manquants ou mot de passe trop court (8 car. min).' });
      return;
    }

    const emailNorm = email.trim().toLowerCase();
    if (db.prepare('SELECT id FROM users WHERE email = ?').get(emailNorm)) {
      res.status(409).json({ error: 'Un membre existe déjà avec cet e-mail.' });
      return;
    }

    let resolvedCountryId: number | null = null;
    let resolvedCountryCode: string | null = null;
    if (countryId || countryCode?.trim()) {
      const resolvedCountry = resolveActiveRepresentation({ countryCode, countryId });
      if (!resolvedCountry) {
        res.status(400).json({
          error: 'Veuillez sélectionner une représentation nationale iDEVENIR active.',
        });
        return;
      }
      resolvedCountryId = resolvedCountry.countryId;
      resolvedCountryCode = resolvedCountry.countryCode;
    }

    const validRole: UserRole = ['drh', 'president_national', 'responsable_departement', 'membre'].includes(role)
      ? role
      : 'membre';

    if (validRole === 'president_national' && !resolvedCountryId) {
      res.status(400).json({
        error: 'Veuillez sélectionner une représentation iDEVENIR active avant de nommer un Président national.',
      });
      return;
    }

    let photoFilename: string | null = null;
    if (photo && photo.base64Data) {
      photoFilename = saveProfilePhoto(photo).storedName;
    }

    const { hash, salt } = hashPassword(password);
    const memberCode = generateMemberCode();
    const effectiveJoinDate = joinedAt?.trim() || new Date().toISOString().slice(0, 10);

    const insert = db
      .prepare(
        `INSERT INTO users (member_code, first_name, last_name, email, phone, country_id, country_code, department_id, role, job_title, status, photo_filename, joined_at, password_hash, password_salt, email_verified)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'active', ?, ?, ?, ?, 1)`
      )
      .run(
        memberCode,
        firstName.trim(),
        lastName.trim(),
        emailNorm,
        phone.trim(),
        resolvedCountryId,
        resolvedCountryCode,
        departmentId ?? null,
        validRole,
        jobTitle?.trim() || null,
        photoFilename,
        effectiveJoinDate,
        hash,
        salt
      );

    const newId = Number(insert.lastInsertRowid);
    if (validRole === 'president_national' && resolvedCountryId) {
      db.prepare('UPDATE countries SET president_user_id = ? WHERE id = ?').run(newId, resolvedCountryId);
    }

    recordAssignment(
      newId,
      resolvedCountryId,
      departmentId ?? null,
      validRole,
      jobTitle?.trim() || null,
      req.user!.id,
      'Affectation initiale lors de la création du membre',
      resolvedCountryCode
    );

    createNotification(
      newId,
      'Compte membre créé par la DRH',
      `Votre identifiant iDEVENIR est ${memberCode}. Bienvenue dans MY GESTION.`,
      'dashboard'
    );

    logAudit(
      req.user!.id,
      'MEMBER_CREATED',
      'user',
      newId,
      `Création directe de ${firstName.trim()} ${lastName.trim()} (${validRole})`,
      getClientIp(req)
    );

    res.status(201).json({ id: newId, memberCode });
  } catch (err) {
    console.error('Create member error:', err);
    res.status(500).json({ error: err instanceof Error ? err.message : 'Erreur lors de la création du membre.' });
  }
});

router.patch('/members/:id', requireRole('drh'), (req: AuthRequest, res) => {
  try {
    const memberId = Number(req.params.id);
    const target = db.prepare('SELECT * FROM users WHERE id = ?').get(memberId) as
      | {
          first_name: string;
          last_name: string;
          phone: string;
          country_id: number | null;
          country_code: string | null;
          department_id: number | null;
          role: string;
          job_title: string | null;
          status: string;
          photo_filename: string | null;
          joined_at: string | null;
          reset_code_hash: string | null;
          reset_expires_at: string | null;
        }
      | undefined;
    if (!target) {
      res.status(404).json({ error: 'Membre introuvable.' });
      return;
    }

    const {
      firstName,
      lastName,
      phone,
      countryId,
      countryCode,
      departmentId,
      role,
      jobTitle,
      status,
      joinedAt,
      photo,
      assignmentNote,
      issueResetCode,
    } = req.body as {
      firstName?: string;
      lastName?: string;
      phone?: string;
      countryId?: number | null;
      countryCode?: string | null;
      departmentId?: number | null;
      role?: UserRole;
      jobTitle?: string | null;
      status?: UserStatus;
      joinedAt?: string | null;
      photo?: UploadedFilePayload | null;
      assignmentNote?: string;
      issueResetCode?: boolean;
    };

    if (memberId === req.user!.id && status && status !== 'active') {
      res.status(400).json({ error: 'Vous ne pouvez pas suspendre ou archiver votre propre compte DRH.' });
      return;
    }

    const nextRole = role ?? (target.role as UserRole);
    let nextCountry = target.country_id as number | null;
    let nextCountryCode = target.country_code as string | null;
    if (countryCode !== undefined || countryId !== undefined) {
      if (!countryId && (!countryCode || !countryCode.trim())) {
        nextCountry = null;
        nextCountryCode = null;
      } else {
        const activeRep = resolveActiveRepresentation({ countryCode, countryId });
        if (activeRep) {
          nextCountry = activeRep.countryId;
          nextCountryCode = activeRep.countryCode;
        } else {
          // Preserve existing representation assignment when editing other fields of a member in a deactivated country
          const anyRep = resolveAnyRepresentation({ countryCode, countryId });
          if (anyRep && anyRep.countryId === target.country_id) {
            nextCountry = anyRep.countryId;
            nextCountryCode = anyRep.countryCode;
          } else {
            res.status(400).json({ error: 'Veuillez sélectionner une représentation nationale iDEVENIR active.' });
            return;
          }
        }
      }
    }

    if (nextRole === 'president_national' && !nextCountry) {
      res.status(400).json({
        error: 'Veuillez sélectionner une représentation iDEVENIR active avant de nommer un Président national.',
      });
      return;
    }

    const nextDept = departmentId !== undefined ? departmentId : (target.department_id as number | null);
    const nextStatus = status ?? (target.status as UserStatus);
    const nextJobTitle = jobTitle !== undefined ? jobTitle : target.job_title;
    const nextJoinedAt = joinedAt !== undefined ? joinedAt : target.joined_at;

    let nextPhotoFilename = target.photo_filename;
    if (photo && photo.base64Data) {
      nextPhotoFilename = saveProfilePhoto(photo).storedName;
    }

    let resetCodePlain: string | null = null;
    let resetCodeHash = target.reset_code_hash as string | null;
    let resetExpires = target.reset_expires_at as string | null;

    if (issueResetCode) {
      resetCodePlain = generateSixDigitCode();
      resetCodeHash = hashToken(resetCodePlain);
      resetExpires = new Date(Date.now() + 60 * 60 * 1000).toISOString();
    }

    db.prepare(
      `UPDATE users
       SET first_name = ?, last_name = ?, phone = ?, country_id = ?, country_code = ?, department_id = ?, role = ?, job_title = ?, status = ?,
           photo_filename = ?, joined_at = ?,
           email_verified = CASE WHEN ? = 'active' THEN 1 ELSE email_verified END,
           reset_code_hash = ?, reset_expires_at = ?, updated_at = datetime('now')
       WHERE id = ?`
    ).run(
      firstName?.trim() || target.first_name,
      lastName?.trim() || target.last_name,
      phone?.trim() || target.phone,
      nextCountry,
      nextCountryCode,
      nextDept,
      nextRole,
      nextJobTitle,
      nextStatus,
      nextPhotoFilename,
      nextJoinedAt,
      nextStatus,
      resetCodeHash,
      resetExpires,
      memberId
    );

    if (nextStatus === 'suspended' || nextStatus === 'archived') {
      db.prepare('DELETE FROM sessions WHERE user_id = ?').run(memberId);
    }

    if (nextRole === 'president_national' && nextCountry) {
      db.prepare('UPDATE countries SET president_user_id = ? WHERE id = ?').run(memberId, nextCountry);
    }

    const assignmentChanged =
      nextCountry !== target.country_id ||
      nextCountryCode !== target.country_code ||
      nextDept !== target.department_id ||
      nextRole !== target.role ||
      nextJobTitle !== target.job_title ||
      nextStatus !== target.status;

    if (assignmentChanged && !issueResetCode) {
      recordAssignment(
        memberId,
        nextCountry,
        nextDept,
        nextRole,
        nextJobTitle,
        req.user!.id,
        assignmentNote?.trim() || `Mise à jour administrative (statut : ${nextStatus})`,
        nextCountryCode
      );
    }

    createNotification(
      memberId,
      'Mise à jour administrative de votre profil',
      `Votre affectation ou statut a été mis à jour par la DRH (Rôle : ${nextRole}, Statut : ${nextStatus}).`,
      'settings'
    );

    logAudit(
      req.user!.id,
      'MEMBER_UPDATED',
      'user',
      memberId,
      `Modification profil/affectation #${memberId} -> rôle=${nextRole}, statut=${nextStatus}`,
      getClientIp(req)
    );

    res.json({
      message: 'Profil membre mis à jour.',
      resetCode: resetCodePlain,
    });
  } catch (err) {
    console.error('Update member error:', err);
    res.status(500).json({ error: err instanceof Error ? err.message : 'Erreur lors de la mise à jour du membre.' });
  }
});

// --- MEMBER INTEGRATION REQUESTS (WORKFLOW PRÉSIDENT/RESPONSABLE -> DRH) ---
router.get('/member-requests', (req: AuthRequest, res) => {
  try {
    const user = req.user!;
    let whereSql = '';
    const params: (string | number)[] = [];

    if (user.role === 'president_national') {
      whereSql = 'WHERE mr.country_id = ?';
      params.push(user.country_id ?? -1);
    } else if (user.role === 'responsable_departement') {
      whereSql = 'WHERE mr.requested_by_user_id = ?';
      params.push(user.id);
    } else if (user.role === 'membre') {
      res.status(403).json({ error: 'Accès non autorisé.' });
      return;
    }

    const requests = db
      .prepare(
        `SELECT mr.*,
                COALESCE(c.code, wc.code, mr.country_code) AS country_code,
                COALESCE(c.name, wc.name) AS country_name,
                COALESCE(c.flag_emoji, wc.flag_emoji) AS country_flag,
                d.name AS department_name,
                u.first_name || ' ' || u.last_name AS requested_by_name
         FROM member_requests mr
         LEFT JOIN countries c ON mr.country_id = c.id
         LEFT JOIN world_countries wc ON UPPER(wc.code) = UPPER(COALESCE(c.code, mr.country_code))
         LEFT JOIN departments d ON mr.department_id = d.id
         JOIN users u ON mr.requested_by_user_id = u.id
         ${whereSql}
         ORDER BY mr.created_at DESC`
      )
      .all(...params);

    res.json({ requests });
  } catch (err) {
    console.error('Member requests error:', err);
    res.status(500).json({ error: 'Erreur lors du chargement des demandes d’intégration.' });
  }
});

router.post(
  '/member-requests',
  requireRole('drh', 'president_national', 'responsable_departement'),
  (req: AuthRequest, res) => {
    try {
      const user = req.user!;
      const {
        firstName,
        lastName,
        email,
        phone,
        countryId,
        countryCode,
        departmentId,
        proposedRole,
        jobTitle,
        motivation,
      } = req.body as {
        firstName: string;
        lastName: string;
        email: string;
        phone: string;
        countryId?: number | null;
        countryCode?: string | null;
        departmentId?: number | null;
        proposedRole?: UserRole;
        jobTitle?: string;
        motivation?: string;
      };

      if (!firstName?.trim() || !lastName?.trim() || !email?.trim() || !phone?.trim()) {
        res.status(400).json({ error: 'Nom, prénom, e-mail et téléphone sont obligatoires.' });
        return;
      }

      const resolvedCountry =
        user.role === 'drh'
          ? resolveActiveRepresentation({ countryCode, countryId })
          : resolveActiveRepresentation({ countryId: user.country_id, countryCode: user.country_code });

      const effectiveDeptId =
        user.role === 'responsable_departement' ? user.department_id : departmentId ?? null;

      if (!resolvedCountry) {
        res.status(400).json({
          error: 'Veuillez sélectionner une représentation nationale iDEVENIR active pour soumettre une demande.',
        });
        return;
      }

      // Presidents cannot propose DRH role; Responsables can only propose membre
      let safeRole: 'president_national' | 'responsable_departement' | 'membre' = 'membre';
      if (user.role === 'drh' && (proposedRole === 'president_national' || proposedRole === 'responsable_departement')) {
        safeRole = proposedRole;
      } else if (user.role === 'president_national' && proposedRole === 'responsable_departement') {
        safeRole = 'responsable_departement';
      }

      const result = db
        .prepare(
          `INSERT INTO member_requests (first_name, last_name, email, phone, country_id, country_code, department_id, proposed_role, job_title, motivation, requested_by_user_id)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          firstName.trim(),
          lastName.trim(),
          email.trim().toLowerCase(),
          phone.trim(),
          resolvedCountry.countryId,
          resolvedCountry.countryCode,
          effectiveDeptId,
          safeRole,
          jobTitle?.trim() || null,
          motivation?.trim() || null,
          user.id
        );

      const reqId = Number(result.lastInsertRowid);
      notifyAllDrh(
        'Demande d’intégration de membre',
        `${user.first_name} ${user.last_name} propose l’intégration de ${firstName.trim()} ${lastName.trim()}.`,
        'members'
      );

      logAudit(
        user.id,
        'MEMBER_REQUEST_SUBMITTED',
        'member_request',
        reqId,
        `Demande d’intégration soumise pour ${firstName.trim()} ${lastName.trim()}`,
        getClientIp(req)
      );

      res.status(201).json({ id: reqId });
    } catch (err) {
      console.error('Create member request error:', err);
      res.status(500).json({ error: 'Erreur lors de la soumission de la demande.' });
    }
  }
);

router.patch(
  '/member-requests/:id',
  requireRole('drh', 'president_national', 'responsable_departement'),
  (req: AuthRequest, res) => {
    try {
      const reqId = Number(req.params.id);
      const user = req.user!;
      const existing = db.prepare('SELECT * FROM member_requests WHERE id = ?').get(reqId) as
        | {
            id: number;
            first_name: string;
            last_name: string;
            email: string;
            phone: string;
            country_id: number;
            department_id: number | null;
            proposed_role: UserRole;
            job_title: string | null;
            motivation: string | null;
            requested_by_user_id: number;
            status: string;
          }
        | undefined;

      if (!existing) {
        res.status(404).json({ error: 'Demande introuvable.' });
        return;
      }

      if (user.role !== 'drh' && existing.requested_by_user_id !== user.id) {
        res.status(403).json({ error: 'Vous ne pouvez modifier que vos propres demandes.' });
        return;
      }

      if (existing.status !== 'correction_requested' && user.role !== 'drh') {
        res.status(400).json({ error: 'Seules les demandes en attente de correction peuvent être modifiées.' });
        return;
      }

      const { firstName, lastName, email, phone, departmentId, proposedRole, jobTitle, motivation } = req.body as {
        firstName?: string;
        lastName?: string;
        email?: string;
        phone?: string;
        departmentId?: number | null;
        proposedRole?: UserRole;
        jobTitle?: string;
        motivation?: string;
      };

      const safeRole: 'president_national' | 'responsable_departement' | 'membre' =
        user.role === 'drh' && (proposedRole === 'president_national' || proposedRole === 'responsable_departement')
          ? proposedRole
          : user.role === 'president_national' && proposedRole === 'responsable_departement'
            ? 'responsable_departement'
            : 'membre';

      db.prepare(
        `UPDATE member_requests
         SET first_name = ?, last_name = ?, email = ?, phone = ?, department_id = ?, proposed_role = ?, job_title = ?, motivation = ?, status = 'pending', updated_at = datetime('now')
         WHERE id = ?`
      ).run(
        firstName?.trim() || existing.first_name,
        lastName?.trim() || existing.last_name,
        email?.trim().toLowerCase() || existing.email,
        phone?.trim() || existing.phone,
        departmentId !== undefined ? departmentId : existing.department_id,
        proposedRole ? safeRole : existing.proposed_role,
        jobTitle !== undefined ? jobTitle.trim() : existing.job_title,
        motivation !== undefined ? motivation.trim() : existing.motivation,
        reqId
      );

      notifyAllDrh(
        'Demande d’intégration corrigée',
        `${user.first_name} ${user.last_name} a mis à jour et resoumis la demande pour ${firstName?.trim() || existing.first_name} ${lastName?.trim() || existing.last_name}.`,
        'members'
      );

      logAudit(user.id, 'MEMBER_REQUEST_RESUBMITTED', 'member_request', reqId, `Demande #${reqId} corrigée et resoumise`, getClientIp(req));
      res.json({ message: 'Demande corrigée et resoumise à la DRH.' });
    } catch (err) {
      console.error('Resubmit member request error:', err);
      res.status(500).json({ error: 'Erreur lors de la mise à jour de la demande.' });
    }
  }
);

router.patch('/member-requests/:id/review', requireRole('drh'), (req: AuthRequest, res) => {
  try {
    const reqId = Number(req.params.id);
    const { decision, comment, initialPassword } = req.body as {
      decision: 'approved' | 'rejected' | 'correction_requested';
      comment?: string;
      initialPassword?: string;
    };

    const requestRow = db.prepare('SELECT * FROM member_requests WHERE id = ?').get(reqId) as
      | {
          id: number;
          first_name: string;
          last_name: string;
          email: string;
          phone: string;
          country_id: number | null;
          country_code: string | null;
          department_id: number | null;
          proposed_role: UserRole;
          job_title: string | null;
          requested_by_user_id: number;
          status: string;
        }
      | undefined;

    if (!requestRow) {
      res.status(404).json({ error: 'Demande introuvable.' });
      return;
    }

    if (decision === 'approved') {
      const existingUser = db.prepare('SELECT id FROM users WHERE email = ?').get(requestRow.email);
      if (existingUser) {
        res.status(409).json({ error: 'Un compte existe déjà avec cette adresse e-mail.' });
        return;
      }

      const resolvedCountry = resolveActiveRepresentation({
        countryCode: requestRow.country_code,
        countryId: requestRow.country_id,
      });
      if (!resolvedCountry) {
        res.status(400).json({
          error: 'La représentation nationale de cette demande est inactive. Veuillez la réactiver avant approbation.',
        });
        return;
      }

      const memberCode = generateMemberCode();
      const invitationCode = `INV-${generateSixDigitCode()}`;
      const invitationToken = crypto.randomBytes(32).toString('hex');
      const invitationTokenHash = hashToken(invitationToken);
      const joinDate = new Date().toISOString().slice(0, 10);

      const insertUser = db
        .prepare(
          `INSERT INTO users (member_code, first_name, last_name, email, phone, country_id, country_code, department_id, role, job_title, status, joined_at, password_hash, password_salt, email_verified)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending_activation', ?, '', '', 0)`
        )
        .run(
          memberCode,
          requestRow.first_name,
          requestRow.last_name,
          requestRow.email,
          requestRow.phone,
          resolvedCountry.countryId,
          resolvedCountry.countryCode,
          requestRow.department_id,
          requestRow.proposed_role,
          requestRow.job_title,
          joinDate
        );

      const newMemberId = Number(insertUser.lastInsertRowid);
      recordAssignment(
        newMemberId,
        resolvedCountry.countryId,
        requestRow.department_id,
        requestRow.proposed_role,
        requestRow.job_title,
        req.user!.id,
        `Intégration officielle approuvée par la DRH (Invitation ${invitationCode})`,
        resolvedCountry.countryCode
      );

      db.prepare(
        `UPDATE member_requests SET status = 'approved', drh_comment = ?, invitation_code = ?, invitation_token_hash = ?, invitation_status = 'prepared', reviewed_by_user_id = ?, updated_at = datetime('now') WHERE id = ?`
      ).run(comment?.trim() || 'Approuvée par la DRH', invitationCode, invitationTokenHash, req.user!.id, reqId);

      createNotification(
        requestRow.requested_by_user_id,
        'Demande d’intégration approuvée',
        `${requestRow.first_name} ${requestRow.last_name} est désormais validé(e) (${memberCode}). Invitation WhatsApp prête.`,
        'members'
      );

      logAudit(
        req.user!.id,
        'MEMBER_REQUEST_APPROVED',
        'member_request',
        reqId,
        `Intégration approuvée -> Membre ${memberCode} (#${newMemberId})`,
        getClientIp(req)
      );

      const host = req.get('host') || 'localhost:3000';
      const protocol = req.protocol || 'https';
      const activationUrl = `${protocol}://${host}/?token=${invitationToken}`;
      const whatsappMsg = `Bonjour ${requestRow.first_name} ${requestRow.last_name}, votre intégration en tant que ${requestRow.job_title || requestRow.proposed_role} au sein de MY GESTION by iDEVENIR (${resolvedCountry.countryName}) a été approuvée par la DRH.\n\nCode d'invitation : ${invitationCode}\n\nVeuillez activer votre compte et définir votre mot de passe sécurisé en cliquant sur ce lien :\n${activationUrl}`;
      const cleanPhone = requestRow.phone.replace(/[^0-9]/g, '');
      const whatsappUrl = `https://wa.me/${cleanPhone}?text=${encodeURIComponent(whatsappMsg)}`;

      res.json({
        message: 'Demande approuvée avec succès. Invitation WhatsApp prête à l’envoi.',
        memberCode,
        invitationCode,
        activationUrl,
        whatsappUrl,
      });
      return;
    }

    db.prepare(
      `UPDATE member_requests SET status = ?, drh_comment = ?, reviewed_by_user_id = ?, updated_at = datetime('now') WHERE id = ?`
    ).run(decision, comment?.trim() || null, req.user!.id, reqId);

    createNotification(
      requestRow.requested_by_user_id,
      decision === 'rejected' ? 'Demande d’intégration refusée' : 'Correction demandée sur une intégration',
      `Concernant ${requestRow.first_name} ${requestRow.last_name} : ${comment?.trim() || decision}`,
      'members'
    );

    logAudit(
      req.user!.id,
      'MEMBER_REQUEST_REVIEWED',
      'member_request',
      reqId,
      `Décision DRH : ${decision}`,
      getClientIp(req)
    );

    res.json({ message: 'Décision enregistrée.' });
  } catch (err) {
    console.error('Review member request error:', err);
    res.status(500).json({ error: 'Erreur lors du traitement de la demande.' });
  }
});

router.post('/member-requests/:id/whatsapp-sent', requireRole('drh'), (req: AuthRequest, res) => {
  try {
    const reqId = Number(req.params.id);
    db.prepare(
      "UPDATE member_requests SET invitation_status = 'sent', invitation_sent_at = datetime('now') WHERE id = ?"
    ).run(reqId);
    res.json({ message: 'Statut de l’invitation mis à jour : Envoyée sur WhatsApp.' });
  } catch (err) {
    console.error('WhatsApp sent status update error:', err);
    res.status(500).json({ error: 'Impossible de mettre à jour le statut WhatsApp.' });
  }
});

// --- INSTITUTIONAL ORG CHART ---
router.get('/org-chart', (req: AuthRequest, res) => {
  try {
    const user = req.user!;
    const drhList =
      user.role === 'drh' || user.role === 'president_national'
        ? db
            .prepare(
              "SELECT id, member_code, first_name, last_name, job_title, email, photo_filename FROM users WHERE role = 'drh' AND status = 'active'"
            )
            .all()
        : [];

    let countryFilter = '';
    const params: (string | number)[] = [];
    if (user.role !== 'drh') {
      countryFilter = 'WHERE c.id = ?';
      params.push(user.country_id ?? -1);
    }

    const countries = db
      .prepare(`SELECT id, name, code, flag_emoji, president_user_id, status FROM countries c ${countryFilter} ORDER BY c.name ASC`)
      .all(...params) as {
      id: number;
      name: string;
      code: string;
      flag_emoji: string;
      president_user_id: number | null;
      status: string;
    }[];

    const departments = db
      .prepare("SELECT id, name, status FROM departments WHERE status = 'active' ORDER BY is_default DESC, name ASC")
      .all() as {
      id: number;
      name: string;
      status: string;
    }[];

    const tree = countries.map((c) => {
      const president = c.president_user_id
        ? db
            .prepare('SELECT id, member_code, first_name, last_name, job_title, photo_filename FROM users WHERE id = ?')
            .get(c.president_user_id)
        : null;

      const coordinators =
        user.role === 'drh' || user.role === 'president_national'
          ? db
              .prepare(
                `SELECT n.id AS nomination_id, n.nomination_category, n.job_title AS function_title, n.mandate_duration,
                        u.id, u.member_code, u.first_name, u.last_name, u.photo_filename, d.name AS department_name
                 FROM nominations n
                 JOIN users u ON n.candidate_user_id = u.id
                 LEFT JOIN departments d ON n.department_id = d.id
                 WHERE n.country_id = ? AND n.status = 'validee' AND n.nomination_category IN ('coordinateur', 'autre_responsable') AND u.status = 'active'`
              )
              .all(c.id)
          : [];

      const visibleDepts =
        user.role === 'responsable_departement' || user.role === 'membre'
          ? departments.filter((d) => d.id === user.department_id)
          : departments;

      const deptNodes = visibleDepts.map((d) => {
        const heads = db
          .prepare(
            "SELECT id, member_code, first_name, last_name, job_title, photo_filename FROM users WHERE country_id = ? AND department_id = ? AND role = 'responsable_departement' AND status = 'active'"
          )
          .all(c.id, d.id);
        const members =
          user.role === 'membre'
            ? db
                .prepare('SELECT id, member_code, first_name, last_name, job_title, photo_filename FROM users WHERE id = ?')
                .all(user.id)
            : db
                .prepare(
                  "SELECT id, member_code, first_name, last_name, job_title, photo_filename FROM users WHERE country_id = ? AND department_id = ? AND role = 'membre' AND status = 'active'"
                )
                .all(c.id, d.id);

        return { ...d, heads, members };
      });

      return { ...c, president, coordinators, departments: deptNodes };
    });

    res.json({ drhList, countries: tree });
  } catch (err) {
    console.error('Org chart error:', err);
    res.status(500).json({ error: 'Impossible de charger l’organigramme.' });
  }
});

export default router;
