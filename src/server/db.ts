import fs from 'fs';
import path from 'path';
import { DatabaseSync } from 'node:sqlite';
import { WORLD_COUNTRIES, findWorldCountryByCode } from '../shared/worldCountries.ts';

const DATA_DIR = process.env.VERCEL
  ? path.resolve('/tmp', 'data')
  : path.resolve(process.cwd(), 'data');
export const UPLOADS_DIR = process.env.VERCEL
  ? path.resolve('/tmp', 'uploads')
  : path.resolve(process.cwd(), 'uploads');

if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}
if (!fs.existsSync(UPLOADS_DIR)) {
  fs.mkdirSync(UPLOADS_DIR, { recursive: true });
}

const DB_PATH = process.env.MYGESTION_DB_PATH
  ? path.resolve(process.env.MYGESTION_DB_PATH)
  : path.join(DATA_DIR, 'mygestion.sqlite');
export const db = new DatabaseSync(DB_PATH);

db.exec('PRAGMA journal_mode = WAL;');
db.exec('PRAGMA foreign_keys = ON;');

db.exec(`
  CREATE TABLE IF NOT EXISTS world_countries (
    code TEXT PRIMARY KEY,
    iso3 TEXT NOT NULL,
    name TEXT NOT NULL,
    official_name TEXT NOT NULL,
    flag_emoji TEXT NOT NULL,
    dial_code TEXT NOT NULL DEFAULT ''
  );

  CREATE TABLE IF NOT EXISTS countries (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL UNIQUE,
    official_name TEXT,
    code TEXT NOT NULL UNIQUE,
    flag_emoji TEXT NOT NULL DEFAULT '🌍',
    dial_code TEXT,
    president_user_id INTEGER,
    status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'inactive')),
    description TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS departments (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL UNIQUE,
    slug TEXT NOT NULL UNIQUE,
    description TEXT NOT NULL,
    is_default INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    member_code TEXT NOT NULL UNIQUE,
    first_name TEXT NOT NULL,
    last_name TEXT NOT NULL,
    email TEXT NOT NULL UNIQUE,
    phone TEXT NOT NULL,
    country_id INTEGER REFERENCES countries(id) ON DELETE SET NULL,
    department_id INTEGER REFERENCES departments(id) ON DELETE SET NULL,
    role TEXT NOT NULL DEFAULT 'membre' CHECK (role IN ('drh', 'president_national', 'responsable_departement', 'membre')),
    job_title TEXT,
    status TEXT NOT NULL DEFAULT 'pending_verification' CHECK (status IN ('pending_verification', 'pending_activation', 'pending_drh_approval', 'active', 'suspended', 'archived', 'rejected')),
    supabase_user_id TEXT,
    password_hash TEXT NOT NULL,
    password_salt TEXT NOT NULL,
    email_verified INTEGER NOT NULL DEFAULT 0,
    verification_code_hash TEXT,
    verification_expires_at TEXT,
    reset_code_hash TEXT,
    reset_expires_at TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS sessions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    token_hash TEXT NOT NULL UNIQUE,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    user_agent TEXT NOT NULL DEFAULT 'Navigateur Web',
    ip_address TEXT NOT NULL DEFAULT '0.0.0.0',
    expires_at TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS member_requests (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    first_name TEXT NOT NULL,
    last_name TEXT NOT NULL,
    email TEXT NOT NULL,
    phone TEXT NOT NULL,
    country_id INTEGER NOT NULL REFERENCES countries(id) ON DELETE CASCADE,
    department_id INTEGER REFERENCES departments(id) ON DELETE SET NULL,
    proposed_role TEXT NOT NULL DEFAULT 'membre' CHECK (proposed_role IN ('president_national', 'responsable_departement', 'membre')),
    job_title TEXT,
    motivation TEXT,
    requested_by_user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected', 'correction_requested')),
    drh_comment TEXT,
    reviewed_by_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS job_offers (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    title TEXT NOT NULL,
    description TEXT NOT NULL,
    country_id INTEGER REFERENCES countries(id) ON DELETE SET NULL,
    department_id INTEGER REFERENCES departments(id) ON DELETE SET NULL,
    positions_count INTEGER NOT NULL DEFAULT 1,
    skills TEXT NOT NULL,
    contract_type TEXT NOT NULL DEFAULT 'Bénévolat / Engagement',
    status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'closed')),
    created_by_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS job_applications (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    offer_id INTEGER NOT NULL REFERENCES job_offers(id) ON DELETE CASCADE,
    first_name TEXT NOT NULL,
    last_name TEXT NOT NULL,
    email TEXT NOT NULL,
    phone TEXT NOT NULL,
    country_id INTEGER REFERENCES countries(id) ON DELETE SET NULL,
    cv_filename TEXT,
    cv_original_name TEXT,
    cover_letter TEXT,
    internal_notes TEXT,
    status TEXT NOT NULL DEFAULT 'nouvelle' CHECK (status IN ('nouvelle', 'en_examen', 'entretien', 'acceptee', 'refusee')),
    converted_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS missions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    title TEXT NOT NULL,
    description TEXT NOT NULL,
    country_id INTEGER NOT NULL REFERENCES countries(id) ON DELETE CASCADE,
    department_id INTEGER NOT NULL REFERENCES departments(id) ON DELETE CASCADE,
    manager_user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_by_user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    start_date TEXT NOT NULL,
    due_date TEXT NOT NULL,
    priority TEXT NOT NULL DEFAULT 'moyenne' CHECK (priority IN ('basse', 'moyenne', 'haute', 'critique')),
    expected_result TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'a_faire' CHECK (status IN ('a_faire', 'en_cours', 'en_attente', 'terminee', 'annulee')),
    attachment_name TEXT,
    attachment_path TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS mission_assignees (
    mission_id INTEGER NOT NULL REFERENCES missions(id) ON DELETE CASCADE,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    task_note TEXT,
    completed INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (mission_id, user_id)
  );

  CREATE TABLE IF NOT EXISTS reports (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    title TEXT NOT NULL,
    type TEXT NOT NULL CHECK (type IN ('hebdomadaire', 'mensuel', 'national', 'departemental', 'projet', 'exceptionnel')),
    author_user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    country_id INTEGER NOT NULL REFERENCES countries(id) ON DELETE CASCADE,
    department_id INTEGER REFERENCES departments(id) ON DELETE SET NULL,
    period TEXT NOT NULL,
    activities_done TEXT NOT NULL,
    results TEXT NOT NULL,
    difficulties TEXT NOT NULL DEFAULT '',
    unmet_objectives TEXT NOT NULL DEFAULT '',
    next_actions TEXT NOT NULL,
    attachment_name TEXT,
    attachment_path TEXT,
    validation_stage TEXT NOT NULL DEFAULT 'en_attente_responsable' CHECK (validation_stage IN ('brouillon', 'en_attente_responsable', 'en_attente_president', 'en_attente_drh', 'valide', 'refuse')),
    responsable_comment TEXT,
    president_comment TEXT,
    drh_comment TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS projects (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    title TEXT NOT NULL,
    description TEXT NOT NULL,
    country_id INTEGER NOT NULL REFERENCES countries(id) ON DELETE CASCADE,
    department_id INTEGER NOT NULL REFERENCES departments(id) ON DELETE CASCADE,
    lead_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
    status TEXT NOT NULL DEFAULT 'planifie' CHECK (status IN ('planifie', 'en_cours', 'termine', 'suspendu')),
    start_date TEXT NOT NULL,
    end_date TEXT NOT NULL,
    budget_note TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS trainings (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    title TEXT NOT NULL,
    description TEXT NOT NULL,
    category TEXT NOT NULL,
    instructor TEXT NOT NULL,
    country_id INTEGER REFERENCES countries(id) ON DELETE SET NULL,
    department_id INTEGER REFERENCES departments(id) ON DELETE SET NULL,
    schedule_date TEXT NOT NULL,
    format TEXT NOT NULL DEFAULT 'en_ligne' CHECK (format IN ('en_ligne', 'presentiel', 'hybride')),
    capacity INTEGER NOT NULL DEFAULT 30,
    status TEXT NOT NULL DEFAULT 'ouverte' CHECK (status IN ('planifiee', 'ouverte', 'terminee')),
    created_by_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS training_enrollments (
    training_id INTEGER NOT NULL REFERENCES trainings(id) ON DELETE CASCADE,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    enrolled_at TEXT NOT NULL DEFAULT (datetime('now')),
    completed INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (training_id, user_id)
  );

  CREATE TABLE IF NOT EXISTS partnerships (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    organization_name TEXT NOT NULL,
    sector TEXT NOT NULL,
    country_id INTEGER NOT NULL REFERENCES countries(id) ON DELETE CASCADE,
    department_id INTEGER REFERENCES departments(id) ON DELETE SET NULL,
    contact_name TEXT NOT NULL,
    contact_email TEXT NOT NULL,
    partnership_type TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'prospection' CHECK (status IN ('prospection', 'actif', 'renouvellement', 'cloture')),
    notes TEXT,
    signed_at TEXT,
    created_by_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS meetings (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    title TEXT NOT NULL,
    agenda TEXT NOT NULL,
    country_id INTEGER REFERENCES countries(id) ON DELETE SET NULL,
    department_id INTEGER REFERENCES departments(id) ON DELETE SET NULL,
    meeting_date TEXT NOT NULL,
    location_or_link TEXT NOT NULL,
    organizer_user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    minutes TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS documents (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    title TEXT NOT NULL,
    category TEXT NOT NULL,
    country_id INTEGER REFERENCES countries(id) ON DELETE SET NULL,
    department_id INTEGER REFERENCES departments(id) ON DELETE SET NULL,
    visibility TEXT NOT NULL DEFAULT 'departement' CHECK (visibility IN ('global', 'pays', 'departement', 'prive')),
    file_name TEXT NOT NULL,
    original_name TEXT NOT NULL,
    mime_type TEXT NOT NULL,
    file_size INTEGER NOT NULL,
    uploaded_by_user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS announcements (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    title TEXT NOT NULL,
    content TEXT NOT NULL,
    scope TEXT NOT NULL DEFAULT 'global' CHECK (scope IN ('global', 'pays', 'departement')),
    country_id INTEGER REFERENCES countries(id) ON DELETE SET NULL,
    department_id INTEGER REFERENCES departments(id) ON DELETE SET NULL,
    priority TEXT NOT NULL DEFAULT 'info' CHECK (priority IN ('info', 'important', 'urgent')),
    author_user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS nominations (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    candidate_user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    proposed_role TEXT NOT NULL CHECK (proposed_role IN ('president_national', 'responsable_departement', 'membre')),
    country_id INTEGER NOT NULL REFERENCES countries(id) ON DELETE CASCADE,
    department_id INTEGER REFERENCES departments(id) ON DELETE SET NULL,
    job_title TEXT NOT NULL,
    justification TEXT NOT NULL,
    mission_letter_ref TEXT,
    mission_letter_body TEXT,
    proposed_by_user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    status TEXT NOT NULL DEFAULT 'proposee' CHECK (status IN ('proposee', 'validee', 'refusee')),
    reviewed_by_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS notifications (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    message TEXT NOT NULL,
    link_module TEXT,
    is_read INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS audit_logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    actor_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
    action TEXT NOT NULL,
    target_type TEXT NOT NULL,
    target_id TEXT,
    details TEXT NOT NULL,
    ip_address TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS member_assignments (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    country_id INTEGER REFERENCES countries(id) ON DELETE SET NULL,
    department_id INTEGER REFERENCES departments(id) ON DELETE SET NULL,
    role TEXT NOT NULL,
    job_title TEXT,
    assigned_by_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
    note TEXT,
    effective_date TEXT NOT NULL DEFAULT (date('now')),
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS push_subscriptions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    fcm_token TEXT NOT NULL UNIQUE,
    device_label TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS important_countdowns (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    title TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    category TEXT NOT NULL DEFAULT 'echeance' CHECK (category IN ('assemblee', 'echeance', 'mission', 'formation', 'gouvernance', 'evenement')),
    target_at TEXT NOT NULL,
    importance TEXT NOT NULL DEFAULT 'important' CHECK (importance IN ('normal', 'important', 'critique')),
    scope TEXT NOT NULL DEFAULT 'global' CHECK (scope IN ('global', 'pays', 'departement')),
    country_id INTEGER REFERENCES countries(id) ON DELETE CASCADE,
    department_id INTEGER REFERENCES departments(id) ON DELETE SET NULL,
    link_module TEXT,
    created_by_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS invitations (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
    source_type TEXT NOT NULL CHECK (source_type IN ('nomination', 'member_request', 'recruitment', 'manual')),
    source_id INTEGER,
    invitation_code TEXT NOT NULL UNIQUE,
    token_hash TEXT UNIQUE,
    first_name TEXT NOT NULL,
    last_name TEXT NOT NULL,
    email TEXT NOT NULL,
    phone TEXT NOT NULL,
    role TEXT NOT NULL CHECK (role IN ('president_national', 'responsable_departement', 'membre')),
    job_title TEXT,
    country_id INTEGER REFERENCES countries(id) ON DELETE SET NULL,
    country_code TEXT,
    department_id INTEGER REFERENCES departments(id) ON DELETE SET NULL,
    status TEXT NOT NULL DEFAULT 'prepared' CHECK (status IN ('prepared', 'sent', 'accepted_pending_drh', 'confirmed', 'rejected', 'activated', 'expired', 'revoked')),
    expires_at TEXT NOT NULL,
    sent_at TEXT,
    accepted_at TEXT,
    reviewed_at TEXT,
    reviewed_by_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
    rejection_reason TEXT,
    candidate_note TEXT,
    document_filename TEXT,
    document_original_name TEXT,
    document_mime_type TEXT,
    supabase_synced INTEGER NOT NULL DEFAULT 0,
    activated_at TEXT,
    created_by_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS community_messages (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    country_id INTEGER NOT NULL REFERENCES countries(id) ON DELETE CASCADE,
    sender_user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    message_type TEXT NOT NULL DEFAULT 'message' CHECK (message_type IN ('message', 'announcement')),
    content TEXT NOT NULL,
    supabase_synced INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE INDEX IF NOT EXISTS idx_community_messages_country_created
    ON community_messages (country_id, created_at DESC, id DESC);

  CREATE TABLE IF NOT EXISTS community_reads (
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    country_id INTEGER NOT NULL REFERENCES countries(id) ON DELETE CASCADE,
    last_read_at TEXT NOT NULL DEFAULT (datetime('now')),
    PRIMARY KEY (user_id, country_id)
  );
`);

