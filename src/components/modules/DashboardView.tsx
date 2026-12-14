import React, { useEffect, useState } from 'react';
import {
  ArrowUpRight,
  Calendar,
  CheckSquare,
  FileText,
  Globe2,
  ShieldAlert,
  Users,
} from 'lucide-react';
import { apiFetch, MISSION_PRIORITY_LABELS, MISSION_STATUS_LABELS, REPORT_STAGE_LABELS, REPORT_TYPE_LABELS } from '../../lib/api.ts';
import type { CountdownItem, MissionPriority, MissionStatus, ReportStage, ReportType, UserProfile } from '../../shared/types.ts';
import { CountdownsDashboardStrip } from './CountdownsModule.tsx';

interface Props {
  user: UserProfile;
  onNavigate: (module: string) => void;
}

interface DashboardPayload {
  role: UserProfile['role'];
  unassigned?: boolean;
  departmentName?: string;
  countryName?: string | null;
  kpis: Record<string, number>;
  countryBreakdown?: {
    id: number;
    name: string;
    flag_emoji: string;
    status: string;
    president_name: string | null;
    member_count: number;
    active_missions: number;
  }[];
  departmentSummary?: {
    id: number;
    name: string;
    member_count: number;
    head_name: string | null;
    active_missions: number;
  }[];
  recentReports?: {
    id: number;
    title: string;
    type: ReportType;
    period: string;
    validation_stage: ReportStage;
    author_name: string;
    country_name?: string;
    department_name?: string | null;
  }[];
  recentAudit?: {
    id: number;
    action: string;
    details: string;
    actor_name: string | null;
    created_at: string;
  }[];
  upcomingMeetings?: {
    id: number;
    title: string;
    meeting_date: string;
    location_or_link: string;
  }[];
  teamMembers?: {
    id: number;
    member_code: string;
    first_name: string;
    last_name: string;
    job_title: string | null;
    role: string;
  }[];
  recentMissions?: {
    id: number;
    title: string;
    due_date: string;
    priority: MissionPriority;
    status: MissionStatus;
  }[];
  myMissions?: {
    id: number;
    title: string;
    due_date: string;
    priority: MissionPriority;
    status: MissionStatus;
    department_name: string;
  }[];
  recentAnnouncements?: {
    id: number;
    title: string;
    content: string;
    priority: string;
    scope: string;
    created_at: string;
  }[];
}

