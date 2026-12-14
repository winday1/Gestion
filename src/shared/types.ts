export type UserRole = 'drh' | 'president_national' | 'responsable_departement' | 'membre';

export type UserStatus =
  | 'pending_verification'
  | 'pending_activation'
  | 'pending_drh_approval'
  | 'active'
  | 'suspended'
  | 'archived'
  | 'rejected';

export type InvitationStatus =
  | 'prepared'
  | 'sent'
  | 'accepted_pending_drh'
  | 'confirmed'
  | 'rejected'
  | 'activated'
  | 'expired'
  | 'revoked';
export type InvitationSourceType = 'nomination' | 'member_request' | 'recruitment' | 'manual';

export type MissionStatus = 'a_faire' | 'en_cours' | 'en_attente' | 'terminee' | 'annulee';
export type MissionPriority = 'basse' | 'moyenne' | 'haute' | 'critique';

export type ReportType =
  | 'hebdomadaire'
  | 'mensuel'
  | 'national'
  | 'departemental'
  | 'projet'
  | 'exceptionnel';

export type ReportStage =
  | 'brouillon'
  | 'en_attente_responsable'
  | 'en_attente_president'
  | 'en_attente_drh'
  | 'valide'
  | 'refuse';

export type ApplicationStatus =
  | 'nouvelle'
  | 'en_examen'
  | 'entretien'
  | 'acceptee'
  | 'refusee';

export type MemberRequestStatus =
  | 'pending'
  | 'approved'
  | 'rejected'
  | 'correction_requested';

export type NominationCategory =
  | 'president_national'
  | 'responsable_departement'
  | 'coordinateur'
  | 'autre_responsable';

export type NominationStatus = 'proposee' | 'validee' | 'refusee' | 'revoquee';

export interface WorldCountry {
  code: string;
  iso3: string;
  name: string;
  official_name: string;
  flag_emoji: string;
  dial_code: string;
}

export interface Country {
  id: number;
  name: string;
  official_name?: string | null;
  code: string;
  flag_emoji: string;
  dial_code?: string | null;
  president_user_id: number | null;
  president_name?: string | null;
  status: 'active' | 'inactive';
  description: string | null;
  member_count?: number;
  department_head_count?: number;
  active_department_count?: number;
  project_count?: number;
  created_at: string;
}

export interface Department {
  id: number;
  name: string;
  slug: string;
  description: string;
  is_default: number;
  status: 'active' | 'inactive';
  country_id: number | null;
  country_name?: string | null;
  head_user_id?: number | null;
  head_name?: string | null;
  member_count?: number;
  mission_count?: number;
  project_count?: number;
  created_at: string;
}

export interface MemberAssignment {
  id: number;
  user_id: number;
  country_id: number | null;
  country_code?: string | null;
  country_name?: string | null;
  department_id: number | null;
  department_name?: string | null;
  role: UserRole;
  job_title: string | null;
  assigned_by_user_id: number | null;
  assigned_by_name?: string | null;
  note: string | null;
  effective_date: string;
  created_at: string;
}

export interface UserProfile {
  id: number;
  member_code: string;
  first_name: string;
  last_name: string;
  email: string;
  phone: string;
  country_id: number | null;
  country_code?: string | null;
  country_name?: string | null;
  country_flag?: string | null;
  country_dial_code?: string | null;
  department_id: number | null;
  department_name?: string | null;
  role: UserRole;
  job_title: string | null;
  status: UserStatus;
  photo_filename?: string | null;
  joined_at?: string | null;
  email_verified: number;
  created_at: string;
  updated_at: string;
}

export interface MemberRequest {
  id: number;
  first_name: string;
  last_name: string;
  email: string;
  phone: string;
  country_id: number | null;
  country_code?: string | null;
  country_name?: string | null;
  country_flag?: string | null;
  department_id: number | null;
  department_name?: string | null;
  proposed_role: UserRole;
  job_title: string | null;
  motivation: string | null;
  requested_by_user_id: number;
  requested_by_name?: string;
  status: MemberRequestStatus;
  drh_comment: string | null;
  invitation_code?: string | null;
  invitation_status?: InvitationStatus | null;
  invitation_sent_at?: string | null;
  invitation_id?: number | null;
  invitation_expires_at?: string | null;
  reviewed_by_user_id: number | null;
  created_at: string;
  updated_at: string;
}

export interface JobOffer {
  id: number;
  title: string;
  description: string;
  country_id: number | null;
  country_code?: string | null;
  country_name?: string | null;
  country_flag?: string | null;
  department_id: number | null;
  department_name?: string | null;
  positions_count: number;
  skills: string;
  contract_type: string;
  status: 'open' | 'closed';
  applications_count?: number;
  created_at: string;
}

