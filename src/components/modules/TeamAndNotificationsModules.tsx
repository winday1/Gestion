import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Bell,
  Building2,
  CheckCheck,
  Globe2,
  Megaphone,
  MessageSquare,
  Search,
  ShieldCheck,
  Users,
} from 'lucide-react';
import { apiFetch, fetchProtectedObjectUrl, ROLE_LABELS } from '../../lib/api.ts';
import type {
  Announcement,
  NotificationItem,
  TeamDirectoryMember,
  UserProfile,
} from '../../shared/types.ts';

const TeamAvatar: React.FC<{
  member: TeamDirectoryMember;
}> = ({ member }) => {
  const [src, setSrc] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    let objUrl: string | null = null;
    if (member.photo_filename) {
      void fetchProtectedObjectUrl(`/api/members/${member.id}/photo`).then((url) => {
        if (active && url) {
          objUrl = url;
          setSrc(url);
        } else if (url) {
          URL.revokeObjectURL(url);
        }
      });
    } else {
      setSrc(null);
    }
    return () => {
      active = false;
      if (objUrl) URL.revokeObjectURL(objUrl);
    };
  }, [member.id, member.photo_filename]);

  const initials = `${member.first_name.charAt(0)}${member.last_name.charAt(0)}`.toUpperCase();

  if (src) {
    return (
      <img
        src={src}
        alt={`${member.first_name} ${member.last_name}`}
        className="w-11 h-11 rounded-xl object-cover border border-slate-200 shrink-0"
      />
    );
  }

  return (
    <div className="w-11 h-11 rounded-xl bg-[#123B66] text-white text-xs font-bold flex items-center justify-center shrink-0">
      {initials}
    </div>
  );
};

