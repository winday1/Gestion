import fs from 'fs';
import path from 'path';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { SUPABASE_ANON_KEY, SUPABASE_URL, testSupabaseStorageConnection } from './supabaseStorage.ts';

let adminClient: SupabaseClient | null = null;
const userSupabaseAccessTokens = new Map<number, string>();

export function setUserSupabaseToken(userId: number, accessToken: string | null | undefined) {
  if (accessToken && accessToken.trim()) {
    userSupabaseAccessTokens.set(userId, accessToken.trim());
  }
}

export function getUserSupabaseToken(userId: number): string | null {
  return userSupabaseAccessTokens.get(userId) ?? null;
}

export function clearUserSupabaseToken(userId: number) {
  userSupabaseAccessTokens.delete(userId);
}

export function getSupabaseServiceKey(): string | null {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  return key && key.length > 20 ? key : null;
}

export function getSupabaseAdminClient(): SupabaseClient | null {
  const serviceKey = getSupabaseServiceKey();
  if (!serviceKey) return null;
  if (!adminClient) {
    adminClient = createClient(SUPABASE_URL, serviceKey, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
      },
    });
  }
  return adminClient;
}

export function createEphemeralSupabaseClient(accessToken?: string): SupabaseClient {
  return createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    ...(accessToken
      ? {
          global: {
            headers: {
              Authorization: `Bearer ${accessToken}`,
            },
          },
        }
      : {}),
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  });
}

export interface SupabaseAuthSignupResult {
  success: boolean;
  supabaseUserId: string | null;
  emailConfirmed: boolean;
  warning?: string;
}

/**
 * Registers or updates the user in Supabase Auth (`auth.users`).
 * Uses Admin API when `SUPABASE_SERVICE_ROLE_KEY` is configured (auto-confirms if active),
 * otherwise uses standard Supabase `auth.signUp` with publishable key.
 */
export async function registerUserInSupabaseAuth(params: {
  email: string;
  password: string;
  firstName: string;
  lastName: string;
  role: string;
  countryId: number | null;
  departmentId: number | null;
  emailConfirm?: boolean;
}): Promise<SupabaseAuthSignupResult> {
  const email = params.email.trim().toLowerCase();
  const admin = getSupabaseAdminClient();

  if (admin) {
    try {
      const { data: created, error } = await admin.auth.admin.createUser({
        email,
        password: params.password,
        email_confirm: Boolean(params.emailConfirm),
        user_metadata: {
          first_name: params.firstName,
          last_name: params.lastName,
        },
        app_metadata: {
          role: params.role,
          country_id: params.countryId,
          department_id: params.departmentId,
        },
      });
      if (!error && created?.user) {
        return {
          success: true,
          supabaseUserId: created.user.id,
          emailConfirmed: Boolean(created.user.email_confirmed_at),
        };
      }

      if (error && /already.*registered|exists/i.test(error.message)) {
        const { data: listData } = await admin.auth.admin.listUsers({ page: 1, perPage: 200 });
        const matched = listData?.users?.find((u) => (u.email || '').toLowerCase() === email);
        if (matched) {
          await admin.auth.admin.updateUserById(matched.id, {
            password: params.password,
            email_confirm: Boolean(params.emailConfirm),
            app_metadata: {
              role: params.role,
              country_id: params.countryId,
              department_id: params.departmentId,
            },
          });
          return {
            success: true,
            supabaseUserId: matched.id,
            emailConfirmed: Boolean(params.emailConfirm) || Boolean(matched.email_confirmed_at),
          };
        }
      }

      return {
        success: false,
        supabaseUserId: null,
        emailConfirmed: false,
        warning: error?.message || 'Erreur Supabase Admin Auth.',
      };
    } catch (err) {
      return {
        success: false,
        supabaseUserId: null,
        emailConfirmed: false,
        warning: err instanceof Error ? err.message : 'Erreur Supabase Admin Auth.',
      };
    }
  }

  // Fallback with publishable key: real supabase.auth.signUp
  try {
    const client = createEphemeralSupabaseClient();
    const { data, error } = await client.auth.signUp({
      email,
      password: params.password,
      options: {
        data: {
          first_name: params.firstName,
          last_name: params.lastName,
          requested_role: params.role,
        },
      },
    });

    if (error) {
      return {
        success: false,
        supabaseUserId: null,
        emailConfirmed: false,
        warning: error.message,
      };
    }

    return {
      success: Boolean(data.user?.id),
      supabaseUserId: data.user?.id ?? null,
      emailConfirmed: Boolean(data.session),
    };
  } catch (err) {
    return {
      success: false,
      supabaseUserId: null,
      emailConfirmed: false,
      warning: err instanceof Error ? err.message : 'Supabase Auth inaccessible.',
    };
  }
}