function getExistingColumns(tableName: string): Set<string> {
  const cols = db.prepare(`PRAGMA table_info(${tableName})`).all() as { name: string }[];
  return new Set(cols.map((c) => c.name));
}

function applyV2Migrations() {
  // 1. Inspect users columns & CHECK constraint for pending_activation
  const userTableMeta = db
    .prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'users'")
    .get() as { sql: string } | undefined;

  if (userTableMeta && !userTableMeta.sql.includes("'pending_activation'")) {
    const existingCols = Array.from(getExistingColumns('users'));
    const hasCountryCode = existingCols.includes('country_code');
    const hasPhoto = existingCols.includes('photo_filename');
    const hasJoinedAt = existingCols.includes('joined_at');

    db.exec('PRAGMA foreign_keys = OFF;');
    db.exec(`
      BEGIN TRANSACTION;
      CREATE TABLE users_v3 (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        member_code TEXT NOT NULL UNIQUE,
        first_name TEXT NOT NULL,
        last_name TEXT NOT NULL,
        email TEXT NOT NULL UNIQUE,
        phone TEXT NOT NULL,
        country_id INTEGER REFERENCES countries(id) ON DELETE SET NULL,
        country_code TEXT,
        department_id INTEGER REFERENCES departments(id) ON DELETE SET NULL,
        role TEXT NOT NULL DEFAULT 'membre' CHECK (role IN ('drh', 'president_national', 'responsable_departement', 'membre')),
        job_title TEXT,
        status TEXT NOT NULL DEFAULT 'pending_verification' CHECK (status IN ('pending_verification', 'pending_activation', 'active', 'suspended', 'archived')),
        photo_filename TEXT,
        joined_at TEXT,
        password_hash TEXT NOT NULL,
        password_salt TEXT NOT NULL,
        email_verified INTEGER NOT NULL DEFAULT 0,
        verification_code_hash TEXT,
        verification_expires_at TEXT,
        reset_code_hash TEXT,
        reset_expires_at TEXT,
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        updated_at TEXT NOT NULL DEFAULT (datetime('now'))
      );
      INSERT INTO users_v3 (
        id, member_code, first_name, last_name, email, phone, country_id, country_code, department_id,
        role, job_title, status, photo_filename, joined_at, password_hash, password_salt, email_verified,
        verification_code_hash, verification_expires_at, reset_code_hash, reset_expires_at, created_at, updated_at
      )
      SELECT
        id, member_code, first_name, last_name, email, phone, country_id,
        ${hasCountryCode ? 'country_code' : 'NULL'},
        department_id, role, job_title, status,
        ${hasPhoto ? 'photo_filename' : 'NULL'},
        ${hasJoinedAt ? 'joined_at' : 'substr(created_at, 1, 10)'},
        password_hash, password_salt, email_verified,
        verification_code_hash, verification_expires_at, reset_code_hash, reset_expires_at, created_at, updated_at
      FROM users;
      DROP TABLE users;
      ALTER TABLE users_v3 RENAME TO users;
      COMMIT;
    `);
    db.exec('PRAGMA foreign_keys = ON;');
  }

  const userCols = getExistingColumns('users');
  if (!userCols.has('photo_filename')) {
    db.exec('ALTER TABLE users ADD COLUMN photo_filename TEXT;');
  }
  if (!userCols.has('joined_at')) {
    db.exec('ALTER TABLE users ADD COLUMN joined_at TEXT;');
    db.exec("UPDATE users SET joined_at = substr(created_at, 1, 10) WHERE joined_at IS NULL;");
  }
  if (!userCols.has('supabase_user_id')) {
    db.exec('ALTER TABLE users ADD COLUMN supabase_user_id TEXT;');
  }

  // 1b. Non-destructive V4 migration for users: support pending_drh_approval & rejected
  const userTableMetaV4 = db
    .prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'users'")
    .get() as { sql: string } | undefined;

  if (userTableMetaV4 && !userTableMetaV4.sql.includes("'pending_drh_approval'")) {
    const existingCols = getExistingColumns('users');
    const hasCountryCode = existingCols.has('country_code');
    const hasPhoto = existingCols.has('photo_filename');
    const hasJoinedAt = existingCols.has('joined_at');
    const hasSupUid = existingCols.has('supabase_user_id');

    db.exec('PRAGMA foreign_keys = OFF;');
    db.exec(`
      BEGIN TRANSACTION;
      CREATE TABLE users_v4 (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        member_code TEXT NOT NULL UNIQUE,
        first_name TEXT NOT NULL,
        last_name TEXT NOT NULL,
        email TEXT NOT NULL UNIQUE,
        phone TEXT NOT NULL,
        country_id INTEGER REFERENCES countries(id) ON DELETE SET NULL,
        country_code TEXT,
        department_id INTEGER REFERENCES departments(id) ON DELETE SET NULL,
        role TEXT NOT NULL DEFAULT 'membre' CHECK (role IN ('drh', 'president_national', 'responsable_departement', 'membre')),
        job_title TEXT,
        status TEXT NOT NULL DEFAULT 'pending_verification' CHECK (status IN ('pending_verification', 'pending_activation', 'pending_drh_approval', 'active', 'suspended', 'archived', 'rejected')),
        supabase_user_id TEXT,
        photo_filename TEXT,
        joined_at TEXT,
        password_hash TEXT NOT NULL,
        password_salt TEXT NOT NULL,
        email_verified INTEGER NOT NULL DEFAULT 0,
        verification_code_hash TEXT,
        verification_expires_at TEXT,
        reset_code_hash TEXT,
        reset_expires_at TEXT,
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        updated_at TEXT NOT NULL DEFAULT (datetime('now'))
      );
      INSERT INTO users_v4 (
        id, member_code, first_name, last_name, email, phone, country_id, country_code, department_id,
        role, job_title, status, supabase_user_id, photo_filename, joined_at, password_hash, password_salt, email_verified,
        verification_code_hash, verification_expires_at, reset_code_hash, reset_expires_at, created_at, updated_at
      )
      SELECT
        id, member_code, first_name, last_name, email, phone, country_id,
        ${hasCountryCode ? 'country_code' : 'NULL'},
        department_id, role, job_title, status,
        ${hasSupUid ? 'supabase_user_id' : 'NULL'},
        ${hasPhoto ? 'photo_filename' : 'NULL'},
        ${hasJoinedAt ? 'joined_at' : 'substr(created_at, 1, 10)'},
        password_hash, password_salt, email_verified,
        verification_code_hash, verification_expires_at, reset_code_hash, reset_expires_at, created_at, updated_at
      FROM users;
      DROP TABLE users;
      ALTER TABLE users_v4 RENAME TO users;
      COMMIT;
    `);
    db.exec('PRAGMA foreign_keys = ON;');
  }

  // 1c. Non-destructive V2 migration for invitations: accepted_pending_drh, confirmed, rejected & candidate dossier fields
  const invTableMeta = db
    .prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'invitations'")
    .get() as { sql: string } | undefined;

  if (invTableMeta && !invTableMeta.sql.includes("'accepted_pending_drh'")) {
    const invCols = getExistingColumns('invitations');
    db.exec('PRAGMA foreign_keys = OFF;');
    db.exec(`
      BEGIN TRANSACTION;
      CREATE TABLE invitations_v2 (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
        source_type TEXT NOT NULL CHECK (source_type IN ('nomination', 'member_request', 'recruitment', 'manual')),
        source_id INTEGER,
        invitation_code TEXT NOT NULL UNIQUE,
        token_hash TEXT UNIQUE,
        first_name TEXT NOT NULL,
        last_name TEXT NOT NULL,
        email TEXT NOT NULL,
        phone TEXT NOT NULL,
        role TEXT NOT NULL CHECK (role IN ('president_national', 'responsable_departement', 'membre')),
        job_title TEXT,
        country_id INTEGER REFERENCES countries(id) ON DELETE SET NULL,
        country_code TEXT,
        department_id INTEGER REFERENCES departments(id) ON DELETE SET NULL,
        status TEXT NOT NULL DEFAULT 'prepared' CHECK (status IN ('prepared', 'sent', 'accepted_pending_drh', 'confirmed', 'rejected', 'activated', 'expired', 'revoked')),
        expires_at TEXT NOT NULL,
        sent_at TEXT,
        accepted_at TEXT,
        reviewed_at TEXT,
        reviewed_by_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
        rejection_reason TEXT,
        candidate_note TEXT,
        document_filename TEXT,
        document_original_name TEXT,
        document_mime_type TEXT,
        supabase_synced INTEGER NOT NULL DEFAULT 0,
        activated_at TEXT,
        created_by_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        updated_at TEXT NOT NULL DEFAULT (datetime('now'))
      );
      INSERT INTO invitations_v2 (
        id, user_id, source_type, source_id, invitation_code, token_hash,
        first_name, last_name, email, phone, role, job_title,
        country_id, country_code, department_id, status, expires_at,
        sent_at, accepted_at, reviewed_at, reviewed_by_user_id, rejection_reason,
        candidate_note, document_filename, document_original_name, document_mime_type, supabase_synced,
        activated_at, created_by_user_id, created_at, updated_at
      )
      SELECT
        id, user_id, source_type, source_id, invitation_code, token_hash,
        first_name, last_name, email, phone, role, job_title,
        country_id, country_code, department_id, status, expires_at,
        sent_at,
        ${invCols.has('accepted_at') ? 'accepted_at' : 'NULL'},
        ${invCols.has('reviewed_at') ? 'reviewed_at' : 'NULL'},
        ${invCols.has('reviewed_by_user_id') ? 'reviewed_by_user_id' : 'NULL'},
        ${invCols.has('rejection_reason') ? 'rejection_reason' : 'NULL'},
        ${invCols.has('candidate_note') ? 'candidate_note' : 'NULL'},
        ${invCols.has('document_filename') ? 'document_filename' : 'NULL'},
        ${invCols.has('document_original_name') ? 'document_original_name' : 'NULL'},
        ${invCols.has('document_mime_type') ? 'document_mime_type' : 'NULL'},
        ${invCols.has('supabase_synced') ? 'supabase_synced' : '0'},
        activated_at, created_by_user_id, created_at, updated_at
      FROM invitations;
      DROP TABLE invitations;
      ALTER TABLE invitations_v2 RENAME TO invitations;
      COMMIT;
    `);
    db.exec('PRAGMA foreign_keys = ON;');
  }

  // 2. Inspect departments columns
  const deptCols = getExistingColumns('departments');
  if (!deptCols.has('status')) {
    db.exec("ALTER TABLE departments ADD COLUMN status TEXT NOT NULL DEFAULT 'active';");
  }
  if (!deptCols.has('country_id')) {
    db.exec('ALTER TABLE departments ADD COLUMN country_id INTEGER REFERENCES countries(id) ON DELETE SET NULL;');
  }

  // 3. Inspect member_requests columns
  const mrCols = getExistingColumns('member_requests');
  if (!mrCols.has('invitation_code')) {
    db.exec('ALTER TABLE member_requests ADD COLUMN invitation_code TEXT;');
  }
  if (!mrCols.has('invitation_status')) {
    db.exec("ALTER TABLE member_requests ADD COLUMN invitation_status TEXT NOT NULL DEFAULT 'prepared' CHECK (invitation_status IN ('prepared', 'sent', 'activated'));");
  }
  if (!mrCols.has('invitation_token_hash')) {
    db.exec('ALTER TABLE member_requests ADD COLUMN invitation_token_hash TEXT;');
  }
  if (!mrCols.has('invitation_sent_at')) {
    db.exec('ALTER TABLE member_requests ADD COLUMN invitation_sent_at TEXT;');
  }

  // 3b. Inspect nominations columns for invitation tracking
  const nomCols = getExistingColumns('nominations');
  if (!nomCols.has('invitation_code')) {
    db.exec('ALTER TABLE nominations ADD COLUMN invitation_code TEXT;');
  }
  if (!nomCols.has('invitation_status')) {
    db.exec("ALTER TABLE nominations ADD COLUMN invitation_status TEXT NOT NULL DEFAULT 'prepared' CHECK (invitation_status IN ('prepared', 'sent', 'activated'));");
  }
  if (!nomCols.has('invitation_token_hash')) {
    db.exec('ALTER TABLE nominations ADD COLUMN invitation_token_hash TEXT;');
  }
  if (!nomCols.has('invitation_sent_at')) {
    db.exec('ALTER TABLE nominations ADD COLUMN invitation_sent_at TEXT;');
  }

  // 4. Inspect nominations table definition for V2 columns & 'revoquee' status
  const nomTableMeta = db
    .prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'nominations'")
    .get() as { sql: string } | undefined;

  if (nomTableMeta && !nomTableMeta.sql.includes("'revoquee'")) {
    db.exec('PRAGMA foreign_keys = OFF;');
    db.exec(`
      BEGIN TRANSACTION;
      CREATE TABLE nominations_v2 (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        candidate_user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        nomination_category TEXT NOT NULL DEFAULT 'responsable_departement' CHECK (nomination_category IN ('president_national', 'responsable_departement', 'coordinateur', 'autre_responsable')),
        proposed_role TEXT NOT NULL CHECK (proposed_role IN ('president_national', 'responsable_departement', 'membre')),
        country_id INTEGER NOT NULL REFERENCES countries(id) ON DELETE CASCADE,
        department_id INTEGER REFERENCES departments(id) ON DELETE SET NULL,
        job_title TEXT NOT NULL,
        justification TEXT NOT NULL,
        responsibilities TEXT,
        mandate_duration TEXT,
        nomination_date TEXT,
        mission_letter_ref TEXT,
        mission_letter_body TEXT,
        invitation_code TEXT,
        invitation_status TEXT NOT NULL DEFAULT 'prepared' CHECK (invitation_status IN ('prepared', 'sent', 'activated')),
        invitation_token_hash TEXT,
        invitation_sent_at TEXT,
        proposed_by_user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        status TEXT NOT NULL DEFAULT 'proposee' CHECK (status IN ('proposee', 'validee', 'refusee', 'revoquee')),
        revoked_at TEXT,
        revoked_reason TEXT,
        reviewed_by_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        updated_at TEXT NOT NULL DEFAULT (datetime('now'))
      );
      INSERT INTO nominations_v2 (
        id, candidate_user_id, nomination_category, proposed_role, country_id, department_id, job_title,
        justification, responsibilities, mandate_duration, nomination_date, mission_letter_ref, mission_letter_body,
        invitation_code, invitation_status, invitation_token_hash, invitation_sent_at,
        proposed_by_user_id, status, reviewed_by_user_id, created_at, updated_at
      )
      SELECT
        id,
        candidate_user_id,
        CASE WHEN proposed_role = 'president_national' THEN 'president_national' ELSE 'responsable_departement' END,
        proposed_role,
        country_id,
        department_id,
        job_title,
        justification,
        justification,
        'Indéterminée',
        substr(created_at, 1, 10),
        mission_letter_ref,
        mission_letter_body,
        invitation_code,
        COALESCE(invitation_status, 'prepared'),
        invitation_token_hash,
        invitation_sent_at,
        proposed_by_user_id,
        status,
        reviewed_by_user_id,
        created_at,
        updated_at
      FROM nominations;
      DROP TABLE nominations;
      ALTER TABLE nominations_v2 RENAME TO nominations;
      COMMIT;
    `);
    db.exec('PRAGMA foreign_keys = ON;');
  }
}

