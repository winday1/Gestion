import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { CommunityMessage, SupabaseSessionTokens, UserRole } from '../shared/types.ts';

const PUBLIC_SUPABASE_URL =
  import.meta.env.VITE_SUPABASE_URL || 'https://kxdjpyvttdpfovlkpazm.supabase.co';
const PUBLIC_SUPABASE_ANON_KEY =
  import.meta.env.VITE_SUPABASE_ANON_KEY || 'sb_publishable_-fDvFMCyy5j_r-XQ5_oYzQ_DFZcrqbh';

let browserSupabase: SupabaseClient | null = null;

function getBrowserSupabase(): SupabaseClient {
  if (!browserSupabase) {
    browserSupabase = createClient(PUBLIC_SUPABASE_URL, PUBLIC_SUPABASE_ANON_KEY, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
        detectSessionInUrl: false,
      },
    });
  }
  return browserSupabase;
}

export async function setSupabaseClientSession(tokens?: SupabaseSessionTokens | null): Promise<void> {
  if (!tokens?.access_token || !tokens?.refresh_token) return;
  try {
    const client = getBrowserSupabase();
    await client.auth.setSession({
      access_token: tokens.access_token,
      refresh_token: tokens.refresh_token,
    });
  } catch {
    // Non-blocking: SSE stream guarantees live delivery even before Supabase SQL schema is applied
  }
}

export async function clearSupabaseClientSession(): Promise<void> {
  if (!browserSupabase) return;
  try {
    await browserSupabase.auth.signOut();
  } catch {
    // ignore cleanup error
  }
}

interface RealtimeCommunityRow {
  local_message_id: number | null;
  id: number;
  country_id: number;
  country_code: string | null;
  country_name: string | null;
  sender_user_id: number;
  sender_name: string;
  sender_role: string;
  sender_job_title: string | null;
  sender_photo_filename: string | null;
  message_type: 'message' | 'announcement';
  content: string;
  created_at: string;
}

/**
 * Subscribes to Supabase Realtime (`postgres_changes`) on `public.community_messages`
 * scoped strictly to the authorized `country_id`.
 */
export function subscribeToCommunityRealtime(
  countryId: number,
  onMessage: (message: CommunityMessage) => void
): () => void {
  if (!countryId || countryId <= 0) return () => {};

  const client = getBrowserSupabase();
  const channelName = `community-country-${countryId}-${Date.now()}`;
  const channel = client
    .channel(channelName)
    .on(
      'postgres_changes',
      {
        event: 'INSERT',
        schema: 'public',
        table: 'community_messages',
        filter: `country_id=eq.${countryId}`,
      },
      (payload) => {
        const row = payload.new as RealtimeCommunityRow | undefined;
        if (!row) return;
        const message: CommunityMessage = {
          id: Number(row.local_message_id ?? row.id),
          country_id: Number(row.country_id),
          country_code: row.country_code || '',
          country_name: row.country_name || '',
          sender_user_id: Number(row.sender_user_id),
          sender_name: row.sender_name,
          sender_role: row.sender_role as UserRole,
          sender_job_title: row.sender_job_title,
          sender_photo_filename: row.sender_photo_filename,
          message_type: row.message_type === 'announcement' ? 'announcement' : 'message',
          content: row.content,
          supabase_synced: 1,
          created_at: row.created_at,
        };
        onMessage(message);
      }
    )
    .subscribe();

  return () => {
    void client.removeChannel(channel);
  };
}