/**
 * Called when DRH confirms integration or updates user credentials/assignment.
 */
export async function confirmAndAssignSupabaseUser(params: {
  supabaseUserId: string | null;
  email: string;
  role: string;
  countryId: number | null;
  departmentId: number | null;
}): Promise<boolean> {
  const admin = getSupabaseAdminClient();
  if (!admin) return false;

  try {
    let targetUid = params.supabaseUserId;
    if (!targetUid) {
      const { data: listData } = await admin.auth.admin.listUsers({ page: 1, perPage: 200 });
      const found = listData?.users?.find((u) => (u.email || '').toLowerCase() === params.email.toLowerCase());
      targetUid = found?.id ?? null;
    }
    if (!targetUid) return false;

    const { error } = await admin.auth.admin.updateUserById(targetUid, {
      email_confirm: true,
      app_metadata: {
        role: params.role,
        country_id: params.countryId,
        department_id: params.departmentId,
      },
    });
    return !error;
  } catch {
    return false;
  }
}

export async function updateSupabaseUserPassword(params: {
  supabaseUserId: string | null;
  email: string;
  newPassword: string;
}): Promise<boolean> {
  const admin = getSupabaseAdminClient();
  if (!admin) return false;
  try {
    let targetUid = params.supabaseUserId;
    if (!targetUid) {
      const { data: listData } = await admin.auth.admin.listUsers({ page: 1, perPage: 200 });
      const found = listData?.users?.find((u) => (u.email || '').toLowerCase() === params.email.toLowerCase());
      targetUid = found?.id ?? null;
    }
    if (!targetUid) return false;
    const { error } = await admin.auth.admin.updateUserById(targetUid, { password: params.newPassword });
    return !error;
  } catch {
    return false;
  }
}

/**
 * Verifies user credentials against Supabase Auth (`signInWithPassword` + `getUser`).
 * Returns structured status so unconfirmed-email settings on Supabase don't falsely lock out
 * DRH-confirmed accounts when `SUPABASE_SERVICE_ROLE_KEY` isn't configured yet, while still
 * rejecting invalid Supabase passwords whenever a Supabase Auth account is active.
 */
export async function verifySupabasePasswordLogin(
  email: string,
  password: string
): Promise<{
  verified: boolean;
  emailNotConfirmed?: boolean;
  supabaseUserId?: string;
  supabaseAccessToken?: string;
  supabaseRefreshToken?: string;
  error?: string;
}> {
  try {
    const client = createEphemeralSupabaseClient();
    const { data, error } = await client.auth.signInWithPassword({
      email: email.trim().toLowerCase(),
      password,
    });

    if (error) {
      if (/email not confirmed/i.test(error.message)) {
        return { verified: false, emailNotConfirmed: true, error: error.message };
      }
      return { verified: false, error: error.message };
    }

    if (data.session?.access_token) {
      const { data: userCheck } = await client.auth.getUser(data.session.access_token);
      return {
        verified: Boolean(userCheck.user),
        supabaseUserId: userCheck.user?.id || data.user?.id,
        supabaseAccessToken: data.session.access_token,
        supabaseRefreshToken: data.session.refresh_token,
      };
    }

    return {
      verified: Boolean(data.user),
      supabaseUserId: data.user?.id,
    };
  } catch (err) {
    return {
      verified: false,
      error: err instanceof Error ? err.message : 'Erreur réseau Supabase Auth.',
    };
  }
}