function syncWorldCountriesAndCleanLegacySeed() {
  // 1. Add V2 world-catalog columns cleanly
  const countryCols = getExistingColumns('countries');
  if (!countryCols.has('official_name')) {
    db.exec('ALTER TABLE countries ADD COLUMN official_name TEXT;');
  }
  if (!countryCols.has('dial_code')) {
    db.exec('ALTER TABLE countries ADD COLUMN dial_code TEXT;');
  }

  const userCols = getExistingColumns('users');
  if (!userCols.has('country_code')) {
    db.exec('ALTER TABLE users ADD COLUMN country_code TEXT;');
  }

  const offerCols = getExistingColumns('job_offers');
  if (!offerCols.has('country_code')) {
    db.exec('ALTER TABLE job_offers ADD COLUMN country_code TEXT;');
  }

  const appCols = getExistingColumns('job_applications');
  if (!appCols.has('country_code')) {
    db.exec('ALTER TABLE job_applications ADD COLUMN country_code TEXT;');
  }

  const assignCols = getExistingColumns('member_assignments');
  if (!assignCols.has('country_code')) {
    db.exec('ALTER TABLE member_assignments ADD COLUMN country_code TEXT;');
  }

  // 2. Make member_requests.country_id nullable & add country_code cleanly
  const mrInfo = db.prepare('PRAGMA table_info(member_requests)').all() as { name: string; notnull: number }[];
  const mrCountryCol = mrInfo.find((c) => c.name === 'country_id');
  const hasMrCountryCode = mrInfo.some((c) => c.name === 'country_code');
  if (!hasMrCountryCode || (mrCountryCol && mrCountryCol.notnull === 1)) {
    db.exec('PRAGMA foreign_keys = OFF;');
    db.exec(`
      BEGIN TRANSACTION;
      CREATE TABLE member_requests_v2 (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        first_name TEXT NOT NULL,
        last_name TEXT NOT NULL,
        email TEXT NOT NULL,
        phone TEXT NOT NULL,
        country_id INTEGER REFERENCES countries(id) ON DELETE SET NULL,
        country_code TEXT,
        department_id INTEGER REFERENCES departments(id) ON DELETE SET NULL,
        proposed_role TEXT NOT NULL DEFAULT 'membre' CHECK (proposed_role IN ('president_national', 'responsable_departement', 'membre')),
        job_title TEXT,
        motivation TEXT,
        requested_by_user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected', 'correction_requested')),
        drh_comment TEXT,
        invitation_code TEXT,
        invitation_status TEXT NOT NULL DEFAULT 'prepared' CHECK (invitation_status IN ('prepared', 'sent', 'activated')),
        invitation_token_hash TEXT,
        invitation_sent_at TEXT,
        reviewed_by_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        updated_at TEXT NOT NULL DEFAULT (datetime('now'))
      );
      INSERT INTO member_requests_v2 (
        id, first_name, last_name, email, phone, country_id, country_code, department_id, proposed_role, job_title,
        motivation, requested_by_user_id, status, drh_comment, invitation_code, invitation_status, invitation_token_hash, invitation_sent_at,
        reviewed_by_user_id, created_at, updated_at
      )
      SELECT
        mr.id, mr.first_name, mr.last_name, mr.email, mr.phone, mr.country_id,
        (SELECT c.code FROM countries c WHERE c.id = mr.country_id),
        mr.department_id, mr.proposed_role, mr.job_title, mr.motivation, mr.requested_by_user_id, mr.status,
        mr.drh_comment, mr.invitation_code, COALESCE(mr.invitation_status, 'prepared'), mr.invitation_token_hash, mr.invitation_sent_at,
        mr.reviewed_by_user_id, mr.created_at, mr.updated_at
      FROM member_requests mr;
      DROP TABLE member_requests;
      ALTER TABLE member_requests_v2 RENAME TO member_requests;
      COMMIT;
    `);
    db.exec('PRAGMA foreign_keys = ON;');
  }

  // 3. Synchronize authoritative world countries catalog
  const upsertWorld = db.prepare(`
    INSERT INTO world_countries (code, iso3, name, official_name, flag_emoji, dial_code)
    VALUES (?, ?, ?, ?, ?, ?)
    ON CONFLICT(code) DO UPDATE SET
      iso3 = excluded.iso3,
      name = excluded.name,
      official_name = excluded.official_name,
      flag_emoji = excluded.flag_emoji,
      dial_code = excluded.dial_code
  `);
  db.exec('BEGIN TRANSACTION;');
  try {
    for (const wc of WORLD_COUNTRIES) {
      upsertWorld.run(wc.code, wc.iso3, wc.name, wc.official_name, wc.flag_emoji, wc.dial_code);
    }
    db.exec('COMMIT;');
  } catch (err) {
    db.exec('ROLLBACK;');
    throw err;
  }

  // 4. Enrich existing iDEVENIR representations with official_name and dial_code
  const existingCountries = db.prepare('SELECT id, code, official_name, dial_code FROM countries').all() as {
    id: number;
    code: string;
    official_name: string | null;
    dial_code: string | null;
  }[];
  const updateCountryMeta = db.prepare('UPDATE countries SET official_name = ?, dial_code = ? WHERE id = ?');
  for (const c of existingCountries) {
    const wc = findWorldCountryByCode(c.code);
    if (wc && (!c.official_name || !c.dial_code)) {
      updateCountryMeta.run(c.official_name || wc.official_name, c.dial_code || wc.dial_code, c.id);
    }
  }

  // 5. Backfill country_code on existing records that already have country_id
  db.exec(`
    UPDATE users SET country_code = (SELECT code FROM countries WHERE countries.id = users.country_id)
    WHERE country_id IS NOT NULL AND country_code IS NULL;
    UPDATE member_requests SET country_code = (SELECT code FROM countries WHERE countries.id = member_requests.country_id)
    WHERE country_id IS NOT NULL AND country_code IS NULL;
    UPDATE job_offers SET country_code = (SELECT code FROM countries WHERE countries.id = job_offers.country_id)
    WHERE country_id IS NOT NULL AND country_code IS NULL;
    UPDATE job_applications SET country_code = (SELECT code FROM countries WHERE countries.id = job_applications.country_id)
    WHERE country_id IS NOT NULL AND country_code IS NULL;
    UPDATE member_assignments SET country_code = (SELECT code FROM countries WHERE countries.id = member_assignments.country_id)
    WHERE country_id IS NOT NULL AND country_code IS NULL;
  `);

  // 6. Remove ONLY unreferenced rows from the old arbitrary 6-country seed (never delete active/used data)
  const legacySeedRows = db
    .prepare(
      `SELECT id FROM countries
       WHERE code IN ('CI', 'SN', 'FR', 'MA', 'CM', 'CA')
         AND description LIKE 'Représentation nationale iDEVENIR %'
         AND president_user_id IS NULL`
    )
    .all() as { id: number }[];

  const refTables = [
    'users',
    'member_requests',
    'job_offers',
    'job_applications',
    'missions',
    'reports',
    'projects',
    'trainings',
    'partnerships',
    'meetings',
    'documents',
    'announcements',
    'nominations',
    'departments',
    'member_assignments',
  ];

  for (const row of legacySeedRows) {
    const isReferenced = refTables.some((tbl) => {
      const cnt = (db.prepare(`SELECT COUNT(*) as c FROM ${tbl} WHERE country_id = ?`).get(row.id) as { c: number }).c;
      return cnt > 0;
    });
    if (!isReferenced) {
      db.prepare('DELETE FROM countries WHERE id = ?').run(row.id);
    }
  }
}

