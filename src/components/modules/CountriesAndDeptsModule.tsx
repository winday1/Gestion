import React, { useEffect, useState } from 'react';
import {
  Building2,
  Calendar,
  FileText,
  FolderKanban,
  Globe2,
  Pencil,
  Plus,
  ShieldCheck,
  UserMinus,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { apiFetch, REPORT_STAGE_LABELS, REPORT_TYPE_LABELS, ROLE_LABELS } from '../../lib/api.ts';
import type { Country, Department, ReportStage, ReportType, UserProfile, WorldCountry } from '../../shared/types.ts';
import { findWorldCountryByCode } from '../../shared/worldCountries.ts';
import { CountrySelector } from '../CountrySelector.tsx';
import { SubPageSelect } from '../SelectionSubPage.tsx';

interface CountryDetailsResponse {
  country: Country;
  members: UserProfile[];
  departmentHeads: {
    id: number;
    member_code: string;
    first_name: string;
    last_name: string;
    job_title: string | null;
    department_name: string | null;
  }[];
  activeDepartments: {
    id: number;
    name: string;
    description: string;
    status: string;
    member_count: number;
    head_name: string | null;
  }[];
  projects: { id: number; title: string; department_name: string; status: string; start_date: string; end_date: string }[];
  meetings: { id: number; title: string; meeting_date: string; location_or_link: string }[];
  reports: {
    id: number;
    title: string;
    type: ReportType;
    period: string;
    validation_stage: ReportStage;
    author_name: string;
    department_name: string | null;
    created_at: string;
  }[];
}

export const CountriesModule: React.FC<{ currentUser: UserProfile }> = ({ currentUser }) => {
  const [countries, setCountries] = useState<Country[]>([]);
  const [worldCountries, setWorldCountries] = useState<WorldCountry[] | undefined>(undefined);
  const [allMembers, setAllMembers] = useState<UserProfile[]>([]);
  const [selectedDetails, setSelectedDetails] = useState<CountryDetailsResponse | null>(null);
  const [detailTab, setDetailTab] = useState<'team' | 'departments' | 'activities' | 'reports'>('team');

  // Create modal (selected from full world catalog by DRH only)
  const [showCreate, setShowCreate] = useState(false);
  const [selectedCountryCode, setSelectedCountryCode] = useState('');
  const [createName, setCreateName] = useState('');
  const [createOfficialName, setCreateOfficialName] = useState('');
  const [createCode, setCreateCode] = useState('');
  const [createFlag, setCreateFlag] = useState('');
  const [createDialCode, setCreateDialCode] = useState('');
  const [createStatus, setCreateStatus] = useState<'active' | 'inactive'>('active');
  const [createPresidentId, setCreatePresidentId] = useState('');
  const [description, setDescription] = useState('');

  // Edit / Appoint president modal
  const [editingCountry, setEditingCountry] = useState<Country | null>(null);
  const [editName, setEditName] = useState('');
  const [editOfficialName, setEditOfficialName] = useState('');
  const [editCode, setEditCode] = useState('');
  const [editFlag, setEditFlag] = useState('');
  const [editDialCode, setEditDialCode] = useState('');
  const [editStatus, setEditStatus] = useState<'active' | 'inactive'>('active');
  const [editDesc, setEditDesc] = useState('');
  const [editPresidentId, setEditPresidentId] = useState('');

  // Confirm status modal
  const [confirmToggle, setConfirmToggle] = useState<Country | null>(null);

  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const isDrh = currentUser.role === 'drh';

  const load = async () => {
    try {
      const res = await apiFetch<{ countries: Country[] }>('/api/countries');
      setCountries(res.countries);
      if (isDrh) {
        const [wcRes, mRes] = await Promise.all([
          apiFetch<{ countries: WorldCountry[] }>('/api/world-countries'),
          apiFetch<{ members: UserProfile[] }>('/api/members?status=active'),
        ]);
        if (wcRes.countries?.length) setWorldCountries(wcRes.countries);
        setAllMembers(mRes.members);
      }
      if (res.countries.length === 1 && !selectedDetails) {
        void loadDetails(res.countries[0].id);
      } else if (selectedDetails) {
        void loadDetails(selectedDetails.country.id);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur de chargement.');
    }
  };

  const loadDetails = async (id: number) => {
    try {
      const res = await apiFetch<CountryDetailsResponse>(`/api/countries/${id}/details`);
      setSelectedDetails(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Accès refusé.');
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const selectedWorldEntry =
    worldCountries?.find((w) => w.code.toUpperCase() === selectedCountryCode.toUpperCase()) ||
    findWorldCountryByCode(selectedCountryCode);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setFeedback(null);
    if (!createName.trim() || !createCode.trim()) {
      setError('Veuillez sélectionner un pays ou renseigner son nom et son code ISO.');
      return;
    }
    try {
      await apiFetch('/api/countries', {
        method: 'POST',
        body: JSON.stringify({
          countryCode: selectedCountryCode || createCode,
          name: createName,
          officialName: createOfficialName || createName,
          code: createCode,
          flagEmoji: createFlag || '🌍',
          dialCode: createDialCode,
          status: createStatus,
          presidentUserId: createPresidentId ? Number(createPresidentId) : null,
          description,
        }),
      });
      setShowCreate(false);
      setSelectedCountryCode('');
      setCreateName('');
      setCreateOfficialName('');
      setCreateCode('');
      setCreateFlag('');
      setCreateDialCode('');
      setCreateStatus('active');
      setCreatePresidentId('');
      setDescription('');
      setFeedback('Représentation nationale enregistrée avec succès.');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Impossible de créer le pays.');
    }
  };

  const openEditModal = (c: Country) => {
    const worldRef = findWorldCountryByCode(c.code);
    setEditingCountry(c);
    setEditName(c.name);
    setEditOfficialName(c.official_name || worldRef?.official_name || c.name);
    setEditCode(c.code);
    setEditFlag(c.flag_emoji);
    setEditDialCode(c.dial_code || worldRef?.dial_code || '');
    setEditStatus(c.status);
    setEditDesc(c.description || '');
    setEditPresidentId(c.president_user_id ? String(c.president_user_id) : '');
  };

  const handleUpdate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingCountry) return;
    setError(null);
    setFeedback(null);
    try {
      await apiFetch(`/api/countries/${editingCountry.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          name: editName,
          officialName: editOfficialName,
          code: editCode,
          flagEmoji: editFlag,
          dialCode: editDialCode,
          status: editStatus,
          description: editDesc,
          presidentUserId: editPresidentId ? Number(editPresidentId) : null,
        }),
      });
      setEditingCountry(null);
      setFeedback('Représentation nationale mise à jour.');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Mise à jour impossible.');
    }
  };

  const handleConfirmToggle = async () => {
    if (!confirmToggle) return;
    setError(null);
    try {
      const nextStatus = confirmToggle.status === 'active' ? 'inactive' : 'active';
      await apiFetch(`/api/countries/${confirmToggle.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status: nextStatus }),
      });
      setFeedback(
        `${confirmToggle.name} est désormais ${nextStatus === 'active' ? 'active' : 'désactivée'}.`
      );
      setConfirmToggle(null);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Opération impossible.');
      setConfirmToggle(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#123B66] font-display">Représentations nationales</h1>
          <p className="text-sm text-slate-600 mt-0.5">
            {isDrh ? 'Gestion globale des pays, présidents nationaux et équipes' : 'Votre représentation nationale'}
          </p>
        </div>
        {isDrh && (
          <button
            type="button"
            onClick={() => setShowCreate(true)}
            className="inline-flex items-center gap-2 px-4 py-2 bg-[#123B66] hover:bg-[#0D2C4D] text-white text-xs font-semibold rounded-lg cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            Nouveau pays
          </button>
        )}
      </div>

      {error && <div className="p-3 bg-rose-50 border border-rose-200 rounded-lg text-rose-800 text-sm">{error}</div>}
      {feedback && (
        <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-lg text-emerald-800 text-sm">{feedback}</div>
      )}

      {countries.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-lg p-8 text-center space-y-2">
          <Globe2 className="w-8 h-8 text-slate-400 mx-auto" />
          <p className="text-sm font-semibold text-[#123B66]">Aucune représentation nationale iDEVENIR activée</p>
          <p className="text-xs text-slate-600 max-w-lg mx-auto">
            {isDrh
              ? 'Utilisez « Nouveau pays » pour sélectionner n’importe quel pays du catalogue mondial et créer officiellement sa représentation iDEVENIR.'
              : 'Aucune représentation nationale active n’est affectée à votre compte.'}
          </p>
        </div>
      ) : (
        <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-4">
          {countries.map((c) => {
            const isSelected = selectedDetails?.country.id === c.id;
            const dial = c.dial_code || findWorldCountryByCode(c.code)?.dial_code || '';
            return (
              <div
                key={c.id}
                onClick={() => loadDetails(c.id)}
                className={`bg-white border rounded-lg p-5 flex flex-col justify-between gap-4 cursor-pointer transition-colors ${
                  isSelected ? 'border-[#123B66] ring-1 ring-[#123B66]' : 'border-slate-200 hover:border-slate-300'
                }`}
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className="text-2xl shrink-0">{c.flag_emoji}</span>
                      <div className="min-w-0">
                        <h3 className="font-bold text-[#123B66] font-display truncate">{c.name}</h3>
                        <p className="text-xs font-mono text-slate-500">
                          {c.code}
                          {dial ? ` · ${dial}` : ''}
                        </p>
                      </div>
                    </div>
                    <span className={`text-xs font-semibold shrink-0 ${c.status === 'active' ? 'text-emerald-700' : 'text-slate-400'}`}>
                      {c.status === 'active' ? 'Active' : 'Désactivée'}
                    </span>
                  </div>
                  <p className="mt-3 text-xs text-slate-600">
                    Président national : <strong>{c.president_name || 'À nommer'}</strong>
                  </p>
                  <p className="mt-1 text-xs text-slate-500 tabular-nums">
                    {c.member_count ?? 0} membre(s) · {c.active_department_count ?? 0} dép. actif(s) ·{' '}
                    {c.department_head_count ?? 0} resp. · {c.project_count ?? 0} projet(s)
                  </p>
                </div>

                <div className="flex items-center justify-between pt-3 border-t border-slate-100" onClick={(e) => e.stopPropagation()}>
                  <button
                    type="button"
                    onClick={() => loadDetails(c.id)}
                    className="text-xs font-semibold text-[#123B66] hover:underline cursor-pointer"
                  >
                    Ouvrir l’espace pays
                  </button>
                  {isDrh && (
                    <div className="flex items-center gap-3">
                      <button
                        type="button"
                        onClick={() => openEditModal(c)}
                        className="inline-flex items-center gap-1 text-xs font-semibold text-[#F28C28] hover:underline cursor-pointer"
                      >
                        <Pencil className="w-3 h-3" />
                        Modifier
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmToggle(c)}
                        className="text-xs text-slate-600 hover:text-slate-900 cursor-pointer"
                      >
                        {c.status === 'active' ? 'Désactiver' : 'Réactiver'}
                      </button>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {selectedDetails && (
        <div className="bg-white border border-slate-200 rounded-lg p-6 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200 pb-4">
            <div className="flex items-start gap-3">
              <span className="text-3xl leading-none">{selectedDetails.country.flag_emoji}</span>
              <div>
                <div className="flex flex-wrap items-center gap-2.5">
                  <h2 className="text-xl font-bold text-[#123B66] font-display">
                    Espace administratif — {selectedDetails.country.name}
                  </h2>
                  <span className="text-xs font-mono text-slate-500">
                    ({selectedDetails.country.code}
                    {selectedDetails.country.dial_code || findWorldCountryByCode(selectedDetails.country.code)?.dial_code
                      ? ` · ${selectedDetails.country.dial_code || findWorldCountryByCode(selectedDetails.country.code)?.dial_code}`
                      : ''}
                    )
                  </span>
                </div>
                {selectedDetails.country.official_name &&
                  selectedDetails.country.official_name !== selectedDetails.country.name && (
                    <p className="text-xs text-slate-500 mt-0.5">{selectedDetails.country.official_name}</p>
                  )}
                <p className="text-xs text-slate-600 mt-1">
                  Président national : <strong>{selectedDetails.country.president_name || 'Non nommé'}</strong> · Statut :{' '}
                  <strong className={selectedDetails.country.status === 'active' ? 'text-emerald-700' : 'text-rose-700'}>
                    {selectedDetails.country.status === 'active' ? 'Représentation active' : 'Désactivée'}
                  </strong>
                </p>
                {selectedDetails.country.description && (
                  <p className="text-xs text-slate-500 mt-1">{selectedDetails.country.description}</p>
                )}
              </div>
            </div>

            {isDrh && (
              <button
                type="button"
                onClick={() => openEditModal(selectedDetails.country)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold border border-[#123B66] text-[#123B66] rounded-lg hover:bg-[#123B66] hover:text-white cursor-pointer self-start"
              >
                <ShieldCheck className="w-3.5 h-3.5" />
                Modifier / Nommer président
              </button>
            )}
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="bg-[#F4F6F8] p-3 rounded-lg">
              <p className="text-xs text-slate-500">Membres</p>
              <p className="text-lg font-bold text-[#123B66] tabular-nums">{selectedDetails.members.length}</p>
            </div>
            <div className="bg-[#F4F6F8] p-3 rounded-lg">
              <p className="text-xs text-slate-500">Départements actifs</p>
              <p className="text-lg font-bold text-[#123B66] tabular-nums">{selectedDetails.activeDepartments.length}</p>
            </div>
            <div className="bg-[#F4F6F8] p-3 rounded-lg">
              <p className="text-xs text-slate-500">Responsables</p>
              <p className="text-lg font-bold text-[#123B66] tabular-nums">{selectedDetails.departmentHeads.length}</p>
            </div>
            <div className="bg-[#F4F6F8] p-3 rounded-lg">
              <p className="text-xs text-slate-500">Projets & Rapports</p>
              <p className="text-lg font-bold text-[#123B66] tabular-nums">
                {selectedDetails.projects.length} / {selectedDetails.reports.length}
              </p>
            </div>
          </div>

          <div className="inline-flex flex-wrap items-center gap-1 p-1 bg-slate-200/70 rounded-lg">
            {[
              { id: 'team', label: `Équipe & Responsables (${selectedDetails.members.length})` },
              { id: 'departments', label: `Départements (${selectedDetails.activeDepartments.length})` },
              { id: 'activities', label: `Activités (${selectedDetails.projects.length + selectedDetails.meetings.length})` },
              { id: 'reports', label: `Rapports (${selectedDetails.reports.length})` },
            ].map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setDetailTab(t.id as typeof detailTab)}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md cursor-pointer ${
                  detailTab === t.id ? 'bg-white text-[#123B66] shadow-sm' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          {detailTab === 'team' && (
            <div className="grid lg:grid-cols-3 gap-6">
              <div className="lg:col-span-2">
                <h3 className="text-sm font-bold text-[#123B66] mb-3 flex items-center gap-1.5">
                  <Users className="w-4 h-4 text-[#F28C28]" />
                  Équipe nationale ({selectedDetails.members.length})
                </h3>
                <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg">
                  {selectedDetails.members.length === 0 ? (
                    <p className="p-4 text-xs text-slate-500">Aucun membre rattaché.</p>
                  ) : (
                    selectedDetails.members.map((m) => (
                      <div key={m.id} className="px-4 py-2.5 flex items-center justify-between text-xs gap-3">
                        <div>
                          <p className="font-semibold text-slate-900">
                            {m.first_name} {m.last_name}{' '}
                            <span className="font-mono text-slate-400">({m.member_code})</span>
                          </p>
                          <p className="text-slate-500">
                            {m.department_name || 'Sans département'} {m.job_title ? `· ${m.job_title}` : ''}
                          </p>
                        </div>
                        <span className="text-[#123B66] font-medium shrink-0">{ROLE_LABELS[m.role]}</span>
                      </div>
                    ))
                  )}
                </div>
              </div>

              <div>
                <h3 className="text-sm font-bold text-[#123B66] mb-3">
                  Responsables nommés ({selectedDetails.departmentHeads.length})
                </h3>
                <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg">
                  {selectedDetails.departmentHeads.length === 0 ? (
                    <p className="p-4 text-xs text-slate-500">Aucun responsable de département actif.</p>
                  ) : (
                    selectedDetails.departmentHeads.map((h) => (
                      <div key={h.id} className="px-4 py-2.5 text-xs">
                        <p className="font-semibold text-slate-900">
                          {h.first_name} {h.last_name}
                        </p>
                        <p className="text-[#F28C28] font-medium">{h.department_name || 'Département'}</p>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>
          )}

          {detailTab === 'departments' && (
            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {selectedDetails.activeDepartments.map((d) => (
                <div key={d.id} className="border border-slate-200 rounded-lg p-4 bg-[#F4F6F8]/60 space-y-1.5">
                  <div className="flex items-center justify-between">
                    <p className="text-sm font-bold text-[#123B66] font-display">{d.name}</p>
                    <span className="text-xs font-mono text-slate-500 tabular-nums">{d.member_count} mbr.</span>
                  </div>
                  <p className="text-xs text-slate-600 line-clamp-2">{d.description}</p>
                  <p className="text-xs text-slate-500 pt-1">
                    Responsable : <strong className="text-[#123B66]">{d.head_name || 'À nommer'}</strong>
                  </p>
                </div>
              ))}
            </div>
          )}

          {detailTab === 'activities' && (
            <div className="grid lg:grid-cols-2 gap-6">
              <div>
                <h3 className="text-sm font-bold text-[#123B66] mb-3 flex items-center gap-1.5">
                  <FolderKanban className="w-4 h-4 text-[#F28C28]" />
                  Projets ({selectedDetails.projects.length})
                </h3>
                <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg">
                  {selectedDetails.projects.length === 0 ? (
                    <p className="p-4 text-xs text-slate-500">Aucun projet enregistré.</p>
                  ) : (
                    selectedDetails.projects.map((p) => (
                      <div key={p.id} className="px-4 py-2.5 flex items-center justify-between text-xs">
                        <div>
                          <p className="font-semibold text-slate-900">{p.title}</p>
                          <p className="text-slate-500">
                            {p.department_name} · {p.start_date} → {p.end_date}
                          </p>
                        </div>
                        <span className="text-slate-700 font-medium">{p.status}</span>
                      </div>
                    ))
                  )}
                </div>
              </div>

              <div>
                <h3 className="text-sm font-bold text-[#123B66] mb-3 flex items-center gap-1.5">
                  <Calendar className="w-4 h-4 text-[#F28C28]" />
                  Réunions récentes ({selectedDetails.meetings.length})
                </h3>
                <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg">
                  {selectedDetails.meetings.length === 0 ? (
                    <p className="p-4 text-xs text-slate-500">Aucune réunion enregistrée.</p>
                  ) : (
                    selectedDetails.meetings.map((mt) => (
                      <div key={mt.id} className="px-4 py-2.5 text-xs">
                        <p className="font-semibold text-slate-900">{mt.title}</p>
                        <p className="text-slate-500">
                          {mt.meeting_date} · {mt.location_or_link}
                        </p>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>
          )}

          {detailTab === 'reports' && (
            <div className="border border-slate-200 rounded-lg divide-y divide-slate-100">
              {selectedDetails.reports.length === 0 ? (
                <p className="p-4 text-xs text-slate-500">Aucun rapport soumis pour cette représentation.</p>
              ) : (
                selectedDetails.reports.map((r) => (
                  <div key={r.id} className="px-4 py-3 flex items-center justify-between gap-4 text-xs">
                    <div>
                      <p className="font-semibold text-slate-900 flex items-center gap-1.5">
                        <FileText className="w-3.5 h-3.5 text-[#123B66]" />
                        {r.title}
                      </p>
                      <p className="text-slate-500">
                        {REPORT_TYPE_LABELS[r.type]} · Période : {r.period} · Par {r.author_name}
                        {r.department_name ? ` (${r.department_name})` : ''}
                      </p>
                    </div>
                    <span className="font-semibold text-[#123B66] shrink-0">
                      {REPORT_STAGE_LABELS[r.validation_stage]}
                    </span>
                  </div>
                ))
              )}
            </div>
          )}
        </div>
      )}

      {/* CREATE COUNTRY MODAL */}
      {showCreate && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-lg p-6 shadow-xl my-8">
            <div className="flex items-center justify-between mb-4">
              <div>
                <h2 className="text-lg font-bold text-[#123B66] font-display">Nouvelle représentation nationale</h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Sélectionnez n’importe quel pays du catalogue mondial pour activer sa représentation iDEVENIR.
                </p>
              </div>
              <button type="button" onClick={() => setShowCreate(false)} className="text-slate-400 cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleCreate} className="space-y-3.5">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Pré-remplir depuis le catalogue mondial (DRH uniquement)
                </label>
                <CountrySelector
                  mode="world"
                  value={selectedCountryCode}
                  worldCountries={worldCountries}
                  excludeCodes={countries.map((c) => c.code)}
                  markExcludedNote="Représentation déjà créée"
                  onChange={(codeVal, item) => {
                    setSelectedCountryCode(codeVal);
                    if (item) {
                      setCreateName(item.name);
                      setCreateOfficialName(item.official_name);
                      setCreateCode(item.code);
                      setCreateFlag(item.flag_emoji);
                      setCreateDialCode(item.dial_code);
                    }
                  }}
                  placeholder="Rechercher par nom, code ISO ou indicatif..."
                />
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div className="col-span-2">
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Nom du pays</label>
                  <input
                    type="text"
                    required
                    value={createName}
                    onChange={(e) => setCreateName(e.target.value)}
                    placeholder="Ex: Côte d'Ivoire"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Drapeau</label>
                  <input
                    type="text"
                    required
                    value={createFlag}
                    onChange={(e) => setCreateFlag(e.target.value)}
                    placeholder="🇨🇮"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Code ISO</label>
                  <input
                    type="text"
                    required
                    maxLength={4}
                    value={createCode}
                    onChange={(e) => setCreateCode(e.target.value.toUpperCase())}
                    placeholder="CI"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono uppercase"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Statut</label>
                  <SubPageSelect
                    value={createStatus}
                    onChange={(val) => setCreateStatus(val as 'active' | 'inactive')}
                    pageTitle="Statut de la représentation"
                    searchable={false}
                    columns={1}
                    options={[
                      { value: 'active', label: 'Actif (visible dans les formulaires publics)' },
                      { value: 'inactive', label: 'Inactif (masqué des formulaires publics)' },
                    ]}
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Président national (optionnel, si déjà nommé)
                </label>
                <SubPageSelect
                  value={createPresidentId}
                  onChange={setCreatePresidentId}
                  allowEmpty
                  emptyLabel="À nommer ultérieurement"
                  pageTitle="Sélectionner le Président national"
                  pageSubtitle="Membres actifs disponibles pour la présidence nationale"
                  searchPlaceholder="Rechercher par nom ou matricule..."
                  options={allMembers.map((m) => ({
                    value: String(m.id),
                    label: `${m.first_name} ${m.last_name}`,
                    subtitle: `${m.country_name || 'Global'} · ${m.job_title || ROLE_LABELS[m.role]}`,
                    badge: m.member_code,
                  }))}
                />
              </div>

              {selectedWorldEntry && (
                <div className="bg-[#F4F6F8] border border-slate-200 rounded-lg p-3 text-xs text-slate-600">
                  <strong>Nom officiel :</strong> {createOfficialName || selectedWorldEntry.official_name}
                  {createDialCode ? ` · Indicatif : ${createDialCode}` : ''}
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Description / Note institutionnelle (optionnel)
                </label>
                <textarea
                  rows={2}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Ex: Représentation nationale iDEVENIR..."
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <button
                type="submit"
                className="w-full py-2.5 bg-[#123B66] hover:bg-[#0D2C4D] text-white text-sm font-semibold rounded-lg cursor-pointer"
              >
                Enregistrer la représentation nationale
              </button>
            </form>
          </div>
        </div>
      )}

      {/* EDIT COUNTRY / APPOINT PRESIDENT MODAL */}
      {editingCountry && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-md p-6 shadow-xl my-8">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-lg font-bold text-[#123B66] font-display">
                Modifier {editingCountry.name}
              </h2>
              <button type="button" onClick={() => setEditingCountry(null)} className="text-slate-400 cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleUpdate} className="space-y-3.5">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Nom usuel du pays</label>
                <input
                  type="text"
                  required
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Nom officiel</label>
                <input
                  type="text"
                  value={editOfficialName}
                  onChange={(e) => setEditOfficialName(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Code ISO</label>
                  <input
                    type="text"
                    required
                    maxLength={4}
                    value={editCode}
                    onChange={(e) => setEditCode(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Indicatif</label>
                  <input
                    type="text"
                    value={editDialCode}
                    onChange={(e) => setEditDialCode(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Drapeau</label>
                  <input
                    type="text"
                    value={editFlag}
                    onChange={(e) => setEditFlag(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Statut</label>
                <SubPageSelect
                  value={editStatus}
                  onChange={(val) => setEditStatus(val as 'active' | 'inactive')}
                  pageTitle="Statut de la représentation"
                  searchable={false}
                  columns={1}
                  options={[
                    { value: 'active', label: 'Actif (visible dans les formulaires publics)' },
                    { value: 'inactive', label: 'Inactif (masqué des formulaires publics)' },
                  ]}
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Président national nommé</label>
                <SubPageSelect
                  value={editPresidentId}
                  onChange={setEditPresidentId}
                  allowEmpty
                  emptyLabel="Aucun président désigné"
                  pageTitle="Sélectionner le Président national"
                  pageSubtitle="Membres actifs disponibles pour la présidence nationale"
                  searchPlaceholder="Rechercher par nom ou matricule..."
                  options={allMembers.map((m) => ({
                    value: String(m.id),
                    label: `${m.first_name} ${m.last_name}`,
                    subtitle: `${m.country_name || 'Global'} · ${m.job_title || ROLE_LABELS[m.role]}`,
                    badge: m.member_code,
                  }))}
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Description</label>
                <textarea
                  rows={2}
                  value={editDesc}
                  onChange={(e) => setEditDesc(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <button
                type="submit"
                className="w-full py-2.5 bg-[#123B66] text-white text-sm font-semibold rounded-lg cursor-pointer"
              >
                Enregistrer les modifications
              </button>
            </form>
          </div>
        </div>
      )}

      {/* CONFIRM COUNTRY STATUS TOGGLE */}
      {confirmToggle && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-md p-6 shadow-xl space-y-4">
            <h2 className="text-lg font-bold text-[#123B66] font-display">Confirmer l’opération</h2>
            <p className="text-sm text-slate-700">
              Voulez-vous {confirmToggle.status === 'active' ? 'désactiver' : 'réactiver'} la représentation nationale{' '}
              <strong>{confirmToggle.name}</strong> ?
            </p>
            <div className="flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => setConfirmToggle(null)}
                className="px-4 py-2 text-xs font-semibold border border-slate-300 rounded-lg cursor-pointer"
              >
                Annuler
              </button>
              <button
                type="button"
                onClick={handleConfirmToggle}
                className="px-4 py-2 text-xs font-semibold bg-[#123B66] text-white rounded-lg cursor-pointer"
              >
                Confirmer
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

interface DeptDetailsResponse {
  department: Department;
  members: UserProfile[];
  heads: {
    id: number;
    member_code: string;
    first_name: string;
    last_name: string;
    job_title: string | null;
    country_name: string | null;
    country_flag: string | null;
  }[];
  projects: { id: number; title: string; status: string; country_name: string; start_date: string; end_date: string }[];
  missions: { id: number; title: string; due_date: string; priority: string; status: string; country_name: string }[];
  reports: {
    id: number;
    title: string;
    type: ReportType;
    period: string;
    validation_stage: ReportStage;
    author_name: string;
    country_name: string;
  }[];
}

export const DepartmentsModule: React.FC<{ currentUser: UserProfile }> = ({ currentUser }) => {
  const [departments, setDepartments] = useState<Department[]>([]);
  const [countries, setCountries] = useState<Country[]>([]);
  const [allMembers, setAllMembers] = useState<UserProfile[]>([]);
  const [countryFilter, setCountryFilter] = useState('');
  const [selectedDetails, setSelectedDetails] = useState<DeptDetailsResponse | null>(null);
  const [detailTab, setDetailTab] = useState<'team' | 'activities' | 'reports'>('team');

  // Create dept
  const [showCreate, setShowCreate] = useState(false);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [deptCountryId, setDeptCountryId] = useState('');

  // Edit dept
  const [editingDept, setEditingDept] = useState<Department | null>(null);
  const [editName, setEditName] = useState('');
  const [editDesc, setEditDesc] = useState('');
  const [editCountryId, setEditCountryId] = useState('');

  // Assign member / head to dept
  const [assignDept, setAssignDept] = useState<Department | null>(null);
  const [assignUserId, setAssignUserId] = useState('');
  const [assignMakeHead, setAssignMakeHead] = useState(false);
  const [assignJobTitle, setAssignJobTitle] = useState('');

  // Confirmations
  const [confirmDeptStatus, setConfirmDeptStatus] = useState<Department | null>(null);
  const [confirmRemoveMember, setConfirmRemoveMember] = useState<{ deptId: number; member: UserProfile } | null>(null);

  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const isDrh = currentUser.role === 'drh';

  const load = async () => {
    try {
      const qs = countryFilter ? `?countryId=${countryFilter}` : '';
      const [dRes, cRes] = await Promise.all([
        apiFetch<{ departments: Department[] }>(`/api/departments${qs}`),
        apiFetch<{ countries: Country[] }>('/api/countries'),
      ]);
      setDepartments(dRes.departments);
      setCountries(cRes.countries);
      if (isDrh) {
        const mRes = await apiFetch<{ members: UserProfile[] }>('/api/members?status=active');
        setAllMembers(mRes.members);
        if (mRes.members.length > 0 && !assignUserId) setAssignUserId(String(mRes.members[0].id));
      }
      if (dRes.departments.length === 1 && !selectedDetails) {
        void loadDetails(dRes.departments[0].id);
      } else if (selectedDetails) {
        void loadDetails(selectedDetails.department.id);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur de chargement.');
    }
  };

  const loadDetails = async (deptId: number) => {
    try {
      const qs = countryFilter ? `?countryId=${countryFilter}` : '';
      const res = await apiFetch<DeptDetailsResponse>(`/api/departments/${deptId}/details${qs}`);
      setSelectedDetails(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Accès refusé.');
    }
  };

  useEffect(() => {
    void load();
  }, [countryFilter]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setFeedback(null);
    try {
      await apiFetch('/api/departments', {
        method: 'POST',
        body: JSON.stringify({
          name,
          description,
          countryId: deptCountryId ? Number(deptCountryId) : null,
        }),
      });
      setShowCreate(false);
      setName('');
      setDescription('');
      setDeptCountryId('');
      setFeedback('Département créé avec succès.');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur de création.');
    }
  };

  const openEditDept = (d: Department) => {
    setEditingDept(d);
    setEditName(d.name);
    setEditDesc(d.description);
    setEditCountryId(d.country_id ? String(d.country_id) : '');
  };

  const handleUpdateDept = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingDept) return;
    setError(null);
    try {
      await apiFetch(`/api/departments/${editingDept.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          name: editName,
          description: editDesc,
          countryId: editCountryId ? Number(editCountryId) : null,
        }),
      });
      setEditingDept(null);
      setFeedback('Département mis à jour.');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Mise à jour impossible.');
    }
  };

  const handleAssignMember = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!assignDept || !assignUserId) return;
    setError(null);
    try {
      const res = await apiFetch<{ message: string }>(`/api/departments/${assignDept.id}/members`, {
        method: 'POST',
        body: JSON.stringify({
          userId: Number(assignUserId),
          makeHead: assignMakeHead,
          jobTitle: assignJobTitle,
        }),
      });
      setAssignDept(null);
      setAssignMakeHead(false);
      setAssignJobTitle('');
      setFeedback(res.message);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Impossible d’affecter ce membre.');
    }
  };

  const handleConfirmToggleDeptStatus = async () => {
    if (!confirmDeptStatus) return;
    setError(null);
    try {
      const nextStatus = confirmDeptStatus.status === 'active' ? 'inactive' : 'active';
      await apiFetch(`/api/departments/${confirmDeptStatus.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status: nextStatus }),
      });
      setFeedback(`Département ${confirmDeptStatus.name} ${nextStatus === 'active' ? 'activé' : 'désactivé'}.`);
      setConfirmDeptStatus(null);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Impossible de modifier le statut.');
      setConfirmDeptStatus(null);
    }
  };

  const handleConfirmRemoveMember = async () => {
    if (!confirmRemoveMember) return;
    setError(null);
    try {
      await apiFetch(`/api/departments/${confirmRemoveMember.deptId}/members/${confirmRemoveMember.member.id}`, {
        method: 'DELETE',
      });
      setFeedback(
        `${confirmRemoveMember.member.first_name} ${confirmRemoveMember.member.last_name} retiré(e) du département.`
      );
      setConfirmRemoveMember(null);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Impossible de retirer ce membre.');
      setConfirmRemoveMember(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#123B66] font-display">Départements</h1>
          <p className="text-sm text-slate-600 mt-0.5">
            Pôles opérationnels, responsables nommés, équipes et rapports départementaux
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {isDrh && (
            <div className="w-64">
              <CountrySelector
                mode="representations"
                allowEmpty
                emptyLabel="Vue globale (toutes représentations)"
                value={countryFilter}
                representations={countries}
                onChange={(val) => setCountryFilter(val)}
              />
            </div>
          )}
          {isDrh && (
            <button
              type="button"
              onClick={() => setShowCreate(true)}
              className="inline-flex items-center gap-2 px-4 py-2 bg-[#123B66] hover:bg-[#0D2C4D] text-white text-xs font-semibold rounded-lg cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              Nouveau département
            </button>
          )}
        </div>
      </div>

      {error && <div className="p-3 bg-rose-50 border border-rose-200 rounded-lg text-rose-800 text-sm">{error}</div>}
      {feedback && (
        <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-lg text-emerald-800 text-sm">{feedback}</div>
      )}

      <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-4">
        {departments.map((d) => {
          const isSelected = selectedDetails?.department.id === d.id;
          return (
            <div
              key={d.id}
              onClick={() => loadDetails(d.id)}
              className={`bg-white border rounded-lg p-5 flex flex-col justify-between gap-4 cursor-pointer transition-colors ${
                isSelected ? 'border-[#123B66] ring-1 ring-[#123B66]' : 'border-slate-200 hover:border-slate-300'
              }`}
            >
              <div>
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Building2 className="w-4 h-4 text-[#F28C28]" />
                    <h3 className="font-bold text-[#123B66] font-display">{d.name}</h3>
                  </div>
                  <span className={`text-xs font-semibold ${d.status === 'inactive' ? 'text-slate-400' : 'text-emerald-700'}`}>
                    {d.status === 'inactive' ? 'Désactivé' : 'Actif'}
                  </span>
                </div>
                {d.country_name && (
                  <p className="text-xs text-[#F28C28] font-medium mt-1">Périmètre dédié : {d.country_name}</p>
                )}
                <p className="mt-2 text-sm text-slate-600">{d.description}</p>
              </div>
              <div className="space-y-2 pt-3 border-t border-slate-100">
                <div className="text-xs text-slate-500 flex items-center justify-between">
                  <span className="tabular-nums">
                    {d.member_count ?? 0} mbr · {d.mission_count ?? 0} mission(s) · {d.project_count ?? 0} projet(s)
                  </span>
                  {d.head_name && <span className="text-[#123B66] font-medium">Resp. {d.head_name}</span>}
                </div>
                <div
                  className="flex items-center justify-between text-xs pt-1"
                  onClick={(e) => e.stopPropagation()}
                >
                  <button
                    type="button"
                    onClick={() => loadDetails(d.id)}
                    className="font-semibold text-[#123B66] hover:underline cursor-pointer"
                  >
                    Ouvrir l’espace
                  </button>
                  {isDrh && (
                    <div className="flex items-center gap-3">
                      <button
                        type="button"
                        onClick={() => openEditDept(d)}
                        className="text-[#F28C28] font-semibold hover:underline cursor-pointer"
                      >
                        Modifier
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeptStatus(d)}
                        className="text-slate-600 hover:text-slate-900 cursor-pointer"
                      >
                        {d.status === 'inactive' ? 'Réactiver' : 'Désactiver'}
                      </button>
                    </div>
                  )}
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {selectedDetails && (
        <div className="bg-white border border-slate-200 rounded-lg p-6 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200 pb-4">
            <div>
              <div className="flex items-center gap-2.5">
                <Building2 className="w-5 h-5 text-[#F28C28]" />
                <h2 className="text-xl font-bold text-[#123B66] font-display">
                  Espace département — {selectedDetails.department.name}
                </h2>
              </div>
              <p className="text-xs text-slate-600 mt-1">{selectedDetails.department.description}</p>
            </div>
            {isDrh && (
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setAssignDept(selectedDetails.department);
                    setAssignMakeHead(true);
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold bg-[#F28C28] text-white rounded-lg cursor-pointer"
                >
                  <ShieldCheck className="w-3.5 h-3.5" />
                  Nommer responsable
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setAssignDept(selectedDetails.department);
                    setAssignMakeHead(false);
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold bg-[#123B66] text-white rounded-lg cursor-pointer"
                >
                  <UserPlus className="w-3.5 h-3.5" />
                  Ajouter un membre
                </button>
              </div>
            )}
          </div>

          <div className="inline-flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg">
            {[
              { id: 'team', label: `Membres & Responsables (${selectedDetails.members.length})` },
              {
                id: 'activities',
                label: `Activités (${selectedDetails.projects.length + selectedDetails.missions.length})`,
              },
              { id: 'reports', label: `Rapports (${selectedDetails.reports.length})` },
            ].map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setDetailTab(t.id as typeof detailTab)}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md cursor-pointer ${
                  detailTab === t.id ? 'bg-white text-[#123B66] shadow-sm' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          {detailTab === 'team' && (
            <div className="grid lg:grid-cols-3 gap-6">
              <div className="lg:col-span-2">
                <h3 className="text-sm font-bold text-[#123B66] mb-3">
                  Membres affectés ({selectedDetails.members.length})
                </h3>
                <div className="border border-slate-200 rounded-lg divide-y divide-slate-100">
                  {selectedDetails.members.length === 0 ? (
                    <p className="p-4 text-xs text-slate-500">Aucun membre rattaché dans ce périmètre.</p>
                  ) : (
                    selectedDetails.members.map((m) => (
                      <div key={m.id} className="px-4 py-3 flex items-center justify-between gap-3 text-xs">
                        <div>
                          <p className="font-semibold text-slate-900">
                            {m.first_name} {m.last_name}{' '}
                            <span className="font-mono text-slate-400">({m.member_code})</span>
                          </p>
                          <p className="text-slate-500">
                            {m.country_name ? `${m.country_flag || ''} ${m.country_name}` : 'Global'} ·{' '}
                            {m.job_title || ROLE_LABELS[m.role]}
                          </p>
                        </div>
                        <div className="flex items-center gap-2">
                          <span className="font-semibold text-[#123B66]">{ROLE_LABELS[m.role]}</span>
                          {isDrh && (
                            <button
                              type="button"
                              title="Retirer du département"
                              onClick={() =>
                                setConfirmRemoveMember({ deptId: selectedDetails.department.id, member: m })
                              }
                              className="p-1.5 text-rose-700 hover:bg-rose-50 rounded-md border border-slate-200 cursor-pointer"
                            >
                              <UserMinus className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>

              <div>
                <h3 className="text-sm font-bold text-[#123B66] mb-3">
                  Responsables du département ({selectedDetails.heads.length})
                </h3>
                <div className="border border-slate-200 rounded-lg divide-y divide-slate-100">
                  {selectedDetails.heads.length === 0 ? (
                    <p className="p-4 text-xs text-slate-500">Aucun responsable nommé.</p>
                  ) : (
                    selectedDetails.heads.map((h) => (
                      <div key={h.id} className="px-4 py-3 text-xs">
                        <p className="font-semibold text-slate-900">
                          {h.first_name} {h.last_name}
                        </p>
                        <p className="text-slate-500">
                          {h.country_name ? `${h.country_flag || ''} ${h.country_name}` : 'Global'} ·{' '}
                          {h.job_title || 'Responsable'}
                        </p>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>
          )}

          {detailTab === 'activities' && (
            <div className="grid lg:grid-cols-2 gap-6">
              <div>
                <h3 className="text-sm font-bold text-[#123B66] mb-3">Projets ({selectedDetails.projects.length})</h3>
                <div className="border border-slate-200 rounded-lg divide-y divide-slate-100">
                  {selectedDetails.projects.length === 0 ? (
                    <p className="p-4 text-xs text-slate-500">Aucun projet enregistré.</p>
                  ) : (
                    selectedDetails.projects.map((p) => (
                      <div key={p.id} className="px-4 py-2.5 flex items-center justify-between text-xs">
                        <div>
                          <p className="font-semibold text-slate-900">{p.title}</p>
                          <p className="text-slate-500">
                            {p.country_name} · {p.start_date} → {p.end_date}
                          </p>
                        </div>
                        <span className="font-medium text-slate-700">{p.status}</span>
                      </div>
                    ))
                  )}
                </div>
              </div>

              <div>
                <h3 className="text-sm font-bold text-[#123B66] mb-3">Missions ({selectedDetails.missions.length})</h3>
                <div className="border border-slate-200 rounded-lg divide-y divide-slate-100">
                  {selectedDetails.missions.length === 0 ? (
                    <p className="p-4 text-xs text-slate-500">Aucune mission enregistrée.</p>
                  ) : (
                    selectedDetails.missions.map((ms) => (
                      <div key={ms.id} className="px-4 py-2.5 flex items-center justify-between text-xs">
                        <div>
                          <p className="font-semibold text-slate-900">{ms.title}</p>
                          <p className="text-slate-500">
                            {ms.country_name} · Échéance {ms.due_date}
                          </p>
                        </div>
                        <span className="font-medium text-[#123B66]">{ms.status}</span>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>
          )}

          {detailTab === 'reports' && (
            <div className="border border-slate-200 rounded-lg divide-y divide-slate-100">
              {selectedDetails.reports.length === 0 ? (
                <p className="p-4 text-xs text-slate-500">Aucun rapport rattaché à ce département.</p>
              ) : (
                selectedDetails.reports.map((r) => (
                  <div key={r.id} className="px-4 py-3 flex items-center justify-between gap-4 text-xs">
                    <div>
                      <p className="font-semibold text-slate-900">{r.title}</p>
                      <p className="text-slate-500">
                        {REPORT_TYPE_LABELS[r.type]} · {r.period} · {r.country_name} · Par {r.author_name}
                      </p>
                    </div>
                    <span className="font-semibold text-[#123B66] shrink-0">
                      {REPORT_STAGE_LABELS[r.validation_stage]}
                    </span>
                  </div>
                ))
              )}
            </div>
          )}
        </div>
      )}

      {/* CREATE DEPARTMENT MODAL */}
      {showCreate && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-md p-6 shadow-xl">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-lg font-bold text-[#123B66] font-display">Créer un département</h2>
              <button type="button" onClick={() => setShowCreate(false)} className="text-slate-400 cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleCreate} className="space-y-3.5">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Nom du département</label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Pays de rattachement (optionnel — global par défaut)
                </label>
                <CountrySelector
                  mode="representations"
                  allowEmpty
                  emptyLabel="Département transversal (toutes représentations)"
                  value={deptCountryId}
                  representations={countries.filter((c) => c.status === 'active')}
                  onChange={(val) => setDeptCountryId(val)}
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Description</label>
                <textarea
                  rows={3}
                  required
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <button
                type="submit"
                className="w-full py-2.5 bg-[#123B66] text-white text-sm font-semibold rounded-lg cursor-pointer"
              >
                Créer le département
              </button>
            </form>
          </div>
        </div>
      )}

      {/* EDIT DEPARTMENT MODAL */}
      {editingDept && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-md p-6 shadow-xl">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-lg font-bold text-[#123B66] font-display">Modifier {editingDept.name}</h2>
              <button type="button" onClick={() => setEditingDept(null)} className="text-slate-400 cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleUpdateDept} className="space-y-3.5">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Nom du département</label>
                <input
                  type="text"
                  required
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Affecter un pays (optionnel)</label>
                <CountrySelector
                  mode="representations"
                  allowEmpty
                  emptyLabel="Département transversal (toutes représentations)"
                  value={editCountryId}
                  representations={countries.filter((c) => c.status === 'active' || String(c.id) === editCountryId)}
                  onChange={(val) => setEditCountryId(val)}
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Description</label>
                <textarea
                  rows={3}
                  required
                  value={editDesc}
                  onChange={(e) => setEditDesc(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <button
                type="submit"
                className="w-full py-2.5 bg-[#123B66] text-white text-sm font-semibold rounded-lg cursor-pointer"
              >
                Enregistrer
              </button>
            </form>
          </div>
        </div>
      )}

      {/* ASSIGN MEMBER OR APPOINT HEAD MODAL */}
      {assignDept && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-md p-6 shadow-xl">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-lg font-bold text-[#123B66] font-display">
                {assignMakeHead ? `Nommer un responsable — ${assignDept.name}` : `Ajouter un membre — ${assignDept.name}`}
              </h2>
              <button type="button" onClick={() => setAssignDept(null)} className="text-slate-400 cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleAssignMember} className="space-y-3.5">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Sélectionner un membre</label>
                <SubPageSelect
                  required
                  value={assignUserId}
                  onChange={setAssignUserId}
                  placeholder="Sélectionner un membre..."
                  pageTitle={`Sélectionner un membre — ${assignDept.name}`}
                  pageSubtitle="Choisissez le membre à affecter ou à nommer responsable"
                  searchPlaceholder="Rechercher par nom, matricule ou pays..."
                  options={allMembers.map((m) => ({
                    value: String(m.id),
                    label: `${m.first_name} ${m.last_name}`,
                    subtitle: `${m.country_name || 'Global'} · ${m.job_title || ROLE_LABELS[m.role]}`,
                    badge: m.member_code,
                  }))}
                />
              </div>
              <label className="flex items-center gap-2 text-xs font-semibold text-slate-700">
                <input
                  type="checkbox"
                  checked={assignMakeHead}
                  onChange={(e) => setAssignMakeHead(e.target.checked)}
                />
                Nommer en tant que Responsable de département
              </label>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Fonction dans le département</label>
                <input
                  type="text"
                  value={assignJobTitle}
                  onChange={(e) => setAssignJobTitle(e.target.value)}
                  placeholder={assignMakeHead ? `Responsable ${assignDept.name}` : 'Ex: Analyste / Chargé de mission'}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <button
                type="submit"
                className="w-full py-2.5 bg-[#123B66] text-white text-sm font-semibold rounded-lg cursor-pointer"
              >
                Confirmer l’affectation
              </button>
            </form>
          </div>
        </div>
      )}

      {/* CONFIRM DEACTIVATE / REACTIVATE DEPARTMENT */}
      {confirmDeptStatus && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-md p-6 shadow-xl space-y-4">
            <h2 className="text-lg font-bold text-[#123B66] font-display">Confirmer l’opération</h2>
            <p className="text-sm text-slate-700">
              Voulez-vous {confirmDeptStatus.status === 'inactive' ? 'réactiver' : 'désactiver'} le département{' '}
              <strong>{confirmDeptStatus.name}</strong> ?
            </p>
            <div className="flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => setConfirmDeptStatus(null)}
                className="px-4 py-2 text-xs font-semibold border border-slate-300 rounded-lg cursor-pointer"
              >
                Annuler
              </button>
              <button
                type="button"
                onClick={handleConfirmToggleDeptStatus}
                className="px-4 py-2 text-xs font-semibold bg-[#123B66] text-white rounded-lg cursor-pointer"
              >
                Confirmer
              </button>
            </div>
          </div>
        </div>
      )}

      {/* CONFIRM REMOVE MEMBER FROM DEPARTMENT */}
      {confirmRemoveMember && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-md p-6 shadow-xl space-y-4">
            <h2 className="text-lg font-bold text-[#123B66] font-display">Retirer du département</h2>
            <p className="text-sm text-slate-700">
              Confirmez-vous le retrait de{' '}
              <strong>
                {confirmRemoveMember.member.first_name} {confirmRemoveMember.member.last_name}
              </strong>{' '}
              de ce département ?
            </p>
            <div className="flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => setConfirmRemoveMember(null)}
                className="px-4 py-2 text-xs font-semibold border border-slate-300 rounded-lg cursor-pointer"
              >
                Annuler
              </button>
              <button
                type="button"
                onClick={handleConfirmRemoveMember}
                className="px-4 py-2 text-xs font-semibold bg-rose-700 text-white rounded-lg cursor-pointer"
              >
                Retirer
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