export interface JobApplication {
  id: number;
  offer_id: number;
  offer_title?: string;
  first_name: string;
  last_name: string;
  email: string;
  phone: string;
  country_id: number | null;
  country_code?: string | null;
  country_name?: string | null;
  country_flag?: string | null;
  cv_filename: string | null;
  cv_original_name: string | null;
  cover_letter: string | null;
  internal_notes: string | null;
  status: ApplicationStatus;
  converted_user_id: number | null;
  created_at: string;
  updated_at: string;
}

export interface MissionAssignee {
  user_id: number;
  full_name: string;
  member_code: string;
  role: UserRole;
  task_note: string | null;
  completed: number;
}

export interface Mission {
  id: number;
  title: string;
  description: string;
  country_id: number;
  country_name?: string;
  department_id: number;
  department_name?: string;
  manager_user_id: number;
  manager_name?: string;
  created_by_user_id: number;
  start_date: string;
  due_date: string;
  priority: MissionPriority;
  expected_result: string;
  status: MissionStatus;
  attachment_name: string | null;
  attachment_path: string | null;
  assignees: MissionAssignee[];
  created_at: string;
  updated_at: string;
}

export interface Report {
  id: number;
  title: string;
  type: ReportType;
  author_user_id: number;
  author_name?: string;
  author_role?: UserRole;
  country_id: number;
  country_name?: string;
  department_id: number | null;
  department_name?: string | null;
  period: string;
  activities_done: string;
  results: string;
  difficulties: string;
  unmet_objectives: string;
  next_actions: string;
  attachment_name: string | null;
  attachment_path: string | null;
  validation_stage: ReportStage;
  responsable_comment: string | null;
  president_comment: string | null;
  drh_comment: string | null;
  created_at: string;
  updated_at: string;
}

export interface Project {
  id: number;
  title: string;
  description: string;
  country_id: number;
  country_name?: string;
  department_id: number;
  department_name?: string;
  lead_user_id: number | null;
  lead_name?: string | null;
  status: 'planifie' | 'en_cours' | 'termine' | 'suspendu';
  start_date: string;
  end_date: string;
  budget_note: string | null;
  created_at: string;
}

export interface Training {
  id: number;
  title: string;
  description: string;
  category: string;
  instructor: string;
  country_id: number | null;
  country_name?: string | null;
  department_id: number | null;
  department_name?: string | null;
  schedule_date: string;
  format: 'en_ligne' | 'presentiel' | 'hybride';
  capacity: number;
  status: 'planifiee' | 'ouverte' | 'terminee';
  enrolled_count?: number;
  is_enrolled?: boolean;
  created_at: string;
}

export interface Partnership {
  id: number;
  organization_name: string;
  sector: string;
  country_id: number;
  country_name?: string;
  department_id: number | null;
  department_name?: string | null;
  contact_name: string;
  contact_email: string;
  partnership_type: string;
  status: 'prospection' | 'actif' | 'renouvellement' | 'cloture';
  notes: string | null;
  signed_at: string | null;
  created_at: string;
}

export interface Meeting {
  id: number;
  title: string;
  agenda: string;
  country_id: number | null;
  country_name?: string | null;
  department_id: number | null;
  department_name?: string | null;
  meeting_date: string;
  location_or_link: string;
  organizer_user_id: number;
  organizer_name?: string;
  minutes: string | null;
  created_at: string;
}

export interface DocumentRecord {
  id: number;
  title: string;
  category: string;
  country_id: number | null;
  country_name?: string | null;
  department_id: number | null;
  department_name?: string | null;
  visibility: 'global' | 'pays' | 'departement' | 'prive';
  file_name: string;
  original_name: string;
  mime_type: string;
  file_size: number;
  uploaded_by_user_id: number;
  uploaded_by_name?: string;
  created_at: string;
}

export interface Announcement {
  id: number;
  title: string;
  content: string;
  scope: 'global' | 'pays' | 'departement';
  country_id: number | null;
  country_name?: string | null;
  department_id: number | null;
  department_name?: string | null;
  priority: 'info' | 'important' | 'urgent';
  author_user_id: number;
  author_name?: string;
  created_at: string;
}

export interface Nomination {
  id: number;
  candidate_user_id: number;
  candidate_name?: string;
  candidate_code?: string;
  nomination_category: NominationCategory;
  proposed_role: UserRole;
  country_id: number;
  country_name?: string;
  department_id: number | null;
  department_name?: string | null;
  job_title: string;
  justification: string;
  responsibilities: string | null;
  mandate_duration: string | null;
  nomination_date: string | null;
  mission_letter_ref: string | null;
  mission_letter_body: string | null;
  proposed_by_user_id: number;
  proposed_by_name?: string;
  status: NominationStatus;
  revoked_at: string | null;
  revoked_reason: string | null;
  reviewed_by_user_id: number | null;
  invitation_code?: string | null;
  invitation_status?: InvitationStatus | null;
  invitation_sent_at?: string | null;
  invitation_id?: number | null;
  invitation_expires_at?: string | null;
  candidate_phone?: string | null;
  candidate_email?: string | null;
  created_at: string;
  updated_at: string;
}

