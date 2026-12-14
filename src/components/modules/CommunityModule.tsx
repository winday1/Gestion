import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Globe2,
  Lock,
  Megaphone,
  MessageSquare,
  RefreshCw,
  Send,
  ShieldCheck,
  Users,
} from 'lucide-react';
import { apiFetch, fetchProtectedObjectUrl, ROLE_LABELS } from '../../lib/api.ts';
import { subscribeToCommunityRealtime } from '../../lib/supabaseClient.ts';
import type { CommunityChannel, CommunityMessage, UserProfile } from '../../shared/types.ts';

interface Props {
  currentUser: UserProfile;
  liveIncomingMessage?: CommunityMessage | null;
  onCommunityRead?: (countryId: number) => void;
}

const AvatarBadge: React.FC<{
  userId: number;
  name: string;
  photoFilename?: string | null;
  isDrh?: boolean;
}> = ({ userId, name, photoFilename, isDrh }) => {
  const [src, setSrc] = useState<string | null>(null);

  useEffect(() => {
    let mounted = true;
    let objectUrl: string | null = null;
    if (photoFilename) {
      void fetchProtectedObjectUrl(`/api/members/${userId}/photo`).then((url) => {
        if (mounted && url) {
          objectUrl = url;
          setSrc(url);
        } else if (url) {
          URL.revokeObjectURL(url);
        }
      });
    } else {
      setSrc(null);
    }
    return () => {
      mounted = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [userId, photoFilename]);

  const initials = name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p.charAt(0).toUpperCase())
    .join('');

  if (src) {
    return (
      <img
        src={src}
        alt={name}
        className={`w-9 h-9 rounded-full object-cover shrink-0 border ${
          isDrh ? 'border-[#F28C28]' : 'border-slate-200'
        }`}
      />
    );
  }

  return (
    <div
      className={`w-9 h-9 rounded-full text-xs font-bold flex items-center justify-center shrink-0 ${
        isDrh ? 'bg-[#F28C28] text-white' : 'bg-[#123B66] text-white'
      }`}
    >
      {initials || 'ID'}
    </div>
  );
};

function formatMessageTimestamp(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('fr-FR', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export const CommunityModule: React.FC<Props> = ({
  currentUser,
  liveIncomingMessage,
  onCommunityRead,
}) => {
  const isDrh = currentUser.role === 'drh';
  const canAnnounce = currentUser.role === 'drh' || currentUser.role === 'president_national';

  const [channels, setChannels] = useState<CommunityChannel[]>([]);
  const [selectedCountryId, setSelectedCountryId] = useState<number | null>(
    !isDrh ? currentUser.country_id : null
  );
  const [activeChannel, setActiveChannel] = useState<CommunityChannel | null>(null);
  const [messages, setMessages] = useState<CommunityMessage[]>([]);
  const [loadingChannels, setLoadingChannels] = useState(true);
  const [loadingMessages, setLoadingMessages] = useState(false);
  const [sending, setSending] = useState(false);
  const [draft, setDraft] = useState('');
  const [asAnnouncement, setAsAnnouncement] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const feedEndRef = useRef<HTMLDivElement | null>(null);

  const markChannelRead = useCallback(
    async (countryId: number) => {
      try {
        await apiFetch(`/api/communities/${countryId}/read`, { method: 'POST' });
        setChannels((prev) =>
          prev.map((c) => (c.country_id === countryId ? { ...c, unread_count: 0 } : c))
        );
        onCommunityRead?.(countryId);
      } catch {
        // ignore transient read-receipt errors
      }
    },
    [onCommunityRead]
  );

  const loadChannels = useCallback(async () => {
    setLoadingChannels(true);
    setError(null);
    try {
      const res = await apiFetch<{ communities: CommunityChannel[]; totalUnread: number }>(
        '/api/communities'
      );
      const list = res.communities || [];
      setChannels(list);
      setSelectedCountryId((curr) => {
        if (curr && list.some((c) => c.country_id === curr)) return curr;
        if (!isDrh && currentUser.country_id && list.some((c) => c.country_id === currentUser.country_id)) {
          return currentUser.country_id;
        }
        return list[0]?.country_id ?? null;
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Impossible de charger les communautés.');
    } finally {
      setLoadingChannels(false);
    }
  }, [isDrh, currentUser.country_id]);

  const loadMessages = useCallback(
    async (countryId: number) => {
      setLoadingMessages(true);
      setError(null);
      try {
        const res = await apiFetch<{ channel: CommunityChannel; messages: CommunityMessage[] }>(
          `/api/communities/${countryId}/messages`
        );
        setActiveChannel(res.channel);
        setMessages(res.messages || []);
        await markChannelRead(countryId);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Accès refusé à cette communauté.');
        setMessages([]);
      } finally {
        setLoadingMessages(false);
      }
    },
    [markChannelRead]
  );

  useEffect(() => {
    void loadChannels();
  }, [loadChannels]);

  useEffect(() => {
    if (!selectedCountryId) return;
    void loadMessages(selectedCountryId);
  }, [selectedCountryId, loadMessages]);

  const appendMessageUnique = useCallback(
    (incoming: CommunityMessage) => {
      setChannels((prev) =>
        prev.map((ch) =>
          ch.country_id === incoming.country_id
            ? {
                ...ch,
                last_message: {
                  id: incoming.id,
                  country_id: incoming.country_id,
                  sender_user_id: incoming.sender_user_id,
                  sender_name: incoming.sender_name,
                  sender_role: incoming.sender_role,
                  message_type: incoming.message_type,
                  content: incoming.content,
                  created_at: incoming.created_at,
                },
                unread_count:
                  selectedCountryId === incoming.country_id || incoming.sender_user_id === currentUser.id
                    ? 0
                    : ch.unread_count + 1,
              }
            : ch
        )
      );

      if (incoming.country_id !== selectedCountryId) return;

      setMessages((prev) => {
        if (prev.some((m) => m.id === incoming.id)) return prev;
        return [...prev, incoming];
      });

      if (incoming.sender_user_id !== currentUser.id) {
        void markChannelRead(incoming.country_id);
      }
    },
    [selectedCountryId, currentUser.id, markChannelRead]
  );

  // Supabase Realtime postgres_changes listener scoped to selected country
  useEffect(() => {
    if (!selectedCountryId) return;
    return subscribeToCommunityRealtime(selectedCountryId, appendMessageUnique);
  }, [selectedCountryId, appendMessageUnique]);

  // SSE fallback / instant live delivery listener from WorkspaceShell
  useEffect(() => {
    if (!liveIncomingMessage) return;
    appendMessageUnique(liveIncomingMessage);
  }, [liveIncomingMessage, appendMessageUnique]);

  useEffect(() => {
    feedEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages.length, selectedCountryId]);

  const sortedMessages = useMemo(
    () => [...messages].sort((a, b) => a.id - b.id),
    [messages]
  );

  const handleSend = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!selectedCountryId) return;
    const text = draft.trim();
    if (!text || sending) return;

    setSending(true);
    setError(null);
    try {
      const res = await apiFetch<{ message: CommunityMessage }>(
        `/api/communities/${selectedCountryId}/messages`,
        {
          method: 'POST',
          body: JSON.stringify({
            content: text,
            messageType: canAnnounce && asAnnouncement ? 'announcement' : 'message',
          }),
        }
      );
      setDraft('');
      setAsAnnouncement(false);
      appendMessageUnique(res.message);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Impossible d’envoyer votre message.');
    } finally {
      setSending(false);
    }
  };

  if (loadingChannels) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-8 text-center text-sm text-slate-500">
        Chargement de l’espace communautaire national...
      </div>
    );
  }

  if (channels.length === 0) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-8 max-w-2xl mx-auto text-center space-y-3">
        <div className="w-12 h-12 rounded-xl bg-[#123B66]/10 text-[#123B66] flex items-center justify-center mx-auto">
          <Globe2 className="w-6 h-6" />
        </div>
        <h1 className="text-lg font-bold text-[#123B66] font-display">
          Aucune communauté nationale active disponible
        </h1>
        <p className="text-sm text-slate-600">
          {isDrh
            ? 'Activez au moins une représentation nationale dans le module Pays pour ouvrir sa discussion collective.'
            : 'Votre compte doit être rattaché à une représentation nationale active pour accéder à sa communauté.'}
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div>
          <h1 className="text-2xl font-bold text-[#123B66] font-display">
            {isDrh ? 'Communautés nationales' : 'Communauté de mon pays'}
          </h1>
          <p className="text-sm text-slate-600 mt-0.5">
            {isDrh
              ? 'Supervision globale et échanges directs avec chaque représentation nationale active.'
              : 'Espace d’échange officiel et sécurisé réservé aux membres actifs de votre pays.'}
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            void loadChannels();
            if (selectedCountryId) void loadMessages(selectedCountryId);
          }}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 border border-slate-300 bg-white hover:border-[#123B66] text-xs font-semibold text-[#123B66] rounded-lg cursor-pointer self-start sm:self-auto"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          Actualiser
        </button>
      </div>

      {error && (
        <div className="p-3 bg-rose-50 border border-rose-200 rounded-lg text-rose-800 text-xs font-medium">
          {error}
        </div>
      )}

      <div className={isDrh ? 'grid lg:grid-cols-[290px_1fr] gap-4 items-start' : ''}>
        {isDrh && (
          <aside className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between">
              <span className="text-xs font-bold text-[#123B66] uppercase tracking-wide">
                Représentations actives
              </span>
              <span className="text-xs font-semibold text-slate-500 tabular-nums">
                {channels.length}
              </span>
            </div>
            <div className="divide-y divide-slate-100 max-h-[38vh] lg:max-h-[calc(100vh-18rem)] overflow-y-auto">
              {channels.map((ch) => {
                const selected = ch.country_id === selectedCountryId;
                return (
                  <button
                    key={ch.country_id}
                    type="button"
                    onClick={() => setSelectedCountryId(ch.country_id)}
                    className={`w-full px-4 py-3 text-left transition-colors cursor-pointer flex items-start justify-between gap-2.5 ${
                      selected
                        ? 'bg-[#123B66]/6 border-l-0'
                        : 'hover:bg-slate-50'
                    }`}
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span className="text-base leading-none">{ch.flag_emoji}</span>
                        <span
                          className={`text-sm font-bold truncate ${
                            selected ? 'text-[#F28C28]' : 'text-[#123B66]'
                          }`}
                        >
                          {ch.country_name}
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-500 mt-1 truncate">
                        {ch.last_message
                          ? `${ch.last_message.sender_name} : ${ch.last_message.content}`
                          : 'Aucun message pour le moment'}
                      </p>
                      <p className="text-[11px] text-slate-400 mt-0.5 tabular-nums">
                        {ch.member_count} membre{ch.member_count > 1 ? 's' : ''} actif{ch.member_count > 1 ? 's' : ''}
                      </p>
                    </div>
                    {ch.unread_count > 0 && (
                      <span className="min-w-[20px] h-5 px-1.5 bg-[#F28C28] text-white text-[11px] font-bold rounded-full flex items-center justify-center tabular-nums shrink-0">
                        {ch.unread_count}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </aside>
        )}

        {/* Active Community Chat Card */}
        <section className="flex flex-col h-[calc(100vh-16.5rem)] min-h-[460px] bg-white border border-slate-200 rounded-xl overflow-hidden shadow-xs">
          {/* Chat Header */}
          <div className="px-4 sm:px-5 py-3.5 border-b border-slate-200 bg-white flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-10 h-10 rounded-xl bg-[#123B66]/8 flex items-center justify-center text-xl shrink-0">
                {activeChannel?.flag_emoji || '🌍'}
              </div>
              <div className="min-w-0">
                <h2 className="text-sm sm:text-base font-bold text-[#123B66] font-display truncate">
                  Communauté {activeChannel?.country_name || 'Nationale'}
                </h2>
                <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500">
                  <span className="inline-flex items-center gap-1 tabular-nums">
                    <Users className="w-3.5 h-3.5 text-[#123B66]" />
                    {activeChannel?.member_count ?? 0} membre{(activeChannel?.member_count ?? 0) > 1 ? 's' : ''} actif
                    {(activeChannel?.member_count ?? 0) > 1 ? 's' : ''}
                  </span>
                  <span>·</span>
                  <span className="inline-flex items-center gap-1 text-emerald-700 font-medium">
                    <Lock className="w-3 h-3" />
                    Canal national isolé · Temps réel
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* Messages Stream */}
          <div className="flex-1 overflow-y-auto px-4 sm:px-5 py-4 space-y-3 bg-[#F4F6F8]/65">
            {loadingMessages ? (
              <p className="text-center text-xs text-slate-500 py-8">Chargement des échanges...</p>
            ) : sortedMessages.length === 0 ? (
              <div className="h-full flex flex-col items-center justify-center text-center py-10 px-4">
                <MessageSquare className="w-8 h-8 text-slate-300 mb-2" />
                <p className="text-sm font-semibold text-[#123B66]">
                  Démarrez la discussion collective
                </p>
                <p className="text-xs text-slate-500 mt-1 max-w-sm">
                  Tous les membres actifs de {activeChannel?.country_name} ainsi que la DRH recevront vos messages instantanément.
                </p>
              </div>
            ) : (
              sortedMessages.map((msg) => {
                const isOwn = msg.sender_user_id === currentUser.id;
                const isSenderDrh = msg.sender_role === 'drh';
                const isAnnouncement = msg.message_type === 'announcement';
                const fnLabel = msg.sender_job_title || ROLE_LABELS[msg.sender_role];

                return (
                  <div
                    key={msg.id}
                    className={`flex items-start gap-2.5 ${isOwn ? 'flex-row-reverse' : 'flex-row'}`}
                  >
                    <AvatarBadge
                      userId={msg.sender_user_id ?? 0}
                      name={msg.sender_name}
                      photoFilename={msg.sender_photo_filename}
                      isDrh={isSenderDrh}
                    />

                    <div
                      className={`max-w-[82%] sm:max-w-[74%] flex flex-col ${
                        isOwn ? 'items-end' : 'items-start'
                      }`}
                    >
                      {/* Unboxed concise metadata line (Zero-Pill Rule) */}
                      <div
                        className={`flex flex-wrap items-center gap-x-1.5 text-[11px] mb-1 px-0.5 ${
                          isOwn ? 'justify-end' : 'justify-start'
                        }`}
                      >
                        <span className="font-bold text-[#123B66]">{msg.sender_name}</span>
                        {isSenderDrh && (
                          <span className="inline-flex items-center gap-0.5 font-bold text-[#F28C28]">
                            <ShieldCheck className="w-3 h-3" />
                            DRH
                          </span>
                        )}
                        <span className="text-slate-400">·</span>
                        <span className="text-slate-600">{fnLabel}</span>
                        <span className="text-slate-400">·</span>
                        <span className="text-slate-400 tabular-nums">
                          {formatMessageTimestamp(msg.created_at)}
                        </span>
                      </div>

                      <div
                        className={`rounded-2xl px-3.5 py-2.5 text-sm leading-relaxed whitespace-pre-wrap break-words ${
                          isAnnouncement
                            ? 'bg-amber-50 border border-[#F28C28]/45 text-slate-900 shadow-xs'
                            : isSenderDrh
                              ? isOwn
                                ? 'bg-[#123B66] text-white border border-[#123B66] shadow-xs'
                                : 'bg-[#123B66]/8 border border-[#123B66]/25 text-slate-900'
                              : isOwn
                                ? 'bg-[#123B66] text-white'
                                : 'bg-white border border-slate-200 text-slate-800 shadow-xs'
                        }`}
                      >
                        {isAnnouncement && (
                          <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wide text-[#F28C28] mb-1">
                            <Megaphone className="w-3.5 h-3.5" />
                            Annonce officielle
                          </div>
                        )}
                        {msg.content}
                      </div>
                    </div>
                  </div>
                );
              })
            )}
            <div ref={feedEndRef} />
          </div>

          {/* Composer Fixed at Bottom of Chat Card */}
          <form onSubmit={handleSend} className="p-3 sm:p-4 border-t border-slate-200 bg-white space-y-2">
            {canAnnounce && (
              <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={asAnnouncement}
                  onChange={(e) => setAsAnnouncement(e.target.checked)}
                  className="rounded border-slate-300 text-[#F28C28] focus:ring-[#F28C28]"
                />
                <Megaphone className="w-3.5 h-3.5 text-[#F28C28]" />
                <span>Publier comme annonce officielle pour cette communauté</span>
              </label>
            )}

            <div className="flex items-end gap-2">
              <textarea
                rows={1}
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    void handleSend();
                  }
                }}
                placeholder={
                  asAnnouncement
                    ? `Rédiger une annonce officielle pour ${activeChannel?.country_name || 'la communauté'}...`
                    : `Écrire un message à ${activeChannel?.country_name || 'la communauté'}...`
                }
                className="flex-1 resize-none px-3.5 py-2.5 text-sm border border-slate-300 rounded-xl focus:outline-none focus:border-[#123B66] bg-[#F4F6F8]/50 focus:bg-white max-h-28"
              />
              <button
                type="submit"
                disabled={sending || !draft.trim()}
                className={`inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl text-xs font-semibold text-white transition-colors cursor-pointer disabled:opacity-45 shrink-0 ${
                  asAnnouncement
                    ? 'bg-[#F28C28] hover:bg-[#DC7A19]'
                    : 'bg-[#123B66] hover:bg-[#0D2C4D]'
                }`}
              >
                <Send className="w-4 h-4" />
                <span className="hidden sm:inline">{sending ? 'Envoi...' : 'Envoyer'}</span>
              </button>
            </div>
          </form>
        </section>
      </div>
    </div>
  );
};
