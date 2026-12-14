import React, { useEffect, useMemo, useState } from 'react';
import { jsPDF } from 'jspdf';
import {
  Award,
  Bell,
  Check,
  Copy,
  Database,
  Download,
  History,
  KeyRound,
  Network,
  Pencil,
  Plus,
  Printer,
  RefreshCw,
  Send,
  Shield,
  ShieldOff,
  Trash2,
  X,
} from 'lucide-react';
import {
  apiFetch,
  INVITATION_STATUS_LABELS,
  LOGO_PATH,
  NOMINATION_CATEGORY_LABELS,
  NOMINATION_STATUS_LABELS,
  ROLE_LABELS,
} from '../../lib/api.ts';
import {
  disableFirebasePushNotifications,
  enableFirebasePushNotifications,
  type PushStatusPayload,
} from '../../lib/firebasePush.ts';
import type {
  AuditLog,
  Country,
  Department,
  Nomination,
  NominationCategory,
  SessionInfo,
  UserProfile,
  UserRole,
} from '../../shared/types.ts';
import { CountrySelector } from '../CountrySelector.tsx';
import { SubPageSelect } from '../SelectionSubPage.tsx';

interface OrgNodeUser {
  id: number;
  member_code: string;
  first_name: string;
  last_name: string;
  job_title: string | null;
  photo_filename?: string | null;
}

interface OrgCoordinator extends OrgNodeUser {
  nomination_id: number;
  nomination_category: NominationCategory;
  function_title: string;
  mandate_duration: string | null;
  department_name: string | null;
}