export interface InvitationRecord {
  id: number;
  user_id: number | null;
  source_type: InvitationSourceType;
  source_id: number | null;
  invitation_code: string;
  first_name: string;
  last_name: string;
  email: string;
  phone: string;
  role: 'president_national' | 'responsable_departement' | 'membre';
  job_title: string | null;
  country_id: number | null;
  country_code?: string | null;
  country_name?: string | null;
  country_flag?: string | null;
  department_id: number | null;
  department_name?: string | null;
  status: InvitationStatus;
  expires_at: string;
  sent_at: string | null;
  accepted_at?: string | null;
  reviewed_at?: string | null;
  activated_at: string | null;
  candidate_note?: string | null;
  document_filename?: string | null;
  document_original_name?: string | null;
  rejection_reason?: string | null;
  proposed_by_name?: string | null;
  proposed_by_role?: string | null;
  reviewed_by_name?: string | null;
  supabase_synced?: number;
  created_at: string;
  updated_at: string;
}

export interface InvitationPreview {
  invitation_code: string;
  first_name: string;
  last_name: string;
  email: string;
  phone: string;
  role: 'president_national' | 'responsable_departement' | 'membre';
  job_title: string | null;
  country_name: string | null;
  country_flag: string | null;
  department_name: string | null;
  proposed_by_name?: string | null;
  proposed_by_role?: string | null;
  source_type: InvitationSourceType;
  expires_at: string;
  status: InvitationStatus;
}

export interface NotificationItem {
  id: number;
  user_id: number;
  title: string;
  message: string;
  link_module: string | null;
  is_read: number;
  created_at: string;
}

export interface AuditLog {
  id: number;
  actor_user_id: number | null;
  actor_name?: string | null;
  actor_role?: string | null;
  action: string;
  target_type: string;
  target_id: string | null;
  details: string;
  ip_address: string | null;
  created_at: string;
}

export interface SessionInfo {
  id: number;
  user_agent: string;
  ip_address: string;
  expires_at: string;
  created_at: string;
  is_current?: boolean;
}

export type CountdownCategory = 'assemblee' | 'echeance' | 'mission' | 'formation' | 'gouvernance' | 'evenement';
export type CountdownImportance = 'normal' | 'important' | 'critique';

export interface CountdownItem {
  id: string;
  source: 'custom' | 'mission' | 'meeting' | 'project' | 'training';
  source_id: number;
  title: string;
  description: string;
  category: CountdownCategory;
  target_at: string;
  importance: CountdownImportance;
  scope: 'global' | 'pays' | 'departement';
  country_name?: string | null;
  country_flag?: string | null;
  department_name?: string | null;
  link_module: string;
  can_delete?: boolean;
}

export interface FirebasePushConfig {
  apiKey: string;
  authDomain: string;
  projectId: string;
  storageBucket: string;
  messagingSenderId: string;
  appId: string;
  vapidKey: string;
}

export interface SupabaseSessionTokens {
  access_token: string;
  refresh_token: string;
}

export interface CommunityChannel {
  country_id: number;
  country_name: string;
  country_code: string;
  flag_emoji: string;
  status?: string;
  member_count: number;
  unread_count: number;
  last_message?: {
    id: number;
    country_id: number;
    sender_user_id: number | null;
    sender_name: string;
    sender_role: UserRole;
    message_type: 'message' | 'announcement';
    content: string;
    created_at: string;
  } | null;
  last_message_content?: string | null;
  last_message_sender?: string | null;
  last_message_at?: string | null;
}

export interface CommunityMessage {
  id: number;
  local_message_id?: number;
  country_id: number;
  country_code?: string | null;
  country_name?: string | null;
  sender_user_id: number | null;
  sender_name: string;
  sender_role: UserRole;
  sender_job_title: string | null;
  sender_photo_filename?: string | null;
  message_type: 'message' | 'announcement';
  content: string;
  supabase_synced?: number;
  created_at: string;
}

export interface TeamDirectoryMember {
  id: number;
  member_code: string;
  first_name: string;
  last_name: string;
  role: UserRole;
  job_title: string | null;
  department_id: number | null;
  department_name: string | null;
  country_id: number | null;
  country_name: string | null;
  country_flag: string | null;
  photo_filename: string | null;
  joined_at: string | null;
}