applyV2Migrations();
syncWorldCountriesAndCleanLegacySeed();

function seedReferenceData() {
  const defaultDepts = [
    ['Technologie', 'technologie', 'Architecture numérique, plateformes applicatives, cybersécurité et innovation technique.', 1],
    ['Communication', 'communication', 'Identité institutionnelle, relations presse, communication digitale et éditoriale.', 1],
    ['Partenariats', 'partenariats', 'Développement des alliances stratégiques, mécénat et relations institutionnelles.', 1],
    ['Formations', 'formations', 'Ingénierie pédagogique, renforcement des capacités et programme iDEVENIR ACADEMY.', 1],
    ['Incubation', 'incubation', 'Accompagnement des porteurs de projets, mentorat et structuration entrepreneuriale.', 1],
    ['Ressources humaines', 'ressources-humaines', 'Recrutement, intégration, nominations, suivi des talents et gouvernance RH.', 1],
    ['Secrétariat général', 'secretariat-general', 'Administration statutaire, procès-verbaux, conformité et archives officielles.', 1],
    ['Opérations', 'operations', 'Coordination terrain, exécution des programmes nationaux et logistique opérationnelle.', 1],
  ] as const;

  const insertDept = db.prepare(
    'INSERT OR IGNORE INTO departments (name, slug, description, is_default) VALUES (?, ?, ?, ?)'
  );
  for (const d of defaultDepts) {
    insertDept.run(d[0], d[1], d[2], d[3]);
  }
}