export const DashboardView: React.FC<Props> = ({ user, onNavigate }) => {
  const [data, setData] = useState<DashboardPayload | null>(null);
  const [countdowns, setCountdowns] = useState<CountdownItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    Promise.all([
      apiFetch<DashboardPayload>('/api/dashboard'),
      apiFetch<{ countdowns: CountdownItem[] }>('/api/countdowns').catch(() => ({ countdowns: [] })),
    ])
      .then(([res, cdRes]) => {
        if (active) {
          setData(res);
          setCountdowns(cdRes.countdowns);
        }
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : 'Erreur de chargement.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [user.id, user.role]);

  if (loading) {
    return (
      <div className="space-y-6">
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-28 bg-white border border-slate-200 rounded-lg animate-pulse" />
          ))}
        </div>
        <div className="h-64 bg-white border border-slate-200 rounded-lg animate-pulse" />
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="p-4 bg-rose-50 border border-rose-200 rounded-lg text-rose-800 text-sm">
        {error || 'Tableau de bord indisponible.'}
      </div>
    );
  }

  if (data.unassigned) {
    return (
      <div className="bg-white border border-slate-200 rounded-lg p-8 max-w-2xl">
        <ShieldAlert className="w-8 h-8 text-[#F28C28] mb-3" />
        <h2 className="text-lg font-bold text-[#123B66] font-display">Affectation en attente</h2>
        <p className="mt-2 text-sm text-slate-600">
          Votre compte n’est pas encore rattaché à un pays ou un département complet pour ce rôle. Veuillez contacter la
          DRH pour finaliser votre affectation.
        </p>
      </div>
    );
  }

  // --- 1. DRH DASHBOARD ---
  if (user.role === 'drh') {
    const k = data.kpis;
    return (
      <div className="space-y-8">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-[#123B66] font-display">Vue globale de l’organisation</h1>
            <p className="text-sm text-slate-600 mt-0.5">
              Direction des Ressources Humaines · Supervision internationale iDEVENIR
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            {(k.pendingAcceptedInvitations ?? 0) > 0 && (
              <button
                type="button"
                onClick={() => onNavigate('members')}
                className="px-4 py-2 text-xs font-semibold bg-emerald-700 text-white rounded-lg hover:bg-emerald-800 cursor-pointer whitespace-nowrap"
              >
                Invitations acceptées ({k.pendingAcceptedInvitations})
              </button>
            )}
            <button
              type="button"
              onClick={() => onNavigate('members')}
              className="px-4 py-2 text-xs font-semibold bg-[#123B66] text-white rounded-lg hover:bg-[#0D2C4D] cursor-pointer whitespace-nowrap"
            >
              Gérer les membres
            </button>
            <button
              type="button"
              onClick={() => onNavigate('recruitment')}
              className="px-4 py-2 text-xs font-semibold bg-[#F28C28] text-white rounded-lg hover:bg-[#DC7A19] cursor-pointer whitespace-nowrap"
            >
              Recrutement ({k.newApplications ?? 0})
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-white border border-slate-200 rounded-lg p-5">
            <p className="text-xs font-medium text-slate-500">Membres actifs</p>
            <p className="mt-2 text-3xl font-bold text-[#123B66] tabular-nums font-display">{k.membersTotal ?? 0}</p>
            <p className="mt-1 text-xs text-slate-500 tabular-nums">
              {k.pendingRequests ?? 0} demande(s) · {k.pendingAcceptedInvitations ?? 0} acceptée(s)
            </p>
          </div>
          <div className="bg-white border border-slate-200 rounded-lg p-5">
            <p className="text-xs font-medium text-slate-500">Pays & Départements</p>
            <p className="mt-2 text-3xl font-bold text-[#123B66] tabular-nums font-display">
              {k.countriesActive ?? 0} <span className="text-base font-normal text-slate-400">/ {k.departmentsTotal ?? 0}</span>
            </p>
            <p className="mt-1 text-xs text-slate-500">Représentations et pôles actifs</p>
          </div>
          <div className="bg-white border border-slate-200 rounded-lg p-5">
            <p className="text-xs font-medium text-slate-500">Missions actives</p>
            <p className="mt-2 text-3xl font-bold text-[#123B66] tabular-nums font-display">{k.activeMissions ?? 0}</p>
            <p className="mt-1 text-xs text-slate-500">Suivi ciblé par département</p>
          </div>
          <div className="bg-white border border-slate-200 rounded-lg p-5">
            <p className="text-xs font-medium text-slate-500">Validations DRH en attente</p>
            <p className="mt-2 text-3xl font-bold text-[#F28C28] tabular-nums font-display">
              {(k.pendingReports ?? 0) + (k.pendingNominations ?? 0) + (k.pendingAcceptedInvitations ?? 0)}
            </p>
            <p className="mt-1 text-xs text-slate-500 tabular-nums">
              {k.pendingAcceptedInvitations ?? 0} intégration(s) · {k.pendingReports ?? 0} rapport(s) · {k.pendingNominations ?? 0} nomination(s)
            </p>
          </div>
        </div>

        <CountdownsDashboardStrip countdowns={countdowns} onNavigate={onNavigate} />

        <div className="grid lg:grid-cols-12 gap-6">
          <div className="lg:col-span-7 bg-white border border-slate-200 rounded-lg overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <h2 className="text-sm font-bold text-[#123B66] font-display">Représentations nationales</h2>
              <button
                type="button"
                onClick={() => onNavigate('countries')}
                className="text-xs font-semibold text-[#123B66] hover:underline inline-flex items-center gap-1 cursor-pointer"
              >
                Tout voir <ArrowUpRight className="w-3.5 h-3.5" />
              </button>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-[#F4F6F8] text-xs text-slate-500 text-left">
                  <tr>
                    <th className="px-5 py-3 font-semibold">Pays</th>
                    <th className="px-5 py-3 font-semibold">Président national</th>
                    <th className="px-5 py-3 font-semibold text-right">Membres</th>
                    <th className="px-5 py-3 font-semibold text-right">Missions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {(data.countryBreakdown || []).map((c) => (
                    <tr key={c.id} className="hover:bg-slate-50">
                      <td className="px-5 py-3 font-medium text-slate-900">
                        <span className="mr-2">{c.flag_emoji}</span>
                        {c.name}
                      </td>
                      <td className="px-5 py-3 text-slate-600">{c.president_name || 'À nommer'}</td>
                      <td className="px-5 py-3 text-right font-mono tabular-nums text-slate-700">{c.member_count}</td>
                      <td className="px-5 py-3 text-right font-mono tabular-nums text-slate-700">{c.active_missions}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="lg:col-span-5 bg-white border border-slate-200 rounded-lg overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <h2 className="text-sm font-bold text-[#123B66] font-display">Derniers rapports soumis</h2>
              <button
                type="button"
                onClick={() => onNavigate('reports')}
                className="text-xs font-semibold text-[#123B66] hover:underline cursor-pointer"
              >
                Ouvrir
              </button>
            </div>
            <div className="divide-y divide-slate-100">
              {(data.recentReports || []).length === 0 ? (
                <p className="p-6 text-sm text-slate-500">Aucun rapport enregistré pour le moment.</p>
              ) : (
                (data.recentReports || []).map((r) => (
                  <div key={r.id} className="px-5 py-3.5">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-sm font-semibold text-slate-900 truncate">{r.title}</p>
                      <span className="text-xs font-medium text-[#123B66] whitespace-nowrap">
                        {REPORT_STAGE_LABELS[r.validation_stage]}
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-slate-500">
                      {r.author_name} · {r.country_name} · {REPORT_TYPE_LABELS[r.type]}
                    </p>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      </div>
    );
  }

  // --- 2. PRESIDENT NATIONAL DASHBOARD ---
  if (user.role === 'president_national') {
    const k = data.kpis;
    return (
      <div className="space-y-8">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-[#123B66] font-display">
              Représentation nationale · {user.country_flag} {user.country_name}
            </h1>
            <p className="text-sm text-slate-600 mt-0.5">
              Espace Présidence nationale — données strictement limitées à votre pays
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => onNavigate('members')}
              className="px-4 py-2 text-xs font-semibold bg-[#123B66] text-white rounded-lg hover:bg-[#0D2C4D] cursor-pointer"
            >
              Inviter sur WhatsApp
            </button>
            <button
              type="button"
              onClick={() => onNavigate('nominations')}
              className="px-4 py-2 text-xs font-semibold bg-[#F28C28] text-white rounded-lg hover:bg-[#DC7A19] cursor-pointer"
            >
              Proposer une nomination
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-white border border-slate-200 rounded-lg p-5">
            <p className="text-xs font-medium text-slate-500">Membres nationaux</p>
            <p className="mt-2 text-3xl font-bold text-[#123B66] tabular-nums font-display">{k.membersCount ?? 0}</p>
          </div>
          <div className="bg-white border border-slate-200 rounded-lg p-5">
            <p className="text-xs font-medium text-slate-500">Missions nationales actives</p>
            <p className="mt-2 text-3xl font-bold text-[#123B66] tabular-nums font-display">{k.activeMissions ?? 0}</p>
          </div>
          <div className="bg-white border border-slate-200 rounded-lg p-5">
            <p className="text-xs font-medium text-slate-500">Rapports à viser</p>
            <p className="mt-2 text-3xl font-bold text-[#F28C28] tabular-nums font-display">{k.pendingReports ?? 0}</p>
          </div>
          <div className="bg-white border border-slate-200 rounded-lg p-5">
            <p className="text-xs font-medium text-slate-500">Projets en cours</p>
            <p className="mt-2 text-3xl font-bold text-[#123B66] tabular-nums font-display">{k.activeProjects ?? 0}</p>
          </div>
        </div>

        <CountdownsDashboardStrip countdowns={countdowns} onNavigate={onNavigate} />

        <div className="grid lg:grid-cols-12 gap-6">
          <div className="lg:col-span-7 bg-white border border-slate-200 rounded-lg overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <h2 className="text-sm font-bold text-[#123B66] font-display">Départements nationaux</h2>
              <button
                type="button"
                onClick={() => onNavigate('departments')}
                className="text-xs font-semibold text-[#123B66] hover:underline cursor-pointer"
              >
                Consulter
              </button>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-[#F4F6F8] text-xs text-slate-500 text-left">
                  <tr>
                    <th className="px-5 py-3 font-semibold">Département</th>
                    <th className="px-5 py-3 font-semibold">Responsable</th>
                    <th className="px-5 py-3 font-semibold text-right">Membres</th>
                    <th className="px-5 py-3 font-semibold text-right">Missions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {(data.departmentSummary || []).map((d) => (
                    <tr key={d.id} className="hover:bg-slate-50">
                      <td className="px-5 py-3 font-medium text-slate-900">{d.name}</td>
                      <td className="px-5 py-3 text-slate-600">{d.head_name || 'Non attribué'}</td>
                      <td className="px-5 py-3 text-right font-mono tabular-nums">{d.member_count}</td>
                      <td className="px-5 py-3 text-right font-mono tabular-nums">{d.active_missions}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="lg:col-span-5 bg-white border border-slate-200 rounded-lg overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <h2 className="text-sm font-bold text-[#123B66] font-display">Prochaines réunions</h2>
              <button
                type="button"
                onClick={() => onNavigate('meetings')}
                className="text-xs font-semibold text-[#123B66] hover:underline cursor-pointer"
              >
                Calendrier
              </button>
            </div>
            <div className="divide-y divide-slate-100">
              {(data.upcomingMeetings || []).length === 0 ? (
                <p className="p-6 text-sm text-slate-500">Aucune réunion planifiée.</p>
              ) : (
                (data.upcomingMeetings || []).map((m) => (
                  <div key={m.id} className="px-5 py-3.5 flex items-start gap-3">
                    <Calendar className="w-4 h-4 text-[#F28C28] shrink-0 mt-0.5" />
                    <div>
                      <p className="text-sm font-semibold text-slate-900">{m.title}</p>
                      <p className="text-xs text-slate-500 mt-0.5">
                        {m.meeting_date} · {m.location_or_link}
                      </p>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      </div>
    );
  }

  // --- 3. RESPONSABLE DE DÉPARTEMENT DASHBOARD ---
  if (user.role === 'responsable_departement') {
    const k = data.kpis;
    const deptLabel = data.departmentName || user.department_name || 'Département';
    const countryLabel = data.countryName || `${user.country_flag || ''} ${user.country_name || ''}`.trim();
    return (
      <div className="space-y-8">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-[#F28C28]">
              Tableau de bord départemental · {countryLabel}
            </p>
            <h1 className="text-2xl font-bold text-[#123B66] font-display mt-0.5">
              Espace {deptLabel}
            </h1>
            <p className="text-sm text-slate-600 mt-0.5">
              Pilotage isolé — accès strictement limité au département {deptLabel} ({countryLabel})
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => onNavigate('members')}
              className="px-4 py-2 text-xs font-semibold border border-[#123B66] text-[#123B66] rounded-lg hover:bg-[#123B66]/5 cursor-pointer"
            >
              Mon équipe
            </button>
            <button
              type="button"
              onClick={() => onNavigate('missions')}
              className="px-4 py-2 text-xs font-semibold bg-[#123B66] text-white rounded-lg hover:bg-[#0D2C4D] cursor-pointer"
            >
              Attribuer une mission
            </button>
            <button
              type="button"
              onClick={() => onNavigate('reports')}
              className="px-4 py-2 text-xs font-semibold bg-[#F28C28] text-white rounded-lg hover:bg-[#DC7A19] cursor-pointer"
            >
              Produire un rapport
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-white border border-slate-200 rounded-lg p-5">
            <p className="text-xs font-medium text-slate-500">Équipe du département</p>
            <p className="mt-2 text-3xl font-bold text-[#123B66] tabular-nums font-display">{k.teamCount ?? 0}</p>
          </div>
          <div className="bg-white border border-slate-200 rounded-lg p-5">
            <p className="text-xs font-medium text-slate-500">Missions en cours</p>
            <p className="mt-2 text-3xl font-bold text-[#123B66] tabular-nums font-display">{k.activeMissions ?? 0}</p>
          </div>
          <div className="bg-white border border-slate-200 rounded-lg p-5">
            <p className="text-xs font-medium text-slate-500">Rapports à valider</p>
            <p className="mt-2 text-3xl font-bold text-[#F28C28] tabular-nums font-display">{k.pendingReports ?? 0}</p>
          </div>
          <div className="bg-white border border-slate-200 rounded-lg p-5">
            <p className="text-xs font-medium text-slate-500">Projets départementaux</p>
            <p className="mt-2 text-3xl font-bold text-[#123B66] tabular-nums font-display">{k.deptProjects ?? 0}</p>
          </div>
        </div>

        <CountdownsDashboardStrip countdowns={countdowns} onNavigate={onNavigate} />

        <div className="grid lg:grid-cols-2 gap-6">
          <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <h2 className="text-sm font-bold text-[#123B66] font-display">Membres de l’équipe</h2>
              <Users className="w-4 h-4 text-slate-400" />
            </div>
            <div className="divide-y divide-slate-100">
              {(data.teamMembers || []).map((m) => (
                <div key={m.id} className="px-5 py-3 flex items-center justify-between text-sm">
                  <div>
                    <p className="font-semibold text-slate-900">
                      {m.first_name} {m.last_name}
                    </p>
                    <p className="text-xs text-slate-500">{m.job_title || 'Membre'}</p>
                  </div>
                  <span className="text-xs font-mono text-slate-500">{m.member_code}</span>
                </div>
              ))}
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <h2 className="text-sm font-bold text-[#123B66] font-display">Missions récentes</h2>
              <button
                type="button"
                onClick={() => onNavigate('missions')}
                className="text-xs font-semibold text-[#123B66] hover:underline cursor-pointer"
              >
                Tout voir
              </button>
            </div>
            <div className="divide-y divide-slate-100">
              {(data.recentMissions || []).length === 0 ? (
                <p className="p-6 text-sm text-slate-500">Aucune mission enregistrée dans ce département.</p>
              ) : (
                (data.recentMissions || []).map((m) => (
                  <div key={m.id} className="px-5 py-3.5 flex items-center justify-between gap-2 text-sm">
                    <div>
                      <p className="font-semibold text-slate-900">{m.title}</p>
                      <p className="text-xs text-slate-500">
                        Échéance : {m.due_date} · Priorité {MISSION_PRIORITY_LABELS[m.priority]}
                      </p>
                    </div>
                    <span className="text-xs font-medium text-[#123B66]">
                      {MISSION_STATUS_LABELS[m.status]}
                    </span>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      </div>
    );
  }

  // --- 4. MEMBRE DASHBOARD ---
  const k = data.kpis;
  return (
    <div className="space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#123B66] font-display">
            Bonjour, {user.first_name} {user.last_name}
          </h1>
          <p className="text-sm text-slate-600 mt-0.5">
            {user.member_code} · {user.country_flag} {user.country_name || 'Pays non attribué'} ·{' '}
            {user.department_name || 'Département en attente'}
          </p>
        </div>
        <button
          type="button"
          onClick={() => onNavigate('reports')}
          className="px-4 py-2 text-xs font-semibold bg-[#123B66] text-white rounded-lg hover:bg-[#0D2C4D] cursor-pointer self-start"
        >
          Soumettre un rapport
        </button>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-lg p-5">
          <p className="text-xs font-medium text-slate-500">Missions en cours</p>
          <p className="mt-2 text-3xl font-bold text-[#123B66] tabular-nums font-display">{k.myMissionsCount ?? 0}</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-5">
          <p className="text-xs font-medium text-slate-500">Missions terminées</p>
          <p className="mt-2 text-3xl font-bold text-emerald-700 tabular-nums font-display">
            {k.completedMissionsCount ?? 0}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-5">
          <p className="text-xs font-medium text-slate-500">Mes rapports</p>
          <p className="mt-2 text-3xl font-bold text-[#123B66] tabular-nums font-display">{k.myReportsCount ?? 0}</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-5">
          <p className="text-xs font-medium text-slate-500">Formations suivies</p>
          <p className="mt-2 text-3xl font-bold text-[#F28C28] tabular-nums font-display">{k.myTrainingsCount ?? 0}</p>
        </div>
      </div>

      <CountdownsDashboardStrip countdowns={countdowns} onNavigate={onNavigate} />

      <div className="grid lg:grid-cols-2 gap-6">
        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
            <h2 className="text-sm font-bold text-[#123B66] font-display flex items-center gap-2">
              <CheckSquare className="w-4 h-4 text-[#F28C28]" />
              Mes missions attribuées
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('missions')}
              className="text-xs font-semibold text-[#123B66] hover:underline cursor-pointer"
            >
              Ouvrir
            </button>
          </div>
          <div className="divide-y divide-slate-100">
            {(data.myMissions || []).length === 0 ? (
              <p className="p-6 text-sm text-slate-500">Aucune mission ne vous a encore été attribuée.</p>
            ) : (
              (data.myMissions || []).map((m) => (
                <div key={m.id} className="px-5 py-3.5 flex items-center justify-between gap-2 text-sm">
                  <div>
                    <p className="font-semibold text-slate-900">{m.title}</p>
                    <p className="text-xs text-slate-500">
                      {m.department_name} · Échéance {m.due_date}
                    </p>
                  </div>
                  <span className="text-xs font-medium text-[#123B66]">{MISSION_STATUS_LABELS[m.status]}</span>
                </div>
              ))
            )}
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
            <h2 className="text-sm font-bold text-[#123B66] font-display flex items-center gap-2">
              <FileText className="w-4 h-4 text-[#123B66]" />
              Annonces internes
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('announcements')}
              className="text-xs font-semibold text-[#123B66] hover:underline cursor-pointer"
            >
              Tout lire
            </button>
          </div>
          <div className="divide-y divide-slate-100">
            {(data.recentAnnouncements || []).length === 0 ? (
              <p className="p-6 text-sm text-slate-500">Aucune annonce publiée pour votre périmètre.</p>
            ) : (
              (data.recentAnnouncements || []).map((a) => (
                <div key={a.id} className="px-5 py-3.5">
                  <p className="text-sm font-semibold text-slate-900">{a.title}</p>
                  <p className="text-xs text-slate-600 mt-1 line-clamp-2">{a.content}</p>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