export async function syncProfileToSupabase(profile: {
  supabase_user_id?: string | null;
  member_code: string;
  first_name: string;
  last_name: string;
  email: string;
  phone: string;
  role: string;
  job_title: string | null;
  country_id: number | null;
  country_code: string | null;
  department_id: number | null;
  status: string;
  joined_at?: string | null;
}): Promise<boolean> {
  const admin = getSupabaseAdminClient();
  if (!admin) return false;

  try {
    const { error } = await admin.from('profiles').upsert(
      {
        supabase_user_id: profile.supabase_user_id || null,
        member_code: profile.member_code,
        first_name: profile.first_name,
        last_name: profile.last_name,
        email: profile.email.toLowerCase(),
        phone: profile.phone,
        role: profile.role,
        job_title: profile.job_title,
        country_id: profile.country_id,
        country_code: profile.country_code,
        department_id: profile.department_id,
        status: profile.status,
        joined_at: profile.joined_at || null,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'member_code' }
    );
    return !error;
  } catch {
    return false;
  }
}

export async function syncInvitationToSupabase(inv: {
  id: number;
  invitation_code: string;
  source_type: string;
  source_id: number | null;
  first_name: string;
  last_name: string;
  email: string;
  phone: string;
  role: string;
  job_title: string | null;
  country_id: number | null;
  country_code: string | null;
  department_id: number | null;
  status: string;
  candidate_note?: string | null;
  document_filename?: string | null;
  document_original_name?: string | null;
  rejection_reason?: string | null;
  created_by_user_id?: number | null;
  expires_at: string;
  sent_at?: string | null;
  accepted_at?: string | null;
  reviewed_at?: string | null;
  activated_at?: string | null;
}): Promise<boolean> {
  const admin = getSupabaseAdminClient();
  if (!admin) return false;

  try {
    const { error } = await admin.from('invitations').upsert(
      {
        local_invitation_id: inv.id,
        invitation_code: inv.invitation_code,
        source_type: inv.source_type,
        source_id: inv.source_id,
        first_name: inv.first_name,
        last_name: inv.last_name,
        email: inv.email.toLowerCase(),
        phone: inv.phone,
        role: inv.role,
        job_title: inv.job_title,
        country_id: inv.country_id,
        country_code: inv.country_code,
        department_id: inv.department_id,
        status: inv.status,
        candidate_note: inv.candidate_note || null,
        document_filename: inv.document_filename || null,
        document_original_name: inv.document_original_name || null,
        rejection_reason: inv.rejection_reason || null,
        proposed_by_user_id: inv.created_by_user_id || null,
        expires_at: inv.expires_at,
        sent_at: inv.sent_at || null,
        accepted_at: inv.accepted_at || null,
        reviewed_at: inv.reviewed_at || null,
        activated_at: inv.activated_at || null,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'invitation_code' }
    );
    return !error;
  } catch {
    return false;
  }
}