seedReferenceData();

export interface ResolvedRepresentation {
  countryId: number;
  countryCode: string;
  countryName: string;
  status: 'active' | 'inactive';
}

export function resolveActiveRepresentation(input: {
  countryCode?: string | null;
  countryId?: number | null;
}): ResolvedRepresentation | null {
  if (input.countryId) {
    const rep = db
      .prepare("SELECT id, name, code, status FROM countries WHERE id = ? AND status = 'active'")
      .get(Number(input.countryId)) as
      | { id: number; name: string; code: string; status: 'active' | 'inactive' }
      | undefined;
    if (rep) {
      return {
        countryId: rep.id,
        countryCode: rep.code.toUpperCase(),
        countryName: rep.name,
        status: rep.status,
      };
    }
    return null;
  }
  if (input.countryCode && input.countryCode.trim()) {
    const code = input.countryCode.trim().toUpperCase();
    const rep = db
      .prepare("SELECT id, name, code, status FROM countries WHERE UPPER(code) = ? AND status = 'active'")
      .get(code) as
      | { id: number; name: string; code: string; status: 'active' | 'inactive' }
      | undefined;
    if (rep) {
      return {
        countryId: rep.id,
        countryCode: rep.code.toUpperCase(),
        countryName: rep.name,
        status: rep.status,
      };
    }
  }
  return null;
}