export const TeamDirectoryView: React.FC<{
  currentUser: UserProfile;
  onOpenCommunity?: () => void;
}> = ({ currentUser, onOpenCommunity }) => {
  const [country, setCountry] = useState<{
    id: number;
    name: string;
    code: string;
    flag_emoji: string;
  } | null>(null);
  const [members, setMembers] = useState<TeamDirectoryMember[]>([]);
  const [search, setSearch] = useState('');
  const [departmentFilter, setDepartmentFilter] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadTeam = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch<{
        country: { id: number; name: string; code: string; flag_emoji: string } | null;
        members: TeamDirectoryMember[];
      }>('/api/team');
      setCountry(res.country);
      setMembers(res.members || []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Impossible de charger les membres de votre pays.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadTeam();
  }, [loadTeam]);

  const departmentNames = useMemo(() => {
    const set = new Set<string>();
    for (const m of members) {
      if (m.department_name) set.add(m.department_name);
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'fr'));
  }, [members]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return members.filter((m) => {
      if (departmentFilter && m.department_name !== departmentFilter) return false;
      if (!q) return true;
      return (
        `${m.first_name} ${m.last_name}`.toLowerCase().includes(q) ||
        (m.job_title || '').toLowerCase().includes(q) ||
        (m.department_name || '').toLowerCase().includes(q) ||
        m.member_code.toLowerCase().includes(q)
      );
    });
  }, [members, search, departmentFilter]);

  const leaders = filtered.filter(
    (m) => m.role === 'president_national' || m.role === 'responsable_departement' || m.role === 'drh'
  );
  const regularMembers = filtered.filter((m) => m.role === 'membre');

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-[#123B66] font-display">
            Équipe {country ? `· ${country.flag_emoji} ${country.name}` : 'nationale'}
          </h1>
          <p className="text-sm text-slate-600 mt-0.5">
            Membres actifs et responsables autorisés de{' '}
            {country ? `la représentation ${country.name}` : 'votre représentation nationale'}
          </p>
        </div>

        {onOpenCommunity && (
          <button
            type="button"
            onClick={onOpenCommunity}
            className="inline-flex items-center gap-2 px-4 py-2 bg-[#F28C28] hover:bg-[#DC7A19] text-white text-xs font-semibold rounded-lg cursor-pointer self-start sm:self-auto"
          >
            <MessageSquare className="w-4 h-4" />
            Discussion collective
          </button>
        )}
      </div>

      {error && <div className="p-3 bg-rose-50 border border-rose-200 rounded-lg text-rose-800 text-xs">{error}</div>}

      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Rechercher un membre, une fonction, un département..."
            className="w-full pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-[#123B66]"
          />
        </div>

        {departmentNames.length > 0 && (
          <select
            value={departmentFilter}
            onChange={(e) => setDepartmentFilter(e.target.value)}
            className="px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white text-slate-700 focus:outline-none focus:border-[#123B66]"
          >
            <option value="">Tous les départements</option>
            {departmentNames.map((d) => (
              <option key={d} value={d}>
                {d}
              </option>
            ))}
          </select>
        )}
      </div>

      {loading ? (
        <div className="bg-white border border-slate-200 rounded-xl p-8 text-center text-sm text-slate-500">
          Chargement de l’équipe autorisée...
        </div>
      ) : filtered.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-8 text-center text-sm text-slate-500">
          Aucun membre actif trouvé pour ces critères.
        </div>
      ) : (
        <div className="space-y-6">
          {leaders.length > 0 && (
            <section className="space-y-3">
              <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wide text-[#123B66]">
                <ShieldCheck className="w-4 h-4 text-[#F28C28]" />
                Responsables autorisés ({leaders.length})
              </div>
              <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {leaders.map((m) => (
                  <div
                    key={m.id}
                    className="bg-white border border-slate-200 rounded-xl p-4 flex items-start gap-3"
                  >
                    <TeamAvatar member={m} />
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-bold text-[#123B66] truncate">
                        {m.first_name} {m.last_name}
                        {m.id === currentUser.id ? ' (Vous)' : ''}
                      </p>
                      <p className="text-xs font-semibold text-[#F28C28] truncate mt-0.5">
                        {m.job_title || ROLE_LABELS[m.role]}
                      </p>
                      <p className="text-xs text-slate-500 mt-1 flex flex-wrap items-center gap-1.5">
                        <span>{ROLE_LABELS[m.role]}</span>
                        {m.department_name && (
                          <>
                            <span>·</span>
                            <span className="inline-flex items-center gap-1">
                              <Building2 className="w-3 h-3" />
                              {m.department_name}
                            </span>
                          </>
                        )}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}

          {regularMembers.length > 0 && (
            <section className="space-y-3">
              <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wide text-slate-600">
                <Users className="w-4 h-4 text-[#123B66]" />
                Membres actifs ({regularMembers.length})
              </div>
              <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {regularMembers.map((m) => (
                  <div
                    key={m.id}
                    className="bg-white border border-slate-200 rounded-xl p-4 flex items-start gap-3"
                  >
                    <TeamAvatar member={m} />
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-bold text-[#123B66] truncate">
                        {m.first_name} {m.last_name}
                        {m.id === currentUser.id ? ' (Vous)' : ''}
                      </p>
                      <p className="text-xs text-slate-600 truncate mt-0.5">
                        {m.job_title || 'Membre iDEVENIR'}
                      </p>
                      <p className="text-xs text-slate-500 mt-1">
                        {m.department_name || 'Membre national'} ·{' '}
                        <span className="font-mono text-[11px]">{m.member_code}</span>
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}
        </div>
      )}
    </div>
  );
};

export const NotificationsCenterView: React.FC<{
  notifications: NotificationItem[];
  unreadCount: number;
  pushPerm: NotificationPermission;
  pushNotice: string | null;
  onMarkRead: (n: NotificationItem) => void;
  onMarkAllRead: () => void;
  onEnablePush: () => void;
  onNavigate: (moduleId: string) => void;
}> = ({
  notifications,
  unreadCount,
  pushPerm,
  pushNotice,
  onMarkRead,
  onMarkAllRead,
  onEnablePush,
  onNavigate,
}) => {
  const [announcements, setAnnouncements] = useState<Announcement[]>([]);
  const [loadingAnnouncements, setLoadingAnnouncements] = useState(true);

  useEffect(() => {
    setLoadingAnnouncements(true);
    apiFetch<{ announcements: Announcement[] }>('/api/announcements')
      .then((res) => setAnnouncements((res.announcements || []).slice(0, 8)))
      .catch(() => setAnnouncements([]))
      .finally(() => setLoadingAnnouncements(false));
  }, []);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-[#123B66] font-display">
            Notifications & Annonces
          </h1>
          <p className="text-sm text-slate-600 mt-0.5">
            Alertes personnelles en temps réel, notifications push Firebase et communications officielles.
          </p>
        </div>

        {unreadCount > 0 && (
          <button
            type="button"
            onClick={onMarkAllRead}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#123B66] hover:bg-[#0D2C4D] text-white text-xs font-semibold rounded-lg cursor-pointer self-start sm:self-auto"
          >
            <CheckCheck className="w-4 h-4" />
            Tout marquer lu ({unreadCount})
          </button>
        )}
      </div>

      {pushPerm !== 'granted' && (
        <div className="bg-white border border-[#F28C28]/40 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="w-9 h-9 rounded-lg bg-[#F28C28]/12 text-[#F28C28] flex items-center justify-center shrink-0">
              <Bell className="w-4 h-4" />
            </div>
            <div>
              <p className="text-sm font-bold text-[#123B66]">
                Notifications push Firebase
              </p>
              <p className="text-xs text-slate-600 mt-0.5">
                {pushNotice ||
                  'Activez les notifications push pour recevoir vos alertes et messages importants même en arrière-plan.'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onEnablePush}
            className="px-4 py-2 bg-[#F28C28] hover:bg-[#DC7A19] text-white text-xs font-semibold rounded-lg cursor-pointer shrink-0 self-start sm:self-auto"
          >
            Activer les alertes
          </button>
        </div>
      )}

      <div className="grid lg:grid-cols-2 gap-6 items-start">
        {/* Notifications personnelles */}
        <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
            <span className="text-sm font-bold text-[#123B66] font-display flex items-center gap-2">
              <Bell className="w-4 h-4 text-[#F28C28]" />
              Mes notifications
            </span>
            <span className="text-xs font-semibold text-slate-500 tabular-nums">
              {unreadCount} non lue{unreadCount > 1 ? 's' : ''}
            </span>
          </div>

          {notifications.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-500">
              Aucune notification reçue pour le moment.
            </div>
          ) : (
            <div className="divide-y divide-slate-100 max-h-[540px] overflow-y-auto">
              {notifications.map((n) => (
                <button
                  key={n.id}
                  type="button"
                  onClick={() => onMarkRead(n)}
                  className={`w-full text-left px-5 py-3.5 hover:bg-slate-50 transition-colors cursor-pointer ${
                    n.is_read === 0 ? 'bg-amber-50/55' : ''
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <p className="text-xs font-bold text-[#123B66]">{n.title}</p>
                    {n.is_read === 0 && (
                      <span className="w-2 h-2 rounded-full bg-[#F28C28] shrink-0 mt-1" />
                    )}
                  </div>
                  <p className="text-xs text-slate-600 mt-1 leading-relaxed">{n.message}</p>
                  <p className="text-[11px] text-slate-400 mt-1.5 tabular-nums">
                    {new Date(n.created_at).toLocaleString('fr-FR', {
                      day: '2-digit',
                      month: 'short',
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </p>
                </button>
              ))}
            </div>
          )}
        </section>

        {/* Annonces officielles */}
        <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
            <span className="text-sm font-bold text-[#123B66] font-display flex items-center gap-2">
              <Megaphone className="w-4 h-4 text-[#F28C28]" />
              Dernières annonces officielles
            </span>
            <button
              type="button"
              onClick={() => onNavigate('announcements')}
              className="text-xs font-semibold text-[#F28C28] hover:underline cursor-pointer"
            >
              Tout voir
            </button>
          </div>

          {loadingAnnouncements ? (
            <div className="p-8 text-center text-sm text-slate-500">Chargement des annonces...</div>
          ) : announcements.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-500">
              Aucune annonce publiée dans votre périmètre.
            </div>
          ) : (
            <div className="divide-y divide-slate-100 max-h-[540px] overflow-y-auto">
              {announcements.map((a) => (
                <div key={a.id} className="px-5 py-3.5 space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-xs font-bold text-[#123B66]">{a.title}</p>
                    <span className="text-[11px] font-semibold text-[#F28C28] shrink-0 uppercase">
                      {a.priority === 'urgent'
                        ? 'Urgent'
                        : a.priority === 'important'
                          ? 'Important'
                          : 'Info'}
                    </span>
                  </div>
                  <p className="text-xs text-slate-600 leading-relaxed">{a.content}</p>
                  <p className="text-[11px] text-slate-400 flex flex-wrap items-center gap-1.5">
                    <span>{a.author_name}</span>
                    <span>·</span>
                    <span className="inline-flex items-center gap-1">
                      <Globe2 className="w-3 h-3" />
                      {a.country_name || 'Global iDEVENIR'}
                    </span>
                    <span>·</span>
                    <span className="tabular-nums">
                      {new Date(a.created_at).toLocaleDateString('fr-FR')}
                    </span>
                  </p>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
};