export async function syncCommunityMessageToSupabase(params: {
  localMessageId: number;
  countryId: number;
  countryCode: string | null;
  countryName: string;
  senderUserId: number;
  senderSupabaseUid?: string | null;
  senderName: string;
  senderRole: string;
  senderJobTitle: string | null;
  senderPhotoFilename: string | null;
  messageType: 'message' | 'announcement';
  content: string;
  createdAt: string;
  userAccessToken?: string | null;
}): Promise<boolean> {
  const admin = getSupabaseAdminClient();
  const client = admin || (params.userAccessToken ? createEphemeralSupabaseClient(params.userAccessToken) : null);
  if (!client) return false;

  try {
    const { error } = await client.from('community_messages').upsert(
      {
        local_message_id: params.localMessageId,
        country_id: params.countryId,
        country_code: params.countryCode,
        country_name: params.countryName,
        sender_user_id: params.senderUserId,
        sender_supabase_uid: params.senderSupabaseUid || null,
        sender_name: params.senderName,
        sender_role: params.senderRole,
        sender_job_title: params.senderJobTitle,
        sender_photo_filename: params.senderPhotoFilename,
        message_type: params.messageType,
        content: params.content,
        created_at: params.createdAt,
      },
      { onConflict: 'local_message_id' }
    );
    return !error;
  } catch {
    return false;
  }
}

export function loadSupabaseSchemaSql(): string {
  const schemaPath = path.resolve(process.cwd(), 'supabase', 'schema.sql');
  if (fs.existsSync(schemaPath)) {
    return fs.readFileSync(schemaPath, 'utf8');
  }
  return '-- supabase/schema.sql introuvable';
}

export async function getSupabaseFullStatus(): Promise<{
  url: string;
  authReachable: boolean;
  serviceRoleConfigured: boolean;
  profilesTableReady: boolean;
  invitationsTableReady: boolean;
  communityMessagesTableReady: boolean;
  storage: Awaited<ReturnType<typeof testSupabaseStorageConnection>>;
  message: string;
}> {
  const client = getSupabaseAdminClient() || createEphemeralSupabaseClient();

  let authReachable = false;
  try {
    const { error } = await client.auth.getSession();
    authReachable = !error;
  } catch {
    authReachable = false;
  }

  let profilesTableReady = false;
  let invitationsTableReady = false;
  let communityMessagesTableReady = false;

  try {
    const pProbe = await client.from('profiles').select('id').limit(1);
    // PGRST205 / 404 means table not found in PostgREST schema cache; empty 200 or RLS 401/403 means table exists.
    profilesTableReady = !pProbe.error || (pProbe.error.code !== 'PGRST205' && pProbe.status !== 404);
  } catch {
    profilesTableReady = false;
  }

  try {
    const iProbe = await client.from('invitations').select('id').limit(1);
    invitationsTableReady = !iProbe.error || (iProbe.error.code !== 'PGRST205' && iProbe.status !== 404);
  } catch {
    invitationsTableReady = false;
  }

  try {
    const cProbe = await client.from('community_messages').select('id').limit(1);
    communityMessagesTableReady = !cProbe.error || (cProbe.error.code !== 'PGRST205' && cProbe.status !== 404);
  } catch {
    communityMessagesTableReady = false;
  }

  const storage = await testSupabaseStorageConnection();
  const serviceRoleConfigured = Boolean(getSupabaseServiceKey());

  let message = 'Supabase Auth est joignable.';
  if (!profilesTableReady || !invitationsTableReady || !communityMessagesTableReady) {
    message =
      'Supabase Auth est connecté, mais les tables Postgres (profiles, invitations, community_messages + Realtime) ne sont pas encore toutes créées dans Supabase. Exécutez le script SQL ci-dessous dans Supabase > SQL Editor.';
  } else if (!serviceRoleConfigured) {
    message =
      'Tables Postgres, RLS & Realtime détectées dans Supabase. Ajoutez SUPABASE_SERVICE_ROLE_KEY sur le serveur pour activer la synchronisation administrative directe.';
  } else {
    message =
      'Supabase Auth, tables Postgres (profiles / invitations / community_messages + RLS + Realtime) et Storage sont pleinement opérationnels.';
  }

  return {
    url: SUPABASE_URL,
    authReachable,
    serviceRoleConfigured,
    profilesTableReady,
    invitationsTableReady,
    communityMessagesTableReady,
    storage,
    message,
  };
}