export function resolveAnyRepresentation(input: {
  countryCode?: string | null;
  countryId?: number | null;
}): ResolvedRepresentation | null {
  if (input.countryId) {
    const rep = db
      .prepare('SELECT id, name, code, status FROM countries WHERE id = ?')
      .get(Number(input.countryId)) as
      | { id: number; name: string; code: string; status: 'active' | 'inactive' }
      | undefined;
    if (rep) {
      return {
        countryId: rep.id,
        countryCode: rep.code.toUpperCase(),
        countryName: rep.name,
        status: rep.status,
      };
    }
    return null;
  }
  if (input.countryCode && input.countryCode.trim()) {
    const code = input.countryCode.trim().toUpperCase();
    const rep = db
      .prepare('SELECT id, name, code, status FROM countries WHERE UPPER(code) = ?')
      .get(code) as
      | { id: number; name: string; code: string; status: 'active' | 'inactive' }
      | undefined;
    if (rep) {
      return {
        countryId: rep.id,
        countryCode: rep.code.toUpperCase(),
        countryName: rep.name,
        status: rep.status,
      };
    }
  }
  return null;
}

export function recordAssignment(
  userId: number,
  countryId: number | null,
  departmentId: number | null,
  role: string,
  jobTitle: string | null,
  assignedByUserId: number | null,
  note: string,
  countryCode?: string | null
) {
  const resolvedCode =
    countryCode ??
    (countryId
      ? ((db.prepare('SELECT code FROM countries WHERE id = ?').get(countryId) as { code: string } | undefined)?.code ??
        null)
      : null);
  db.prepare(
    `INSERT INTO member_assignments (user_id, country_id, country_code, department_id, role, job_title, assigned_by_user_id, note)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(userId, countryId, resolvedCode, departmentId, role, jobTitle, assignedByUserId, note);
}

export function generateMemberCode(): string {
  const year = new Date().getFullYear();
  const row = db.prepare('SELECT MAX(id) as maxId FROM users').get() as { maxId: number | null };
  const next = (row?.maxId ?? 0) + 1;
  return `IDV-${year}-${String(next).padStart(4, '0')}`;
}

export interface DispatchedNotificationEvent {
  id: number;
  userId: number;
  title: string;
  message: string;
  linkModule?: string;
}

type NotificationListener = (event: DispatchedNotificationEvent) => void;
const notificationListeners = new Set<NotificationListener>();

export function registerNotificationListener(listener: NotificationListener): () => void {
  notificationListeners.add(listener);
  return () => {
    notificationListeners.delete(listener);
  };
}

export function createNotification(
  userId: number,
  title: string,
  message: string,
  linkModule?: string
) {
  const res = db
    .prepare('INSERT INTO notifications (user_id, title, message, link_module) VALUES (?, ?, ?, ?)')
    .run(userId, title, message, linkModule ?? null);
  const id = Number(res.lastInsertRowid);
  for (const listener of notificationListeners) {
    try {
      listener({ id, userId, title, message, linkModule });
    } catch (err) {
      console.error('Notification listener error:', err);
    }
  }
}

export function notifyAllDrh(title: string, message: string, linkModule?: string) {
  const drhs = db.prepare("SELECT id FROM users WHERE role = 'drh' AND status = 'active'").all() as { id: number }[];
  for (const d of drhs) {
    createNotification(d.id, title, message, linkModule);
  }
}

export function logAudit(
  actorUserId: number | null,
  action: string,
  targetType: string,
  targetId: string | number | null,
  details: string,
  ipAddress?: string
) {
  db.prepare(
    'INSERT INTO audit_logs (actor_user_id, action, target_type, target_id, details, ip_address) VALUES (?, ?, ?, ?, ?, ?)'
  ).run(actorUserId, action, targetType, targetId != null ? String(targetId) : null, details, ipAddress ?? null);
}