// --- 1. INSTITUTIONAL ORG CHART ---
export const OrgChartView: React.FC = () => {
  const [tree, setTree] = useState<{
    drhList: OrgNodeUser[];
    countries: {
      id: number;
      name: string;
      code: string;
      flag_emoji: string;
      president: OrgNodeUser | null;
      coordinators: OrgCoordinator[];
      departments: {
        id: number;
        name: string;
        heads: OrgNodeUser[];
        members: OrgNodeUser[];
      }[];
    }[];
  } | null>(null);
  const [selectedCountryId, setSelectedCountryId] = useState<string>('');
  const [selectedDeptId, setSelectedDeptId] = useState<string>('');

  useEffect(() => {
    apiFetch<typeof tree>('/api/org-chart').then(setTree).catch(console.error);
  }, []);

  const allDepartmentNames = useMemo(() => {
    if (!tree) return [];
    const map = new Map<number, string>();
    for (const c of tree.countries) {
      for (const d of c.departments) {
        map.set(d.id, d.name);
      }
    }
    return Array.from(map.entries()).map(([id, name]) => ({ id, name }));
  }, [tree]);

  if (!tree) {
    return <p className="text-sm text-slate-500">Chargement de l’organigramme...</p>;
  }

  const visibleCountries = selectedCountryId
    ? tree.countries.filter((c) => String(c.id) === selectedCountryId)
    : tree.countries;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#123B66] font-display">Organigramme institutionnel</h1>
          <p className="text-sm text-slate-600 mt-0.5">
            Hiérarchie dynamique issue des nominations et affectations validées
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {tree.countries.length > 1 && (
            <div className="w-56">
              <CountrySelector
                mode="representations"
                allowEmpty
                emptyLabel="Tous les pays"
                value={selectedCountryId}
                representations={tree.countries}
                onChange={(val) => setSelectedCountryId(val)}
              />
            </div>
          )}
          <div className="w-52">
            <SubPageSelect
              compact
              value={selectedDeptId}
              onChange={setSelectedDeptId}
              allowEmpty
              emptyLabel="Tous les départements"
              pageTitle="Filtrer l’organigramme par département"
              options={allDepartmentNames.map((d) => ({
                value: String(d.id),
                label: d.name,
              }))}
            />
          </div>
        </div>
      </div>

      {tree.drhList.length > 0 && (
        <div className="bg-white border border-slate-200 rounded-lg p-5">
          <p className="text-xs font-semibold text-[#F28C28]">Administration centrale — Direction RH</p>
          <div className="mt-2 flex flex-wrap gap-4">
            {tree.drhList.map((d) => (
              <div key={d.id} className="border border-[#123B66] rounded-lg px-4 py-3 bg-[#123B66] text-white">
                <p className="text-sm font-bold">
                  {d.first_name} {d.last_name}
                </p>
                <p className="text-xs text-slate-200">
                  {d.job_title || 'DRH'} · <span className="font-mono">{d.member_code}</span>
                </p>
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="space-y-5">
        {visibleCountries.map((c) => {
          const depts = selectedDeptId
            ? c.departments.filter((d) => String(d.id) === selectedDeptId)
            : c.departments;
          return (
            <div key={c.id} className="bg-white border border-slate-200 rounded-lg p-6 space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-200 pb-4">
                <div className="flex items-center gap-2.5">
                  <Network className="w-5 h-5 text-[#123B66]" />
                  <h2 className="text-lg font-bold text-[#123B66] font-display">
                    {c.flag_emoji} {c.name}
                  </h2>
                </div>
                <div className="bg-[#F4F6F8] px-3.5 py-2 rounded-lg text-xs text-slate-700">
                  Président national :{' '}
                  <strong className="text-[#123B66]">
                    {c.president
                      ? `${c.president.first_name} ${c.president.last_name} (${c.president.member_code})`
                      : 'Non nommé'}
                  </strong>
                </div>
              </div>

              {c.coordinators && c.coordinators.length > 0 && (
                <div>
                  <p className="text-xs font-bold text-[#123B66] mb-2">
                    Coordinateurs & Responsables transverses ({c.coordinators.length})
                  </p>
                  <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
                    {c.coordinators.map((coord) => (
                      <div
                        key={coord.nomination_id}
                        className="border border-amber-200 bg-amber-50/40 rounded-lg px-4 py-3 text-xs"
                      >
                        <p className="font-bold text-[#123B66]">
                          {coord.first_name} {coord.last_name}
                        </p>
                        <p className="text-[#F28C28] font-semibold">{coord.function_title}</p>
                        <p className="text-slate-500 mt-0.5">
                          {NOMINATION_CATEGORY_LABELS[coord.nomination_category]}
                          {coord.department_name ? ` · ${coord.department_name}` : ''}
                        </p>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div className="grid md:grid-cols-2 lg:grid-cols-4 gap-4">
                {depts.map((d) => (
                  <div key={d.id} className="border border-slate-200 rounded-lg p-4 bg-[#F4F6F8]/60 space-y-2.5">
                    <h3 className="text-sm font-bold text-[#123B66] font-display border-b border-slate-200 pb-1.5">
                      {d.name}
                    </h3>
                    <div className="text-xs">
                      <p className="text-slate-500 font-semibold">Responsable(s) :</p>
                      {d.heads.length === 0 ? (
                        <p className="text-slate-400">À nommer</p>
                      ) : (
                        d.heads.map((h) => (
                          <div key={h.id} className="mt-0.5">
                            <p className="text-[#F28C28] font-semibold">
                              {h.first_name} {h.last_name}
                            </p>
                            {h.job_title && <p className="text-[11px] text-slate-500">{h.job_title}</p>}
                          </div>
                        ))
                      )}
                    </div>
                    <div className="text-xs pt-1 border-t border-slate-200/70">
                      <p className="text-slate-500 font-semibold tabular-nums">Équipe ({d.members.length}) :</p>
                      {d.members.length === 0 ? (
                        <p className="text-slate-400">Aucun membre affecté</p>
                      ) : (
                        d.members.map((m) => (
                          <p key={m.id} className="text-slate-700 truncate">
                            {m.first_name} {m.last_name}
                            {m.job_title ? ` — ${m.job_title}` : ''}
                          </p>
                        ))
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};

function generateNominationPdf(n: Nomination) {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const ref = n.mission_letter_ref || `LM-IDV-${new Date().getFullYear()}-${String(n.id).padStart(4, '0')}`;

  // Institutional header banner
  doc.setFillColor(18, 59, 102); // #123B66
  doc.rect(0, 0, 210, 30, 'F');
  doc.setFillColor(242, 140, 40); // #F28C28
  doc.rect(0, 30, 210, 2, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(17);
  doc.text('MY GESTION by iDEVENIR', 18, 15);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.text("Organiser aujourd'hui, structurer demain.", 18, 22);

  doc.setFontSize(10);
  doc.text(`Réf. ${ref}`, 192, 15, { align: 'right' });
  doc.text(`Date : ${n.nomination_date || n.created_at.slice(0, 10)}`, 192, 22, { align: 'right' });

  // Title
  doc.setTextColor(18, 59, 102);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(15);
  doc.text('ACTE OFFICIEL DE NOMINATION & LETTRE DE MISSION', 18, 46);

  // Metadata summary box
  doc.setDrawColor(210, 218, 226);
  doc.setFillColor(244, 246, 248);
  doc.rect(18, 53, 174, 44, 'FD');

  doc.setFontSize(10);
  doc.setTextColor(60, 72, 88);
  const rows: [string, string][] = [
    ['Nom & Prénom :', `${n.candidate_name || '—'} (${n.candidate_code || '—'})`],
    ['Catégorie :', NOMINATION_CATEGORY_LABELS[n.nomination_category] || n.nomination_category],
    ['Fonction attribuée :', n.job_title],
    ['Représentation / Pays :', `${n.country_name || '—'}${n.department_name ? ` — Département ${n.department_name}` : ''}`],
    ['Durée du mandat :', n.mandate_duration || 'Indéterminée'],
  ];

  let y = 61;
  for (const [label, val] of rows) {
    doc.setFont('helvetica', 'bold');
    doc.text(label, 23, y);
    doc.setFont('helvetica', 'normal');
    doc.text(val, 72, y);
    y += 7.5;
  }

  // Body content
  let bodyY = 110;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(18, 59, 102);
  doc.text('1. Objet et responsabilités du mandat', 18, bodyY);
  bodyY += 7;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.setTextColor(35, 45, 58);
  const respLines = doc.splitTextToSize(n.responsibilities || n.justification, 174) as string[];
  doc.text(respLines, 18, bodyY);
  bodyY += respLines.length * 5.2 + 8;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(18, 59, 102);
  doc.text('2. Motivation et décision administrative', 18, bodyY);
  bodyY += 7;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.setTextColor(35, 45, 58);
  const justLines = doc.splitTextToSize(
    `${n.justification}\n\nFait pour servir et valoir ce que de droit au sein de l'organisation iDEVENIR.`,
    174
  ) as string[];
  doc.text(justLines, 18, bodyY);

  // Signature footer
  doc.setDrawColor(242, 140, 40);
  doc.line(18, 252, 192, 252);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(18, 59, 102);
  doc.text('La Direction des Ressources Humaines', 18, 260);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(100, 116, 139);
  doc.text('Document officiel généré par MY GESTION by iDEVENIR', 18, 266);

  doc.save(`${ref}.pdf`);
}

// --- 2. NOMINATIONS & MISSION LETTERS ---
export const NominationsView: React.FC<{ currentUser: UserProfile }> = ({ currentUser }) => {
  const [tab, setTab] = useState<'active' | 'history'>('active');
  const [nominations, setNominations] = useState<Nomination[]>([]);
  const [members, setMembers] = useState<UserProfile[]>([]);
  const [countries, setCountries] = useState<Country[]>([]);
  const [departments, setDepartments] = useState<Department[]>([]);
  const [filterCategory, setFilterCategory] = useState('');
  const [filterStatus, setFilterStatus] = useState('');

  // Create modal
  const [showCreate, setShowCreate] = useState(false);
  const [candidateUserId, setCandidateUserId] = useState('');
  const [nominationCategory, setNominationCategory] = useState<NominationCategory>('responsable_departement');
  const [proposedRole, setProposedRole] = useState<UserRole>('responsable_departement');
  const [countryId, setCountryId] = useState(currentUser.country_id ? String(currentUser.country_id) : '');
  const [departmentId, setDepartmentId] = useState('');
  const [jobTitle, setJobTitle] = useState('');
  const [nominationDate, setNominationDate] = useState(new Date().toISOString().slice(0, 10));
  const [mandateDuration, setMandateDuration] = useState('12 mois renouvelable');
  const [responsibilities, setResponsibilities] = useState('');
  const [justification, setJustification] = useState('');

  // Edit modal (DRH)
  const [editingNom, setEditingNom] = useState<Nomination | null>(null);
  const [editCategory, setEditCategory] = useState<NominationCategory>('responsable_departement');
  const [editRole, setEditRole] = useState<UserRole>('responsable_departement');
  const [editCountryId, setEditCountryId] = useState('');
  const [editDeptId, setEditDeptId] = useState('');
  const [editJobTitle, setEditJobTitle] = useState('');
  const [editNomDate, setEditNomDate] = useState('');
  const [editMandate, setEditMandate] = useState('');
  const [editResp, setEditResp] = useState('');
  const [editJustif, setEditJustif] = useState('');

  // Revoke modal (DRH)
  const [revokingNom, setRevokingNom] = useState<Nomination | null>(null);
  const [revokeReason, setRevokeReason] = useState('');

  const [selectedLetter, setSelectedLetter] = useState<Nomination | null>(null);
  const [whatsappModal, setWhatsappModal] = useState<{
    invitationId: number;
    invitationCode: string;
    expiresAt: string;
    activationUrl: string;
    vercelActivationUrl?: string;
    whatsappUrl: string;
    candidateName: string;
    candidatePhone: string;
  } | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const isDrh = currentUser.role === 'drh';
  const canPropose = isDrh || currentUser.role === 'president_national';

  const load = async () => {
    try {
      const qs = new URLSearchParams();
      if (filterCategory) qs.set('category', filterCategory);
      if (filterStatus) qs.set('status', filterStatus);

      const [nRes, cRes, dRes] = await Promise.all([
        apiFetch<{ nominations: Nomination[] }>(`/api/nominations?${qs.toString()}`),
        apiFetch<{ countries: Country[] }>('/api/countries'),
        apiFetch<{ departments: Department[] }>('/api/departments'),
      ]);
      setNominations(nRes.nominations);
      setCountries(cRes.countries);
      setDepartments(dRes.departments);
      if (!countryId && cRes.countries.length > 0) setCountryId(String(cRes.countries[0].id));

      if (canPropose) {
        const mRes = await apiFetch<{ members: UserProfile[] }>('/api/members?status=active');
        setMembers(mRes.members);
        if (mRes.members.length > 0 && !candidateUserId) setCandidateUserId(String(mRes.members[0].id));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur de chargement.');
    }
  };

  useEffect(() => {
    void load();
  }, [filterCategory, filterStatus]);

  const handleCategoryChange = (cat: NominationCategory) => {
    setNominationCategory(cat);
    if (cat === 'president_national') setProposedRole('president_national');
    else if (cat === 'responsable_departement') setProposedRole('responsable_departement');
    else setProposedRole('membre');
  };

  const handlePropose = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setFeedback(null);
    try {
      await apiFetch('/api/nominations', {
        method: 'POST',
        body: JSON.stringify({
          candidateUserId: Number(candidateUserId),
          nominationCategory,
          proposedRole,
          countryId: Number(countryId),
          departmentId: departmentId ? Number(departmentId) : null,
          jobTitle,
          nominationDate,
          mandateDuration,
          responsibilities,
          justification,
        }),
      });
      setShowCreate(false);
      setJobTitle('');
      setResponsibilities('');
      setJustification('');
      setFeedback('Proposition de nomination enregistrée et transmise à la DRH.');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Impossible de soumettre la nomination.');
    }
  };

  const openEditModal = (n: Nomination) => {
    setEditingNom(n);
    setEditCategory(n.nomination_category || 'responsable_departement');
    setEditRole(n.proposed_role);
    setEditCountryId(String(n.country_id));
    setEditDeptId(n.department_id ? String(n.department_id) : '');
    setEditJobTitle(n.job_title);
    setEditNomDate(n.nomination_date || n.created_at.slice(0, 10));
    setEditMandate(n.mandate_duration || '12 mois renouvelable');
    setEditResp(n.responsibilities || n.justification);
    setEditJustif(n.justification);
  };

  const handleEditSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingNom) return;
    setError(null);
    try {
      await apiFetch(`/api/nominations/${editingNom.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          nominationCategory: editCategory,
          proposedRole: editRole,
          countryId: Number(editCountryId),
          departmentId: editDeptId ? Number(editDeptId) : null,
          jobTitle: editJobTitle,
          nominationDate: editNomDate,
          mandateDuration: editMandate,
          responsibilities: editResp,
          justification: editJustif,
        }),
      });
      setEditingNom(null);
      setFeedback('Nomination et responsabilités mises à jour.');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Modification impossible.');
    }
  };

  const handleReview = async (id: number, decision: 'validee' | 'refusee') => {
    setError(null);
    try {
      const res = await apiFetch<{
        message: string;
        invitationId?: number;
        invitationCode?: string;
        expiresAt?: string;
        activationUrl?: string;
        vercelActivationUrl?: string;
        whatsappUrl?: string;
        candidateName?: string;
        candidatePhone?: string;
      }>(`/api/nominations/${id}/review`, {
        method: 'PATCH',
        body: JSON.stringify({ decision, origin: window.location.origin }),
      });
      setFeedback(res.message || (decision === 'validee' ? 'Nomination validée et lettre de mission émise.' : 'Nomination refusée.'));
      if (decision === 'validee' && res.whatsappUrl && res.invitationId) {
        setWhatsappModal({
          invitationId: res.invitationId,
          invitationCode: res.invitationCode || '',
          expiresAt: res.expiresAt || '',
          activationUrl: res.activationUrl || '',
          vercelActivationUrl: res.vercelActivationUrl,
          whatsappUrl: res.whatsappUrl,
          candidateName: res.candidateName || '',
          candidatePhone: res.candidatePhone || '',
        });
      }
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur lors de la validation.');
    }
  };

  const handleResendInvitation = async (invitationId: number) => {
    setError(null);
    try {
      const res = await apiFetch<{
        invitationId: number;
        invitationCode: string;
        expiresAt: string;
        activationUrl: string;
        vercelActivationUrl?: string;
        whatsappUrl: string;
        name: string;
        phone: string;
      }>(`/api/invitations/${invitationId}/resend`, {
        method: 'POST',
        body: JSON.stringify({ origin: window.location.origin }),
      });
      setWhatsappModal({
        invitationId: res.invitationId,
        invitationCode: res.invitationCode,
        expiresAt: res.expiresAt,
        activationUrl: res.activationUrl,
        vercelActivationUrl: res.vercelActivationUrl,
        whatsappUrl: res.whatsappUrl,
        candidateName: res.name,
        candidatePhone: res.phone,
      });
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Impossible de préparer le lien WhatsApp.');
    }
  };

  const handleMarkWhatsAppSent = async (invitationId: number) => {
    try {
      await apiFetch(`/api/invitations/${invitationId}/whatsapp-sent`, { method: 'POST' });
      setFeedback('Envoi WhatsApp confirmé.');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Impossible de mettre à jour le statut.');
    }
  };

  const handleRevokeSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!revokingNom) return;
    setError(null);
    try {
      await apiFetch(`/api/nominations/${revokingNom.id}/revoke`, {
        method: 'PATCH',
        body: JSON.stringify({ reason: revokeReason }),
      });
      setRevokingNom(null);
      setRevokeReason('');
      setFeedback('Nomination révoquée et historique mis à jour.');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Révocation impossible.');
    }
  };

  const activeNominations = nominations.filter((n) => n.status === 'proposee' || n.status === 'validee');

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 no-print">
        <div>
          <h1 className="text-2xl font-bold text-[#123B66] font-display">Nominations & Lettres de mission</h1>
          <p className="text-sm text-slate-600 mt-0.5">
            Présidents nationaux, responsables départementaux, coordinateurs, validation DRH et lettres PDF
          </p>
        </div>
        {canPropose && (
          <button
            type="button"
            onClick={() => setShowCreate(true)}
            className="inline-flex items-center gap-2 px-4 py-2 bg-[#123B66] hover:bg-[#0D2C4D] text-white text-xs font-semibold rounded-lg cursor-pointer self-start"
          >
            <Plus className="w-4 h-4" />
            Proposer une nomination
          </button>
        )}
      </div>

      {error && <div className="p-3 bg-rose-50 border border-rose-200 rounded-lg text-rose-800 text-sm">{error}</div>}
      {feedback && (
        <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-lg text-emerald-800 text-sm">{feedback}</div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3 no-print">
        <div className="inline-flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg">
          <button
            type="button"
            onClick={() => setTab('active')}
            className={`px-3.5 py-1.5 text-xs font-semibold rounded-md cursor-pointer ${
              tab === 'active' ? 'bg-white text-[#123B66] shadow-sm' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            En cours & Validées ({activeNominations.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('history')}
            className={`px-3.5 py-1.5 text-xs font-semibold rounded-md cursor-pointer ${
              tab === 'history' ? 'bg-white text-[#123B66] shadow-sm' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Historique complet ({nominations.length})
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="w-52">
            <SubPageSelect
              compact
              value={filterCategory}
              onChange={setFilterCategory}
              allowEmpty
              emptyLabel="Toutes les catégories"
              pageTitle="Filtrer par catégorie de nomination"
              searchable={false}
              columns={1}
              options={[
                { value: 'president_national', label: 'Président national' },
                { value: 'responsable_departement', label: 'Responsable de département' },
                { value: 'coordinateur', label: 'Coordinateur' },
                { value: 'autre_responsable', label: 'Autre responsable' },
              ]}
            />
          </div>
          {tab === 'history' && (
            <div className="w-44">
              <SubPageSelect
                compact
                value={filterStatus}
                onChange={setFilterStatus}
                allowEmpty
                emptyLabel="Tous les statuts"
                pageTitle="Filtrer par statut"
                searchable={false}
                columns={1}
                options={[
                  { value: 'proposee', label: 'En attente DRH' },
                  { value: 'validee', label: 'Validée' },
                  { value: 'refusee', label: 'Refusée' },
                  { value: 'revoquee', label: 'Révoquée' },
                ]}
              />
            </div>
          )}
        </div>
      </div>

      {tab === 'active' && (
        <div className="space-y-4 no-print">
          {activeNominations.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-lg p-8 text-center text-sm text-slate-500">
              <Award className="w-7 h-7 text-slate-400 mx-auto mb-2" />
              Aucune nomination active ou en attente.
            </div>
          ) : (
            activeNominations.map((n) => (
              <div key={n.id} className="bg-white border border-slate-200 rounded-lg p-5 space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2">
                  <div>
                    <p className="text-xs text-slate-500">
                      <span className="font-mono">{n.candidate_code}</span> ·{' '}
                      <strong className="text-[#F28C28]">
                        {NOMINATION_CATEGORY_LABELS[n.nomination_category] || n.nomination_category}
                      </strong>{' '}
                      · {n.country_name} {n.department_name ? `· ${n.department_name}` : ''}
                    </p>
                    <h3 className="text-base font-bold text-[#123B66] font-display mt-0.5">
                      {n.candidate_name} — {n.job_title}
                    </h3>
                    <p className="text-xs text-slate-600 tabular-nums">
                      Date : {n.nomination_date || n.created_at.slice(0, 10)} · Mandat :{' '}
                      {n.mandate_duration || 'Indéterminée'} · Proposée par {n.proposed_by_name}
                    </p>
                  </div>
                  <span
                    className={`text-xs font-semibold shrink-0 ${
                      n.status === 'validee' ? 'text-emerald-700' : 'text-[#F28C28]'
                    }`}
                  >
                    {n.status === 'validee' ? `Validée (${n.mission_letter_ref})` : NOMINATION_STATUS_LABELS[n.status]}
                  </span>
                </div>

                <div className="grid md:grid-cols-2 gap-3 text-xs">
                  <div className="bg-[#F4F6F8] p-3 rounded-lg">
                    <p className="font-semibold text-slate-500 mb-1">Responsabilités</p>
                    <p className="text-slate-700">{n.responsibilities || n.justification}</p>
                  </div>
                  <div className="bg-[#F4F6F8] p-3 rounded-lg">
                    <p className="font-semibold text-slate-500 mb-1">Justification</p>
                    <p className="text-slate-700">{n.justification}</p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100">
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    {n.status === 'validee' && n.invitation_status && (
                      <span
                        className={`px-2.5 py-1 rounded-md font-semibold ${
                          n.invitation_status === 'activated'
                            ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                            : n.invitation_status === 'sent'
                              ? 'bg-blue-50 text-blue-700 border border-blue-200'
                              : n.invitation_status === 'expired' || n.invitation_status === 'revoked'
                                ? 'bg-rose-50 text-rose-700 border border-rose-200'
                                : 'bg-amber-50 text-amber-800 border border-amber-200'
                        }`}
                      >
                        {INVITATION_STATUS_LABELS[n.invitation_status]}
                        {n.invitation_code ? ` · ${n.invitation_code}` : ''}
                      </span>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center justify-end gap-2">
                    {isDrh && n.status === 'validee' && n.invitation_id && n.invitation_status !== 'activated' && (
                      <button
                        type="button"
                        onClick={() => void handleResendInvitation(n.invitation_id!)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg cursor-pointer"
                      >
                        <Send className="w-3.5 h-3.5" />
                        Envoyer sur WhatsApp
                      </button>
                    )}
                    {n.status === 'validee' && n.mission_letter_body && (
                      <>
                        <button
                          type="button"
                          onClick={() => generateNominationPdf(n)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-[#123B66] text-white rounded-lg cursor-pointer"
                        >
                          <Download className="w-3.5 h-3.5" />
                          Télécharger lettre PDF
                        </button>
                        <button
                          type="button"
                          onClick={() => setSelectedLetter(n)}
                          className="px-3 py-1.5 text-xs font-semibold border border-[#123B66] text-[#123B66] rounded-lg cursor-pointer"
                        >
                          Aperçu lettre
                        </button>
                      </>
                    )}
                    {isDrh && (
                      <button
                        type="button"
                        onClick={() => openEditModal(n)}
                        className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold border border-slate-300 text-slate-700 rounded-lg hover:border-[#123B66] cursor-pointer"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                        Modifier
                      </button>
                    )}
                    {isDrh && n.status === 'validee' && (
                      <button
                        type="button"
                        onClick={() => setRevokingNom(n)}
                        className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold border border-rose-300 text-rose-700 rounded-lg hover:bg-rose-50 cursor-pointer"
                      >
                        <ShieldOff className="w-3.5 h-3.5" />
                        Révoquer
                      </button>
                    )}
                    {isDrh && n.status === 'proposee' && (
                      <>
                        <button
                          type="button"
                          onClick={() => handleReview(n.id, 'validee')}
                          className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold bg-emerald-700 text-white rounded-lg cursor-pointer"
                        >
                          <Check className="w-3.5 h-3.5" />
                          Valider & Émettre lettre
                        </button>
                        <button
                          type="button"
                          onClick={() => handleReview(n.id, 'refusee')}
                          className="px-3 py-1.5 text-xs font-semibold bg-rose-700 text-white rounded-lg cursor-pointer"
                        >
                          Refuser
                        </button>
                      </>
                    )}
                  </div>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {tab === 'history' && (
        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden no-print">
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-[#F4F6F8] text-slate-500 text-left">
                <tr>
                  <th className="px-4 py-3 font-semibold">Date</th>
                  <th className="px-4 py-3 font-semibold">Nommé(e)</th>
                  <th className="px-4 py-3 font-semibold">Catégorie & Fonction</th>
                  <th className="px-4 py-3 font-semibold">Périmètre</th>
                  <th className="px-4 py-3 font-semibold">Mandat</th>
                  <th className="px-4 py-3 font-semibold">Statut</th>
                  <th className="px-4 py-3 font-semibold text-right">Document</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {nominations.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-4 py-8 text-center text-slate-500">
                      Aucune nomination dans l’historique.
                    </td>
                  </tr>
                ) : (
                  nominations.map((n) => (
                    <tr key={n.id} className="hover:bg-slate-50">
                      <td className="px-4 py-3 font-mono tabular-nums text-slate-500 whitespace-nowrap">
                        {n.nomination_date || n.created_at.slice(0, 10)}
                      </td>
                      <td className="px-4 py-3">
                        <p className="font-semibold text-slate-900">{n.candidate_name}</p>
                        <p className="font-mono text-slate-500">{n.candidate_code}</p>
                      </td>
                      <td className="px-4 py-3">
                        <p className="font-semibold text-[#123B66]">{n.job_title}</p>
                        <p className="text-slate-500">
                          {NOMINATION_CATEGORY_LABELS[n.nomination_category] || n.nomination_category}
                        </p>
                      </td>
                      <td className="px-4 py-3 text-slate-700">
                        {n.country_name}
                        {n.department_name ? ` · ${n.department_name}` : ''}
                      </td>
                      <td className="px-4 py-3 text-slate-600">{n.mandate_duration || '—'}</td>
                      <td className="px-4 py-3">
                        <p
                          className={`font-semibold ${
                            n.status === 'validee'
                              ? 'text-emerald-700'
                              : n.status === 'refusee' || n.status === 'revoquee'
                                ? 'text-rose-700'
                                : 'text-[#F28C28]'
                          }`}
                        >
                          {NOMINATION_STATUS_LABELS[n.status]}
                        </p>
                        {n.status === 'revoquee' && n.revoked_reason && (
                          <p className="text-[11px] text-rose-600">{n.revoked_reason}</p>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right">
                        {n.mission_letter_body && (
                          <button
                            type="button"
                            onClick={() => generateNominationPdf(n)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 border border-[#123B66] text-[#123B66] rounded-md font-semibold cursor-pointer"
                          >
                            <Download className="w-3 h-3" />
                            PDF
                          </button>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* PREVIEW LETTER MODAL */}
      {selectedLetter && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-2xl p-8 shadow-xl space-y-6">
            <div className="flex items-center justify-between border-b border-slate-200 pb-4">
              <img src={LOGO_PATH} alt="MY GESTION by iDEVENIR" className="h-12 object-contain" />
              <div className="flex items-center gap-2 no-print">
                <button
                  type="button"
                  onClick={() => generateNominationPdf(selectedLetter)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-[#F28C28] text-white rounded-lg cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  Télécharger PDF
                </button>
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-[#123B66] text-white rounded-lg cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5" />
                  Imprimer
                </button>
                <button type="button" onClick={() => setSelectedLetter(null)} className="text-slate-400 cursor-pointer p-1">
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>
            <div className="whitespace-pre-line text-sm text-slate-800 leading-relaxed font-serif">
              {selectedLetter.mission_letter_body}
            </div>
          </div>
        </div>
      )}

      {/* CREATE NOMINATION MODAL */}
      {showCreate && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-lg p-6 shadow-xl my-8">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-lg font-bold text-[#123B66] font-display">Proposer une nomination</h2>
              <button type="button" onClick={() => setShowCreate(false)} className="text-slate-400 cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handlePropose} className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Membre pressenti</label>
                <SubPageSelect
                  required
                  value={candidateUserId}
                  onChange={setCandidateUserId}
                  placeholder="Sélectionner un membre..."
                  pageTitle="Sélectionner le membre à nommer"
                  searchPlaceholder="Rechercher par nom, matricule ou pays..."
                  options={members.map((m) => ({
                    value: String(m.id),
                    label: `${m.first_name} ${m.last_name}`,
                    subtitle: `${m.country_name || 'Global'} · ${m.job_title || ROLE_LABELS[m.role]}`,
                    badge: m.member_code,
                  }))}
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Catégorie</label>
                  <SubPageSelect
                    value={nominationCategory}
                    onChange={(val) => handleCategoryChange(val as NominationCategory)}
                    pageTitle="Sélectionner la catégorie de nomination"
                    searchable={false}
                    columns={1}
                    options={[
                      ...(isDrh ? [{ value: 'president_national', label: 'Président national' }] : []),
                      { value: 'responsable_departement', label: 'Responsable de département' },
                      { value: 'coordinateur', label: 'Coordinateur' },
                      { value: 'autre_responsable', label: 'Autre responsable' },
                    ]}
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Département</label>
                  <SubPageSelect
                    value={departmentId}
                    onChange={setDepartmentId}
                    allowEmpty
                    emptyLabel="Sans département"
                    pageTitle="Sélectionner un département"
                    options={departments.map((d) => ({
                      value: String(d.id),
                      label: d.name,
                      subtitle: d.description,
                    }))}
                  />
                </div>
              </div>
              {isDrh && (
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Pays / Représentation</label>
                  <CountrySelector
                    mode="representations"
                    required
                    value={countryId}
                    representations={countries}
                    onChange={(val) => setCountryId(val)}
                    placeholder="Sélectionner une représentation..."
                  />
                </div>
              )}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Date de nomination</label>
                  <input
                    type="date"
                    required
                    value={nominationDate}
                    onChange={(e) => setNominationDate(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Durée du mandat</label>
                  <input
                    type="text"
                    required
                    value={mandateDuration}
                    onChange={(e) => setMandateDuration(e.target.value)}
                    placeholder="Ex: 12 mois renouvelable"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Intitulé de la fonction</label>
                <input
                  type="text"
                  required
                  placeholder="Ex: Coordinateur Projets Jeunesse"
                  value={jobTitle}
                  onChange={(e) => setJobTitle(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Description des responsabilités</label>
                <textarea
                  rows={2}
                  required
                  placeholder="Périmètre, livrables et responsabilités..."
                  value={responsibilities}
                  onChange={(e) => setResponsibilities(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Justification de la proposition</label>
                <textarea
                  rows={2}
                  required
                  placeholder="Motifs et aptitudes du candidat..."
                  value={justification}
                  onChange={(e) => setJustification(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <button
                type="submit"
                className="w-full py-2.5 bg-[#123B66] text-white text-sm font-semibold rounded-lg cursor-pointer"
              >
                Soumettre la nomination
              </button>
            </form>
          </div>
        </div>
      )}

      {/* EDIT NOMINATION MODAL (DRH) */}
      {editingNom && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-lg p-6 shadow-xl my-8">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-lg font-bold text-[#123B66] font-display">
                Modifier la nomination — {editingNom.candidate_name}
              </h2>
              <button type="button" onClick={() => setEditingNom(null)} className="text-slate-400 cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleEditSubmit} className="space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Catégorie</label>
                  <SubPageSelect
                    value={editCategory}
                    onChange={(val) => setEditCategory(val as NominationCategory)}
                    pageTitle="Sélectionner la catégorie"
                    searchable={false}
                    columns={1}
                    options={[
                      { value: 'president_national', label: 'Président national' },
                      { value: 'responsable_departement', label: 'Responsable de département' },
                      { value: 'coordinateur', label: 'Coordinateur' },
                      { value: 'autre_responsable', label: 'Autre responsable' },
                    ]}
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Rôle système</label>
                  <SubPageSelect
                    value={editRole}
                    onChange={(val) => setEditRole(val as UserRole)}
                    pageTitle="Sélectionner le rôle système"
                    searchable={false}
                    columns={1}
                    options={[
                      { value: 'president_national', label: 'Président national' },
                      { value: 'responsable_departement', label: 'Responsable de département' },
                      { value: 'membre', label: 'Membre' },
                    ]}
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Pays</label>
                  <CountrySelector
                    mode="representations"
                    required
                    value={editCountryId}
                    representations={countries}
                    onChange={(val) => setEditCountryId(val)}
                    placeholder="Sélectionner une représentation..."
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Département</label>
                  <SubPageSelect
                    value={editDeptId}
                    onChange={setEditDeptId}
                    allowEmpty
                    emptyLabel="Sans département"
                    pageTitle="Sélectionner un département"
                    options={departments.map((d) => ({
                      value: String(d.id),
                      label: d.name,
                      subtitle: d.description,
                    }))}
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Date de nomination</label>
                  <input
                    type="date"
                    value={editNomDate}
                    onChange={(e) => setEditNomDate(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Durée du mandat</label>
                  <input
                    type="text"
                    value={editMandate}
                    onChange={(e) => setEditMandate(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Intitulé de la fonction</label>
                <input
                  type="text"
                  required
                  value={editJobTitle}
                  onChange={(e) => setEditJobTitle(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Responsabilités</label>
                <textarea
                  rows={2}
                  required
                  value={editResp}
                  onChange={(e) => setEditResp(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Justification</label>
                <textarea
                  rows={2}
                  required
                  value={editJustif}
                  onChange={(e) => setEditJustif(e.target.value)}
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

      {/* REVOKE NOMINATION MODAL (DRH) */}
      {revokingNom && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-md p-6 shadow-xl space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold text-rose-700 font-display">Révoquer la nomination</h2>
              <button type="button" onClick={() => setRevokingNom(null)} className="text-slate-400 cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>
            <p className="text-sm text-slate-700">
              Confirmez-vous la révocation du mandat de <strong>{revokingNom.candidate_name}</strong> au poste de{' '}
              <strong>{revokingNom.job_title}</strong> ?
            </p>
            <form onSubmit={handleRevokeSubmit} className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Motif de la révocation</label>
                <textarea
                  rows={3}
                  required
                  value={revokeReason}
                  onChange={(e) => setRevokeReason(e.target.value)}
                  placeholder="Précisez le motif administratif..."
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div className="flex items-center justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setRevokingNom(null)}
                  className="px-4 py-2 text-xs font-semibold border border-slate-300 rounded-lg cursor-pointer"
                >
                  Annuler
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 text-xs font-semibold bg-rose-700 text-white rounded-lg cursor-pointer"
                >
                  Confirmer la révocation
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      {/* WHATSAPP INVITATION MODAL (NOMINATION VALIDATED) */}
      {whatsappModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-md p-6 shadow-xl space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-xs font-semibold text-emerald-700">Nomination validée par la DRH</p>
                <h3 className="text-lg font-bold text-[#123B66] font-display">Invitation d’activation WhatsApp</h3>
              </div>
              <button
                type="button"
                onClick={() => setWhatsappModal(null)}
                className="text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <p className="text-sm text-slate-600">
              Un lien d’activation unique (valable jusqu’au{' '}
              <strong>{whatsappModal.expiresAt ? whatsappModal.expiresAt.slice(0, 10) : '—'}</strong>) a été généré
              pour <strong>{whatsappModal.candidateName}</strong> ({whatsappModal.candidatePhone}) — Réf.{' '}
              <span className="font-mono font-bold text-[#123B66]">{whatsappModal.invitationCode}</span>.
            </p>
            <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg text-xs font-mono text-slate-700 break-all">
              {whatsappModal.activationUrl}
            </div>
            {whatsappModal.vercelActivationUrl &&
              whatsappModal.vercelActivationUrl !== whatsappModal.activationUrl && (
                <div className="p-3 bg-sky-50 border border-sky-200 rounded-lg space-y-1">
                  <p className="text-[11px] font-semibold text-[#123B66]">
                    Lien officiel Vercel (accompagné dans le message WhatsApp) :
                  </p>
                  <p className="text-xs font-mono text-slate-700 break-all">
                    {whatsappModal.vercelActivationUrl}
                  </p>
                </div>
              )}
            <p className="text-[11px] text-slate-500">
              Aucun mot de passe n’est inclus dans le message. Cliquez ci-dessous pour ouvrir WhatsApp et envoyer le lien manuellement.
            </p>
            <div className="flex flex-col gap-2 pt-1">
              <a
                href={whatsappModal.whatsappUrl}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => void handleMarkWhatsAppSent(whatsappModal.invitationId)}
                className="w-full py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold rounded-lg flex items-center justify-center gap-2 shadow-sm"
              >
                <Send className="w-4 h-4" />
                Envoyer sur WhatsApp
              </a>
              <button
                type="button"
                onClick={() => {
                  void handleMarkWhatsAppSent(whatsappModal.invitationId);
                  setWhatsappModal(null);
                }}
                className="w-full py-2 border border-emerald-300 text-emerald-800 text-xs font-semibold rounded-lg hover:bg-emerald-50 cursor-pointer"
              >
                Confirmer l’envoi manuel
              </button>
              <button
                type="button"
                onClick={() => setWhatsappModal(null)}
                className="w-full py-2 bg-white border border-slate-300 text-slate-700 text-xs font-semibold rounded-lg hover:bg-slate-50 cursor-pointer"
              >
                Fermer
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

// --- 3. AUDIT LOGS ---
export const AuditLogsView: React.FC = () => {
  const [logs, setLogs] = useState<AuditLog[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    apiFetch<{ logs: AuditLog[] }>('/api/audit-logs')
      .then((res) => setLogs(res.logs))
      .catch((err) => setError(err instanceof Error ? err.message : 'Accès refusé.'));
  }, []);

  if (error) {
    return <div className="p-4 bg-rose-50 border border-rose-200 rounded-lg text-rose-800 text-sm">{error}</div>;
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-[#123B66] font-display">Historique des activités</h1>
        <p className="text-sm text-slate-600 mt-0.5">Journal d’audit immuable des opérations administratives</p>
      </div>

      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <table className="w-full text-xs">
          <thead className="bg-[#F4F6F8] text-slate-500 text-left">
            <tr>
              <th className="px-4 py-3 font-semibold">Date UTC</th>
              <th className="px-4 py-3 font-semibold">Acteur</th>
              <th className="px-4 py-3 font-semibold">Action</th>
              <th className="px-4 py-3 font-semibold">Détails</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {logs.length === 0 ? (
              <tr>
                <td colSpan={4} className="px-4 py-8 text-center text-slate-500">
                  <History className="w-6 h-6 text-slate-400 mx-auto mb-1" />
                  Aucune trace enregistrée.
                </td>
              </tr>
            ) : (
              logs.map((l) => (
                <tr key={l.id}>
                  <td className="px-4 py-2.5 font-mono tabular-nums text-slate-500 whitespace-nowrap">{l.created_at}</td>
                  <td className="px-4 py-2.5 font-medium text-slate-800">{l.actor_name || 'Système'}</td>
                  <td className="px-4 py-2.5 font-mono text-[#123B66]">{l.action}</td>
                  <td className="px-4 py-2.5 text-slate-700">{l.details}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
};

// --- 4. SETTINGS & SECURITY ---
export const SettingsView: React.FC<{
  currentUser: UserProfile;
  onProfileUpdated: (user: UserProfile) => void;
}> = ({ currentUser, onProfileUpdated }) => {
  const [firstName, setFirstName] = useState(currentUser.first_name);
  const [lastName, setLastName] = useState(currentUser.last_name);
  const [phone, setPhone] = useState(currentUser.phone);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [sessions, setSessions] = useState<SessionInfo[]>([]);
  const [pushStatus, setPushStatus] = useState<PushStatusPayload | null>(null);
  const [pushBusy, setPushBusy] = useState(false);
  const [copiedToken, setCopiedToken] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [supabaseStatus, setSupabaseStatus] = useState<{
    url: string;
    authReachable: boolean;
    serviceRoleConfigured: boolean;
    profilesTableReady: boolean;
    invitationsTableReady: boolean;
    communityMessagesTableReady?: boolean;
    storage: { connected: boolean; bucketExists: boolean; message: string };
    message: string;
  } | null>(null);
  const [supabaseSql, setSupabaseSql] = useState<string | null>(null);
  const [showSupabaseSql, setShowSupabaseSql] = useState(false);
  const [copiedSql, setCopiedSql] = useState(false);

  const loadSessions = async () => {
    const res = await apiFetch<{ sessions: SessionInfo[] }>('/api/auth/sessions');
    setSessions(res.sessions);
  };

  const loadPushStatus = async () => {
    try {
      const res = await apiFetch<PushStatusPayload>('/api/push/status');
      setPushStatus(res);
    } catch {
      // ignore if unavailable
    }
  };

  const loadSupabaseStatus = async () => {
    if (currentUser.role !== 'drh') return;
    try {
      const res = await apiFetch<{ status: NonNullable<typeof supabaseStatus> }>('/api/admin/supabase/status');
      setSupabaseStatus(res.status);
    } catch {
      // ignore
    }
  };

  const toggleSupabaseSql = async () => {
    if (showSupabaseSql) {
      setShowSupabaseSql(false);
      return;
    }
    if (!supabaseSql) {
      try {
        const res = await apiFetch<{ sql: string }>('/api/admin/supabase/schema-sql');
        setSupabaseSql(res.sql);
      } catch {
        setError('Impossible de charger le script SQL Supabase.');
        return;
      }
    }
    setShowSupabaseSql(true);
  };

  const copySql = async () => {
    if (!supabaseSql) return;
    try {
      await navigator.clipboard.writeText(supabaseSql);
      setCopiedSql(true);
      setTimeout(() => setCopiedSql(false), 2000);
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    void loadSessions();
    void loadPushStatus();
    void loadSupabaseStatus();
  }, []);

  const handleEnablePush = async () => {
    setPushBusy(true);
    setError(null);
    setMessage(null);
    try {
      await enableFirebasePushNotifications();
      await loadPushStatus();
      setMessage('Notifications push Firebase activées pour ce navigateur.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Activation des notifications impossible.');
    } finally {
      setPushBusy(false);
    }
  };

  const handleDisablePush = async () => {
    setPushBusy(true);
    setError(null);
    setMessage(null);
    try {
      await disableFirebasePushNotifications();
      await loadPushStatus();
      setMessage('Notifications push désactivées sur ce compte.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Désactivation impossible.');
    } finally {
      setPushBusy(false);
    }
  };

  const handleTestPush = async () => {
    setPushBusy(true);
    setError(null);
    setMessage(null);
    try {
      const res = await apiFetch<{ message: string }>('/api/push/test', { method: 'POST' });
      setMessage(res.message);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur lors du test.');
    } finally {
      setPushBusy(false);
    }
  };

  const copyToken = async (token: string) => {
    try {
      await navigator.clipboard.writeText(token);
      setCopiedToken(true);
      setTimeout(() => setCopiedToken(false), 2000);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setMessage(null);
    try {
      const res = await apiFetch<{ user: UserProfile }>('/api/auth/profile', {
        method: 'PATCH',
        body: JSON.stringify({ firstName, lastName, phone }),
      });
      onProfileUpdated(res.user);
      setMessage('Informations personnelles mises à jour.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur.');
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setMessage(null);
    try {
      const res = await apiFetch<{ message: string }>('/api/auth/change-password', {
        method: 'POST',
        body: JSON.stringify({ currentPassword, newPassword, confirmPassword }),
      });
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setMessage(res.message);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur.');
    }
  };

  const revokeSession = async (id: number) => {
    await apiFetch(`/api/auth/sessions/${id}`, { method: 'DELETE' });
    await loadSessions();
  };

  return (
    <div className="space-y-6 max-w-4xl">
      <div>
        <h1 className="text-2xl font-bold text-[#123B66] font-display">Paramètres & Sécurité</h1>
        <p className="text-sm text-slate-600 mt-0.5">
          Profil personnel, identifiants et gestion des sessions actives
        </p>
      </div>

      {error && <div className="p-3 bg-rose-50 border border-rose-200 rounded-lg text-rose-800 text-sm">{error}</div>}
      {message && (
        <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-lg text-emerald-800 text-sm">{message}</div>
      )}

      <div className="grid md:grid-cols-2 gap-6">
        <form onSubmit={handleSaveProfile} className="bg-white border border-slate-200 rounded-lg p-5 space-y-3.5">
          <div className="flex items-center gap-2 text-[#123B66] font-bold text-sm font-display">
            <Shield className="w-4 h-4 text-[#F28C28]" />
            Profil administratif ({currentUser.member_code})
          </div>
          <p className="text-xs text-slate-500">
            Rôle : <strong>{ROLE_LABELS[currentUser.role]}</strong> · Pays : {currentUser.country_name || '—'} ·
            Département : {currentUser.department_name || '—'}
          </p>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Prénom</label>
              <input
                type="text"
                required
                value={firstName}
                onChange={(e) => setFirstName(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Nom</label>
              <input
                type="text"
                required
                value={lastName}
                onChange={(e) => setLastName(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Téléphone</label>
            <input
              type="tel"
              required
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>
          <button
            type="submit"
            className="px-4 py-2 bg-[#123B66] text-white text-xs font-semibold rounded-lg cursor-pointer"
          >
            Mettre à jour le profil
          </button>
        </form>

        <form onSubmit={handleChangePassword} className="bg-white border border-slate-200 rounded-lg p-5 space-y-3.5">
          <div className="flex items-center gap-2 text-[#123B66] font-bold text-sm font-display">
            <KeyRound className="w-4 h-4 text-[#F28C28]" />
            Modifier mon mot de passe
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Mot de passe actuel</label>
            <input
              type="password"
              required
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Nouveau mot de passe (8+ car.)</label>
            <input
              type="password"
              required
              minLength={8}
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Confirmation</label>
            <input
              type="password"
              required
              minLength={8}
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>
          <button
            type="submit"
            className="px-4 py-2 bg-[#123B66] text-white text-xs font-semibold rounded-lg cursor-pointer"
          >
            Changer le mot de passe
          </button>
        </form>
      </div>

      {/* FIREBASE CLOUD MESSAGING PUSH PANEL */}
      <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2 text-[#123B66] font-bold text-sm font-display">
              <Bell className="w-4 h-4 text-[#F28C28]" />
              Notifications Push Firebase (FCM)
            </div>
            <p className="text-xs text-slate-600 mt-0.5">
              Recevez les alertes critiques, échéances et validations en temps réel sur cet appareil.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={pushBusy || !pushStatus?.enabled}
              onClick={handleEnablePush}
              className="px-3.5 py-2 bg-[#123B66] hover:bg-[#0D2C4D] disabled:opacity-50 text-white text-xs font-semibold rounded-lg cursor-pointer"
            >
              {pushStatus && pushStatus.subscriptionsCount > 0 ? 'Actualiser cet appareil' : 'Activer les notifications push'}
            </button>
            <button
              type="button"
              disabled={pushBusy}
              onClick={handleTestPush}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#F28C28] hover:bg-[#DC7A19] disabled:opacity-50 text-white text-xs font-semibold rounded-lg cursor-pointer"
            >
              <Send className="w-3.5 h-3.5" />
              Tester
            </button>
            {pushStatus && pushStatus.subscriptionsCount > 0 && (
              <button
                type="button"
                disabled={pushBusy}
                onClick={handleDisablePush}
                className="px-3 py-2 border border-slate-300 text-slate-700 hover:border-rose-300 hover:text-rose-700 text-xs font-semibold rounded-lg cursor-pointer"
              >
                Désactiver
              </button>
            )}
          </div>
        </div>

        <div className="grid sm:grid-cols-3 gap-3 text-xs">
          <div className="bg-[#F4F6F8] p-3 rounded-lg">
            <p className="text-slate-500">Configuration Firebase Web</p>
            <p className="font-semibold text-[#123B66] mt-0.5">
              {pushStatus?.enabled ? 'Connectée (projet blou-bf0fb)' : 'Non configurée'}
            </p>
          </div>
          <div className="bg-[#F4F6F8] p-3 rounded-lg">
            <p className="text-slate-500">Permission navigateur</p>
            <p className="font-semibold text-[#123B66] mt-0.5">
              {typeof window !== 'undefined' && 'Notification' in window
                ? Notification.permission === 'granted'
                  ? 'Autorisée'
                  : Notification.permission === 'denied'
                    ? 'Bloquée dans le navigateur'
                    : 'En attente d’activation'
                : 'Non supportée'}
            </p>
          </div>
          <div className="bg-[#F4F6F8] p-3 rounded-lg">
            <p className="text-slate-500">Appareils enregistrés</p>
            <p className="font-semibold text-[#123B66] mt-0.5 tabular-nums">
              {pushStatus?.subscriptionsCount ?? 0} appareil(s)
            </p>
          </div>
        </div>

        {pushStatus && pushStatus.devices.length > 0 && (
          <div className="border border-slate-200 rounded-lg divide-y divide-slate-100">
            {pushStatus.devices.map((dev) => (
              <div key={dev.id} className="px-4 py-2.5 flex items-center justify-between gap-3 text-xs">
                <div className="min-w-0">
                  <p className="font-semibold text-slate-800 truncate">{dev.device_label}</p>
                  <p className="font-mono text-slate-500 truncate">Jeton FCM : {dev.token_preview}</p>
                </div>
                <button
                  type="button"
                  onClick={() => void copyToken(dev.fcm_token)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 border border-slate-300 rounded text-[#123B66] hover:border-[#123B66] cursor-pointer shrink-0"
                >
                  <Copy className="w-3 h-3" />
                  {copiedToken ? 'Copié' : 'Copier jeton'}
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      {currentUser.role === 'drh' && (
        <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <div className="flex items-center gap-2 text-[#123B66] font-bold text-sm font-display">
                <Database className="w-4 h-4 text-[#F28C28]" />
                Supabase — Authentification, Comptes & Invitations
              </div>
              <p className="text-xs text-slate-600 mt-0.5">
                {supabaseStatus?.message || 'Vérification de la connexion Supabase en cours...'}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => void loadSupabaseStatus()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 border border-slate-300 text-slate-700 hover:border-[#123B66] text-xs font-semibold rounded-lg cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                Actualiser
              </button>
              <button
                type="button"
                onClick={() => void toggleSupabaseSql()}
                className="px-3 py-1.5 bg-[#123B66] hover:bg-[#0D2C4D] text-white text-xs font-semibold rounded-lg cursor-pointer"
              >
                {showSupabaseSql ? 'Masquer le SQL & RLS' : 'Afficher SQL & RLS (supabase/schema.sql)'}
              </button>
            </div>
          </div>

          {supabaseStatus && (
            <div className="grid sm:grid-cols-5 gap-3 text-xs">
              <div className="bg-[#F4F6F8] p-3 rounded-lg">
                <p className="text-slate-500">Supabase Auth</p>
                <p className={`font-semibold mt-0.5 ${supabaseStatus.authReachable ? 'text-emerald-700' : 'text-rose-700'}`}>
                  {supabaseStatus.authReachable ? 'Connecté' : 'Hors ligne'}
                </p>
              </div>
              <div className="bg-[#F4F6F8] p-3 rounded-lg">
                <p className="text-slate-500">Table « profiles »</p>
                <p className={`font-semibold mt-0.5 ${supabaseStatus.profilesTableReady ? 'text-emerald-700' : 'text-amber-700'}`}>
                  {supabaseStatus.profilesTableReady ? 'Prête (RLS actif)' : 'À créer (SQL Editor)'}
                </p>
              </div>
              <div className="bg-[#F4F6F8] p-3 rounded-lg">
                <p className="text-slate-500">Table « invitations »</p>
                <p className={`font-semibold mt-0.5 ${supabaseStatus.invitationsTableReady ? 'text-emerald-700' : 'text-amber-700'}`}>
                  {supabaseStatus.invitationsTableReady ? 'Prête (RLS actif)' : 'À créer (SQL Editor)'}
                </p>
              </div>
              <div className="bg-[#F4F6F8] p-3 rounded-lg">
                <p className="text-slate-500">Communautés (Realtime)</p>
                <p
                  className={`font-semibold mt-0.5 ${
                    supabaseStatus.communityMessagesTableReady ? 'text-emerald-700' : 'text-amber-700'
                  }`}
                >
                  {supabaseStatus.communityMessagesTableReady ? 'Prête (Realtime)' : 'À créer (SQL Editor)'}
                </p>
              </div>
              <div className="bg-[#F4F6F8] p-3 rounded-lg">
                <p className="text-slate-500">Clé Service Role serveur</p>
                <p className={`font-semibold mt-0.5 ${supabaseStatus.serviceRoleConfigured ? 'text-emerald-700' : 'text-amber-700'}`}>
                  {supabaseStatus.serviceRoleConfigured ? 'Configurée' : 'Optionnelle (env)'}
                </p>
              </div>
            </div>
          )}

          {showSupabaseSql && supabaseSql && (
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <p className="text-xs font-semibold text-slate-700">
                  Script à exécuter dans Supabase → SQL Editor :
                </p>
                <button
                  type="button"
                  onClick={() => void copySql()}
                  className="inline-flex items-center gap-1 px-2.5 py-1 border border-slate-300 rounded text-xs font-semibold text-[#123B66] cursor-pointer"
                >
                  <Copy className="w-3 h-3" />
                  {copiedSql ? 'SQL copié' : 'Copier le script SQL'}
                </button>
              </div>
              <pre className="max-h-64 overflow-auto p-3 bg-slate-900 text-slate-100 rounded-lg text-[11px] font-mono leading-relaxed">
                {supabaseSql}
              </pre>
            </div>
          )}
        </div>
      )}

      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200">
          <h2 className="text-sm font-bold text-[#123B66] font-display">Sessions actives</h2>
        </div>
        <div className="divide-y divide-slate-100">
          {sessions.map((s) => (
            <div key={s.id} className="px-5 py-3 flex items-center justify-between gap-4 text-xs">
              <div className="min-w-0">
                <p className="font-semibold text-slate-800 truncate">
                  {s.user_agent} {s.is_current ? '(Session actuelle)' : ''}
                </p>
                <p className="text-slate-500 font-mono">
                  IP : {s.ip_address} · Créée : {s.created_at}
                </p>
              </div>
              {!s.is_current && (
                <button
                  type="button"
                  onClick={() => revokeSession(s.id)}
                  className="inline-flex items-center gap-1 text-rose-700 hover:underline cursor-pointer shrink-0"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Révoquer
                </button>
              )}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
