import React, { useEffect, useMemo, useState } from 'react';
import {
  Archive,
  CheckCircle2,
  Eye,
  KeyRound,
  PauseCircle,
  Pencil,
  Plus,
  Search,
  Upload,
  UserCheck,
  UserPlus,
  X,
} from 'lucide-react';
import {
  apiFetch,
  fetchProtectedObjectUrl,
  fileToUploadPayload,
  MEMBER_REQUEST_STATUS_LABELS,
  ROLE_LABELS,
  USER_STATUS_LABELS,
} from '../../lib/api.ts';
import type {
  Country,
  Department,
  MemberAssignment,
  MemberRequest,
  UserProfile,
  UserRole,
  UserStatus,
} from '../../shared/types.ts';
import { CountrySelector } from '../CountrySelector.tsx';
import { SubPageSelect } from '../SelectionSubPage.tsx';

interface Props {
  currentUser: UserProfile;
}

const MemberAvatar: React.FC<{
  memberId: number;
  firstName: string;
  lastName: string;
  hasPhoto?: string | null;
  size?: 'sm' | 'lg';
}> = ({ memberId, firstName, lastName, hasPhoto, size = 'sm' }) => {
  const [src, setSrc] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    let objUrl: string | null = null;
    if (hasPhoto) {
      void fetchProtectedObjectUrl(`/api/members/${memberId}/photo`).then((url) => {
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
  }, [memberId, hasPhoto]);

  const initials = `${firstName.charAt(0)}${lastName.charAt(0)}`.toUpperCase();
  const dim = size === 'lg' ? 'w-16 h-16 text-lg' : 'w-9 h-9 text-xs';

  if (src) {
    return (
      <img
        src={src}
        alt={`${firstName} ${lastName}`}
        className={`${dim} rounded-lg object-cover border border-slate-200 shrink-0`}
      />
    );
  }

  return (
    <div
      className={`${dim} rounded-lg bg-[#123B66] text-white font-bold flex items-center justify-center shrink-0`}
    >
      {initials}
    </div>
  );
};

const PAGE_SIZE = 10;

export const MembersModule: React.FC<Props> = ({ currentUser }) => {
  const [tab, setTab] = useState<'directory' | 'requests'>('directory');
  const [members, setMembers] = useState<UserProfile[]>([]);
  const [requests, setRequests] = useState<MemberRequest[]>([]);
  const [countries, setCountries] = useState<Country[]>([]);
  const [departments, setDepartments] = useState<Department[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  // Filters & Pagination
  const [search, setSearch] = useState('');
  const [filterCountryId, setFilterCountryId] = useState('');
  const [filterDept, setFilterDept] = useState('');
  const [filterJobTitle, setFilterJobTitle] = useState('');
  const [filterStatus, setFilterStatus] = useState('');
  const [page, setPage] = useState(1);

  // Add Member (DRH direct) or Integration Request (President/Responsable)
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [formFirstName, setFormFirstName] = useState('');
  const [formLastName, setFormLastName] = useState('');
  const [formEmail, setFormEmail] = useState('');
  const [formPhone, setFormPhone] = useState('');
  const [formCountryId, setFormCountryId] = useState<string>(
    currentUser.country_id ? String(currentUser.country_id) : ''
  );
  const [formDeptId, setFormDeptId] = useState<string>('');
  const [formRole, setFormRole] = useState<UserRole>('membre');
  const [formJobTitle, setFormJobTitle] = useState('');
  const [formPassword, setFormPassword] = useState('');
  const [formJoinedAt, setFormJoinedAt] = useState(new Date().toISOString().slice(0, 10));
  const [formPhoto, setFormPhoto] = useState<{ originalName: string; mimeType: string; base64Data: string } | null>(null);
  const [formMotivation, setFormMotivation] = useState('');

  // Edit Member (DRH)
  const [editingMember, setEditingMember] = useState<UserProfile | null>(null);
  const [editFirstName, setEditFirstName] = useState('');
  const [editLastName, setEditLastName] = useState('');
  const [editPhone, setEditPhone] = useState('');
  const [editRole, setEditRole] = useState<UserRole>('membre');
  const [editCountryId, setEditCountryId] = useState<string>('');
  const [editDeptId, setEditDeptId] = useState<string>('');
  const [editJobTitle, setEditJobTitle] = useState('');
  const [editStatus, setEditStatus] = useState<UserStatus>('active');
  const [editJoinedAt, setEditJoinedAt] = useState('');
  const [editAssignmentNote, setEditAssignmentNote] = useState('');
  const [editPhoto, setEditPhoto] = useState<{ originalName: string; mimeType: string; base64Data: string } | null>(null);
  const [issuedResetCode, setIssuedResetCode] = useState<string | null>(null);

  // Member Full Profile Modal
  const [profileData, setProfileData] = useState<{
    member: UserProfile;
    assignments: MemberAssignment[];
  } | null>(null);

  // Confirm status action modal
  const [confirmStatusAction, setConfirmStatusAction] = useState<{
    member: UserProfile;
    nextStatus: UserStatus;
    label: string;
  } | null>(null);

  // Review / Resubmit integration request
  const [reviewComment, setReviewComment] = useState<Record<number, string>>({});
  const [editingRequest, setEditingRequest] = useState<MemberRequest | null>(null);
  const [reqEditFirstName, setReqEditFirstName] = useState('');
  const [reqEditLastName, setReqEditLastName] = useState('');
  const [reqEditEmail, setReqEditEmail] = useState('');
  const [reqEditPhone, setReqEditPhone] = useState('');
  const [reqEditDeptId, setReqEditDeptId] = useState('');
  const [reqEditJobTitle, setReqEditJobTitle] = useState('');
  const [reqEditMotivation, setReqEditMotivation] = useState('');

  const [approvedWhatsAppModal, setApprovedWhatsAppModal] = useState<{
    whatsappUrl: string;
    activationUrl: string;
    invitationCode: string;
    requestId: number;
    phone: string;
    name: string;
  } | null>(null);

  const handleOpenWhatsApp = async (modal: NonNullable<typeof approvedWhatsAppModal>) => {
    window.open(modal.whatsappUrl, '_blank');
    try {
      await apiFetch(`/api/member-requests/${modal.requestId}/whatsapp-sent`, { method: 'POST' });
      setFeedback('Invitation marquée comme envoyée sur WhatsApp.');
      await loadData();
    } catch {
      // ignore
    }
    setApprovedWhatsAppModal(null);
  };

  const isDrh = currentUser.role === 'drh';

  const loadData = async () => {
    setLoading(true);
    setError(null);
    try {
      const qs = new URLSearchParams();
      if (search.trim()) qs.set('search', search.trim());
      if (filterCountryId) qs.set('countryId', filterCountryId);
      if (filterDept) qs.set('departmentId', filterDept);
      if (filterJobTitle.trim()) qs.set('jobTitle', filterJobTitle.trim());
      if (filterStatus) qs.set('status', filterStatus);

      const [mRes, cRes, dRes] = await Promise.all([
        apiFetch<{ members: UserProfile[] }>(`/api/members?${qs.toString()}`),
        apiFetch<{ countries: Country[] }>('/api/countries'),
        apiFetch<{ departments: Department[] }>('/api/departments'),
      ]);
      setMembers(mRes.members);
      setCountries(cRes.countries || []);
      setDepartments(dRes.departments);
      setPage(1);

      if (currentUser.role !== 'membre') {
        const reqRes = await apiFetch<{ requests: MemberRequest[] }>('/api/member-requests');
        setRequests(reqRes.requests);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur de chargement.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadData();
  }, [filterCountryId, filterDept, filterStatus]);

  const totalPages = Math.max(1, Math.ceil(members.length / PAGE_SIZE));
  const paginatedMembers = useMemo(() => {
    const start = (page - 1) * PAGE_SIZE;
    return members.slice(start, start + PAGE_SIZE);
  }, [members, page]);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void loadData();
  };

  const handlePhotoPick = async (
    file: File | undefined,
    setter: React.Dispatch<
      React.SetStateAction<{ originalName: string; mimeType: string; base64Data: string } | null>
    >
  ) => {
    if (!file) {
      setter(null);
      return;
    }
    try {
      const payload = await fileToUploadPayload(file);
      setter(payload);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Photo invalide.');
    }
  };

  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setFeedback(null);
    try {
      if (isDrh) {
        const res = await apiFetch<{ id: number; memberCode: string }>('/api/members', {
          method: 'POST',
          body: JSON.stringify({
            firstName: formFirstName,
            lastName: formLastName,
            email: formEmail,
            phone: formPhone,
            countryId: formCountryId ? Number(formCountryId) : null,
            departmentId: formDeptId ? Number(formDeptId) : null,
            role: formRole,
            jobTitle: formJobTitle,
            password: formPassword,
            joinedAt: formJoinedAt,
            photo: formPhoto,
          }),
        });
        setFeedback(`Membre créé avec succès (${res.memberCode}).`);
      } else {
        await apiFetch('/api/member-requests', {
          method: 'POST',
          body: JSON.stringify({
            firstName: formFirstName,
            lastName: formLastName,
            email: formEmail,
            phone: formPhone,
            countryId: currentUser.country_id,
            departmentId: formDeptId ? Number(formDeptId) : currentUser.department_id,
            proposedRole: formRole,
            jobTitle: formJobTitle,
            motivation: formMotivation,
          }),
        });
        setFeedback('Demande d’intégration soumise à la DRH pour validation.');
        setTab('requests');
      }
      setShowCreateModal(false);
      setFormFirstName('');
      setFormLastName('');
      setFormEmail('');
      setFormPhone('');
      setFormCountryId(currentUser.country_id ? String(currentUser.country_id) : '');
      setFormJobTitle('');
      setFormPassword('');
      setFormPhoto(null);
      setFormMotivation('');
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Opération impossible.');
    }
  };

  const openProfileModal = async (memberId: number) => {
    setError(null);
    try {
      const res = await apiFetch<{ member: UserProfile; assignments: MemberAssignment[] }>(
        `/api/members/${memberId}/profile`
      );
      setProfileData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Impossible de charger la fiche du membre.');
    }
  };

  const openEditModal = (m: UserProfile) => {
    setEditingMember(m);
    setEditFirstName(m.first_name);
    setEditLastName(m.last_name);
    setEditPhone(m.phone);
    setEditRole(m.role);
    setEditCountryId(m.country_id ? String(m.country_id) : '');
    setEditDeptId(m.department_id ? String(m.department_id) : '');
    setEditJobTitle(m.job_title || '');
    setEditStatus(m.status);
    setEditJoinedAt(m.joined_at || m.created_at.slice(0, 10));
    setEditAssignmentNote('');
    setEditPhoto(null);
    setIssuedResetCode(null);
  };

  const handleUpdateMember = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingMember) return;
    setError(null);
    try {
      await apiFetch(`/api/members/${editingMember.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          firstName: editFirstName,
          lastName: editLastName,
          phone: editPhone,
          role: editRole,
          countryId: editCountryId ? Number(editCountryId) : null,
          departmentId: editDeptId ? Number(editDeptId) : null,
          jobTitle: editJobTitle,
          status: editStatus,
          joinedAt: editJoinedAt || null,
          assignmentNote: editAssignmentNote || undefined,
          photo: editPhoto,
        }),
      });
      setFeedback(`Profil de ${editFirstName} ${editLastName} mis à jour.`);
      setEditingMember(null);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur de mise à jour.');
    }
  };

  const handleConfirmStatusChange = async () => {
    if (!confirmStatusAction) return;
    setError(null);
    try {
      await apiFetch(`/api/members/${confirmStatusAction.member.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          status: confirmStatusAction.nextStatus,
          assignmentNote: `${confirmStatusAction.label} par la DRH`,
        }),
      });
      setFeedback(
        `${confirmStatusAction.member.first_name} ${confirmStatusAction.member.last_name} — statut mis à jour (${USER_STATUS_LABELS[confirmStatusAction.nextStatus]}).`
      );
      setConfirmStatusAction(null);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur de mise à jour.');
      setConfirmStatusAction(null);
    }
  };

  const handleIssueResetCode = async (memberId: number) => {
    setError(null);
    try {
      const res = await apiFetch<{ resetCode: string }>(`/api/members/${memberId}`, {
        method: 'PATCH',
        body: JSON.stringify({ issueResetCode: true }),
      });
      setIssuedResetCode(res.resetCode);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur lors de la génération du code.');
    }
  };

  const handleReviewRequest = async (id: number, decision: 'approved' | 'rejected' | 'correction_requested') => {
    setError(null);
    setFeedback(null);
    try {
      const res = await apiFetch<{
        message: string;
        memberCode?: string;
        invitationCode?: string;
        whatsappUrl?: string;
        activationUrl?: string;
      }>(`/api/member-requests/${id}/review`, {
        method: 'PATCH',
        body: JSON.stringify({ decision, comment: reviewComment[id] || '' }),
      });
      setFeedback(res.message);
      if (res.whatsappUrl) {
        const reqObj = requests.find((r) => r.id === id);
        setApprovedWhatsAppModal({
          whatsappUrl: res.whatsappUrl,
          activationUrl: res.activationUrl || '',
          invitationCode: res.invitationCode || '',
          requestId: id,
          phone: reqObj?.phone || '',
          name: reqObj ? `${reqObj.first_name} ${reqObj.last_name}` : '',
        });
      }
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur lors de la décision.');
    }
  };

  const openResubmitModal = (r: MemberRequest) => {
    setEditingRequest(r);
    setReqEditFirstName(r.first_name);
    setReqEditLastName(r.last_name);
    setReqEditEmail(r.email);
    setReqEditPhone(r.phone);
    setReqEditDeptId(r.department_id ? String(r.department_id) : '');
    setReqEditJobTitle(r.job_title || '');
    setReqEditMotivation(r.motivation || '');
  };

  const handleResubmitRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingRequest) return;
    setError(null);
    try {
      await apiFetch(`/api/member-requests/${editingRequest.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          firstName: reqEditFirstName,
          lastName: reqEditLastName,
          email: reqEditEmail,
          phone: reqEditPhone,
          departmentId: reqEditDeptId ? Number(reqEditDeptId) : null,
          jobTitle: reqEditJobTitle,
          motivation: reqEditMotivation,
        }),
      });
      setEditingRequest(null);
      setFeedback('Demande corrigée et renvoyée à la DRH.');
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur lors de la correction.');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#123B66] font-display">Gestion des membres</h1>
          <p className="text-sm text-slate-600 mt-0.5">
            {isDrh
              ? 'Annuaire global, fiches détaillées, affectations et validation des intégrations'
              : 'Membres de votre périmètre et demandes d’intégration'}
          </p>
        </div>

        {currentUser.role !== 'membre' && (
          <button
            type="button"
            onClick={() => setShowCreateModal(true)}
            className="inline-flex items-center gap-2 px-4 py-2.5 bg-[#123B66] hover:bg-[#0D2C4D] text-white text-xs font-semibold rounded-lg cursor-pointer whitespace-nowrap self-start"
          >
            {isDrh ? <Plus className="w-4 h-4" /> : <UserPlus className="w-4 h-4" />}
            {isDrh ? 'Ajouter un membre' : 'Demander une intégration'}
          </button>
        )}
      </div>

      {error && <div className="p-3.5 bg-rose-50 border border-rose-200 rounded-lg text-rose-800 text-sm">{error}</div>}
      {feedback && (
        <div className="p-3.5 bg-emerald-50 border border-emerald-200 rounded-lg text-emerald-800 text-sm">{feedback}</div>
      )}

      {currentUser.role !== 'membre' && (
        <div className="inline-flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg">
          <button
            type="button"
            onClick={() => setTab('directory')}
            className={`px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
              tab === 'directory' ? 'bg-white text-[#123B66] shadow-sm' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Annuaire ({members.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('requests')}
            className={`px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
              tab === 'requests' ? 'bg-white text-[#123B66] shadow-sm' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Demandes d’intégration ({requests.filter((r) => r.status === 'pending').length})
          </button>
        </div>
      )}

      {tab === 'directory' && (
        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <form onSubmit={handleSearchSubmit} className="p-4 border-b border-slate-200 flex flex-wrap items-center gap-3">
            <div className="relative flex-1 min-w-[200px]">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Rechercher nom, prénom, code IDV, e-mail..."
                className="w-full pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-[#123B66]"
              />
            </div>

            {isDrh && (
              <div className="w-60">
                <CountrySelector
                  mode="representations"
                  allowEmpty
                  emptyLabel="Toutes les représentations"
                  value={filterCountryId}
                  representations={countries}
                  onChange={(val) => setFilterCountryId(val)}
                />
              </div>
            )}

            {(isDrh || currentUser.role === 'president_national') && (
              <div className="w-52">
                <SubPageSelect
                  value={filterDept}
                  onChange={setFilterDept}
                  allowEmpty
                  emptyLabel="Tous les départements"
                  pageTitle="Filtrer par département"
                  options={departments.map((d) => ({
                    value: String(d.id),
                    label: d.name,
                    subtitle: d.description,
                  }))}
                />
              </div>
            )}

            <input
              type="text"
              value={filterJobTitle}
              onChange={(e) => setFilterJobTitle(e.target.value)}
              placeholder="Fonction..."
              className="px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white w-40"
            />

            <div className="w-44">
              <SubPageSelect
                value={filterStatus}
                onChange={setFilterStatus}
                allowEmpty
                emptyLabel="Tous les statuts"
                pageTitle="Filtrer par statut de compte"
                searchable={false}
                columns={1}
                options={[
                  { value: 'active', label: 'Actif' },
                  { value: 'pending_verification', label: 'En attente' },
                  { value: 'suspended', label: 'Suspendu' },
                  { value: 'archived', label: 'Archivé' },
                ]}
              />
            </div>

            <button
              type="submit"
              className="px-4 py-2 text-xs font-semibold bg-[#123B66] text-white rounded-lg cursor-pointer"
            >
              Filtrer
            </button>
          </form>

          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-[#F4F6F8] text-xs text-slate-500 text-left">
                <tr>
                  <th className="px-4 py-3 font-semibold">Identifiant</th>
                  <th className="px-4 py-3 font-semibold">Membre</th>
                  <th className="px-4 py-3 font-semibold">Pays / Département</th>
                  <th className="px-4 py-3 font-semibold">Rôle & Fonction</th>
                  <th className="px-4 py-3 font-semibold">Intégration</th>
                  <th className="px-4 py-3 font-semibold">Statut</th>
                  <th className="px-4 py-3 font-semibold text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {loading ? (
                  <tr>
                    <td colSpan={7} className="px-4 py-8 text-center text-slate-500">
                      Chargement des membres...
                    </td>
                  </tr>
                ) : paginatedMembers.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-4 py-8 text-center text-slate-500">
                      Aucun membre trouvé pour ces critères.
                    </td>
                  </tr>
                ) : (
                  paginatedMembers.map((m) => (
                    <tr key={m.id} className="hover:bg-slate-50">
                      <td className="px-4 py-3 font-mono text-xs text-slate-600 tabular-nums whitespace-nowrap">
                        {m.member_code}
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-3">
                          <MemberAvatar
                            memberId={m.id}
                            firstName={m.first_name}
                            lastName={m.last_name}
                            hasPhoto={m.photo_filename}
                          />
                          <div>
                            <p className="font-semibold text-slate-900">
                              {m.first_name} {m.last_name}
                            </p>
                            <p className="text-xs text-slate-500">
                              {m.email} · {m.phone}
                            </p>
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-3 text-slate-700">
                        <p>{m.country_name ? `${m.country_flag || ''} ${m.country_name}` : 'Non affecté'}</p>
                        <p className="text-xs text-slate-500">{m.department_name || 'Sans département'}</p>
                      </td>
                      <td className="px-4 py-3">
                        <p className="text-xs font-semibold text-[#123B66]">{ROLE_LABELS[m.role]}</p>
                        <p className="text-xs text-slate-500">{m.job_title || '—'}</p>
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-500 tabular-nums whitespace-nowrap">
                        {m.joined_at || m.created_at.slice(0, 10)}
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`text-xs font-semibold ${
                            m.status === 'active'
                              ? 'text-emerald-700'
                              : m.status === 'pending_verification'
                                ? 'text-amber-700'
                                : 'text-rose-700'
                          }`}
                        >
                          {USER_STATUS_LABELS[m.status]}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => openProfileModal(m.id)}
                            title="Consulter le profil complet"
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold border border-slate-300 rounded-md hover:border-[#123B66] text-slate-700 hover:text-[#123B66] cursor-pointer"
                          >
                            <Eye className="w-3.5 h-3.5" />
                            Profil
                          </button>
                          {isDrh && (
                            <>
                              <button
                                type="button"
                                onClick={() => openEditModal(m)}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold border border-[#123B66] rounded-md text-[#123B66] hover:bg-[#123B66] hover:text-white cursor-pointer"
                              >
                                <Pencil className="w-3.5 h-3.5" />
                                Gérer
                              </button>
                              {m.status === 'active' && m.id !== currentUser.id && (
                                <>
                                  <button
                                    type="button"
                                    title="Suspendre"
                                    onClick={() =>
                                      setConfirmStatusAction({
                                        member: m,
                                        nextStatus: 'suspended',
                                        label: 'Suspension administrative',
                                      })
                                    }
                                    className="p-1.5 text-amber-700 hover:bg-amber-50 rounded-md border border-slate-200 cursor-pointer"
                                  >
                                    <PauseCircle className="w-3.5 h-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    title="Archiver"
                                    onClick={() =>
                                      setConfirmStatusAction({
                                        member: m,
                                        nextStatus: 'archived',
                                        label: 'Archivage du dossier',
                                      })
                                    }
                                    className="p-1.5 text-rose-700 hover:bg-rose-50 rounded-md border border-slate-200 cursor-pointer"
                                  >
                                    <Archive className="w-3.5 h-3.5" />
                                  </button>
                                </>
                              )}
                              {(m.status === 'suspended' || m.status === 'archived') && (
                                <button
                                  type="button"
                                  title="Réactiver"
                                  onClick={() =>
                                    setConfirmStatusAction({
                                      member: m,
                                      nextStatus: 'active',
                                      label: 'Réactivation du compte',
                                    })
                                  }
                                  className="inline-flex items-center gap-1 px-2 py-1.5 text-xs font-semibold text-emerald-700 border border-emerald-300 rounded-md hover:bg-emerald-50 cursor-pointer"
                                >
                                  <CheckCircle2 className="w-3.5 h-3.5" />
                                  Réactiver
                                </button>
                              )}
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          {members.length > PAGE_SIZE && (
            <div className="px-4 py-3 border-t border-slate-200 bg-[#F4F6F8] flex items-center justify-between text-xs text-slate-600">
              <span className="tabular-nums">
                Affichage {(page - 1) * PAGE_SIZE + 1}–{Math.min(page * PAGE_SIZE, members.length)} sur {members.length}{' '}
                membre(s)
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="px-3 py-1.5 border border-slate-300 rounded-md bg-white disabled:opacity-40 cursor-pointer"
                >
                  Précédent
                </button>
                <span className="font-semibold tabular-nums">
                  Page {page} / {totalPages}
                </span>
                <button
                  type="button"
                  disabled={page >= totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  className="px-3 py-1.5 border border-slate-300 rounded-md bg-white disabled:opacity-40 cursor-pointer"
                >
                  Suivant
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {tab === 'requests' && (
        <div className="space-y-4">
          {requests.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-lg p-8 text-center text-sm text-slate-500">
              Aucune demande d’intégration enregistrée.
            </div>
          ) : (
            requests.map((r) => (
              <div key={r.id} className="bg-white border border-slate-200 rounded-lg p-5 space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <p className="text-base font-bold text-[#123B66] font-display">
                      {r.first_name} {r.last_name}
                    </p>
                    <p className="text-xs text-slate-500">
                      {r.email} · {r.phone} · {r.country_flag ? `${r.country_flag} ` : ''}
                      {r.country_name || '—'} · {r.department_name || 'Département à préciser'}
                    </p>
                  </div>
                  <span
                    className={`text-xs font-semibold ${
                      r.status === 'approved'
                        ? 'text-emerald-700'
                        : r.status === 'rejected'
                          ? 'text-rose-700'
                          : 'text-amber-700'
                    }`}
                  >
                    {MEMBER_REQUEST_STATUS_LABELS[r.status]}
                  </span>
                </div>

                <p className="text-xs text-slate-600">
                  Demandée par <strong>{r.requested_by_name}</strong> · Fonction proposée : {r.job_title || 'Membre'} (
                  {ROLE_LABELS[r.proposed_role]})
                </p>
                {r.motivation && <p className="text-sm text-slate-700 bg-[#F4F6F8] p-3 rounded-lg">{r.motivation}</p>}
                {r.drh_comment && (
                  <p className="text-xs text-slate-600">
                    <strong>Note DRH :</strong> {r.drh_comment}
                  </p>
                )}
                {r.status === 'approved' && r.invitation_code && (
                  <p className="text-xs text-emerald-800 bg-emerald-50 border border-emerald-200 px-3 py-2 rounded-lg font-mono">
                    Invitation d’activation générée : <strong>{r.invitation_code}</strong>
                  </p>
                )}

                {r.status === 'correction_requested' && (r.requested_by_user_id === currentUser.id || isDrh) && (
                  <div className="pt-2">
                    <button
                      type="button"
                      onClick={() => openResubmitModal(r)}
                      className="px-3 py-1.5 text-xs font-semibold border border-[#F28C28] text-[#F28C28] rounded-lg hover:bg-amber-50 cursor-pointer"
                    >
                      Corriger et resoumettre la demande
                    </button>
                  </div>
                )}

                {isDrh && (r.status === 'pending' || r.status === 'correction_requested') && (
                  <div className="pt-3 border-t border-slate-100 flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
                    <input
                      type="text"
                      placeholder="Commentaire ou motif DRH..."
                      value={reviewComment[r.id] || ''}
                      onChange={(e) => setReviewComment((prev) => ({ ...prev, [r.id]: e.target.value }))}
                      className="flex-1 px-3 py-1.5 text-sm border border-slate-300 rounded-lg"
                    />
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => handleReviewRequest(r.id, 'approved')}
                        className="px-3 py-1.5 text-xs font-semibold bg-emerald-700 text-white rounded-lg cursor-pointer whitespace-nowrap"
                      >
                        Approuver
                      </button>
                      <button
                        type="button"
                        onClick={() => handleReviewRequest(r.id, 'correction_requested')}
                        className="px-3 py-1.5 text-xs font-semibold bg-amber-600 text-white rounded-lg cursor-pointer whitespace-nowrap"
                      >
                        Correction
                      </button>
                      <button
                        type="button"
                        onClick={() => handleReviewRequest(r.id, 'rejected')}
                        className="px-3 py-1.5 text-xs font-semibold bg-rose-700 text-white rounded-lg cursor-pointer whitespace-nowrap"
                      >
                        Refuser
                      </button>
                    </div>
                  </div>
                )}
              </div>
            ))
          )}
        </div>
      )}

      {/* FULL MEMBER PROFILE MODAL */}
      {profileData && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-2xl p-6 shadow-xl space-y-5 my-8">
            <div className="flex items-start justify-between gap-4 border-b border-slate-200 pb-4">
              <div className="flex items-center gap-4">
                <MemberAvatar
                  memberId={profileData.member.id}
                  firstName={profileData.member.first_name}
                  lastName={profileData.member.last_name}
                  hasPhoto={profileData.member.photo_filename}
                  size="lg"
                />
                <div>
                  <p className="text-xs font-mono text-slate-500 tabular-nums">{profileData.member.member_code}</p>
                  <h2 className="text-xl font-bold text-[#123B66] font-display">
                    {profileData.member.first_name} {profileData.member.last_name}
                  </h2>
                  <p className="text-xs text-slate-600">
                    {ROLE_LABELS[profileData.member.role]} · {profileData.member.job_title || 'Membre'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setProfileData(null)}
                className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid sm:grid-cols-2 gap-4 text-xs bg-[#F4F6F8] p-4 rounded-lg">
              <div>
                <p className="text-slate-500">E-mail</p>
                <p className="font-semibold text-slate-900">{profileData.member.email}</p>
              </div>
              <div>
                <p className="text-slate-500">Téléphone</p>
                <p className="font-semibold text-slate-900">{profileData.member.phone}</p>
              </div>
              <div>
                <p className="text-slate-500">Pays / Représentation</p>
                <p className="font-semibold text-slate-900">
                  {profileData.member.country_name
                    ? `${profileData.member.country_flag || ''} ${profileData.member.country_name}${profileData.member.country_dial_code ? ` (${profileData.member.country_dial_code})` : ''}`
                    : 'Non affecté'}
                </p>
              </div>
              <div>
                <p className="text-slate-500">Département</p>
                <p className="font-semibold text-slate-900">
                  {profileData.member.department_name || 'Sans département'}
                </p>
              </div>
              <div>
                <p className="text-slate-500">Date d’intégration</p>
                <p className="font-semibold text-slate-900 tabular-nums">
                  {profileData.member.joined_at || profileData.member.created_at.slice(0, 10)}
                </p>
              </div>
              <div>
                <p className="text-slate-500">Statut actuel</p>
                <p className="font-semibold text-[#123B66]">{USER_STATUS_LABELS[profileData.member.status]}</p>
              </div>
            </div>

            <div>
              <h3 className="text-sm font-bold text-[#123B66] font-display mb-3">
                Historique des affectations ({profileData.assignments.length})
              </h3>
              {profileData.assignments.length === 0 ? (
                <p className="text-xs text-slate-500 border border-slate-200 rounded-lg p-4">
                  Aucun mouvement enregistré depuis l’intégration.
                </p>
              ) : (
                <div className="border border-slate-200 rounded-lg divide-y divide-slate-100 max-h-60 overflow-y-auto">
                  {profileData.assignments.map((a) => (
                    <div key={a.id} className="px-4 py-3 text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <div>
                        <p className="font-semibold text-slate-900">
                          {ROLE_LABELS[a.role]} {a.job_title ? `— ${a.job_title}` : ''}
                        </p>
                        <p className="text-slate-600">
                          {a.country_name || 'Global'} · {a.department_name || 'Sans département'}
                        </p>
                        {a.note && <p className="text-slate-500 mt-0.5">{a.note}</p>}
                      </div>
                      <div className="text-right text-slate-500 shrink-0">
                        <p className="font-mono tabular-nums">{a.effective_date}</p>
                        {a.assigned_by_name && <p>Par {a.assigned_by_name}</p>}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* CONFIRMATION MODAL FOR SUSPEND / ARCHIVE / REACTIVATE */}
      {confirmStatusAction && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-md p-6 shadow-xl space-y-4">
            <h2 className="text-lg font-bold text-[#123B66] font-display">Confirmer l’opération</h2>
            <p className="text-sm text-slate-700">
              Voulez-vous vraiment passer le dossier de{' '}
              <strong>
                {confirmStatusAction.member.first_name} {confirmStatusAction.member.last_name}
              </strong>{' '}
              au statut <strong>{USER_STATUS_LABELS[confirmStatusAction.nextStatus]}</strong> ?
            </p>
            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setConfirmStatusAction(null)}
                className="px-4 py-2 text-xs font-semibold border border-slate-300 rounded-lg text-slate-700 cursor-pointer"
              >
                Annuler
              </button>
              <button
                type="button"
                onClick={handleConfirmStatusChange}
                className="px-4 py-2 text-xs font-semibold bg-[#123B66] text-white rounded-lg cursor-pointer"
              >
                Confirmer
              </button>
            </div>
          </div>
        </div>
      )}

      {/* CREATE MEMBER / REQUEST MODAL */}
      {showCreateModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-lg p-6 shadow-xl my-8">
            <div className="flex items-center justify-between mb-5">
              <h2 className="text-lg font-bold text-[#123B66] font-display">
                {isDrh ? 'Ajouter un membre officiel' : 'Soumettre une demande d’intégration'}
              </h2>
              <button type="button" onClick={() => setShowCreateModal(false)} className="p-1 text-slate-400 cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleCreateSubmit} className="space-y-3.5">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Prénom</label>
                  <input
                    type="text"
                    required
                    value={formFirstName}
                    onChange={(e) => setFormFirstName(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Nom</label>
                  <input
                    type="text"
                    required
                    value={formLastName}
                    onChange={(e) => setFormLastName(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">E-mail</label>
                  <input
                    type="email"
                    required
                    value={formEmail}
                    onChange={(e) => setFormEmail(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Téléphone</label>
                  <input
                    type="tel"
                    required
                    value={formPhone}
                    onChange={(e) => setFormPhone(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                {isDrh && (
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Représentation iDEVENIR</label>
                    <CountrySelector
                      mode="representations"
                      allowEmpty
                      emptyLabel="Non affecté"
                      value={formCountryId}
                      representations={countries.filter((c) => c.status === 'active')}
                      onChange={(val) => setFormCountryId(val)}
                      placeholder="Sélectionner une représentation..."
                    />
                  </div>
                )}
                {currentUser.role !== 'responsable_departement' && (
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Département</label>
                    <SubPageSelect
                      value={formDeptId}
                      onChange={setFormDeptId}
                      allowEmpty
                      emptyLabel="Aucun / Non affecté"
                      pageTitle="Sélectionner un département"
                      options={departments.map((d) => ({
                        value: String(d.id),
                        label: d.name,
                        subtitle: d.description,
                      }))}
                    />
                  </div>
                )}
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Rôle</label>
                  <SubPageSelect
                    value={formRole}
                    onChange={(val) => setFormRole(val as UserRole)}
                    pageTitle="Sélectionner un rôle"
                    searchable={false}
                    columns={1}
                    options={[
                      { value: 'membre', label: 'Membre' },
                      ...(isDrh || currentUser.role === 'president_national'
                        ? [{ value: 'responsable_departement', label: 'Responsable de département' }]
                        : []),
                      ...(isDrh ? [{ value: 'president_national', label: 'Président national' }] : []),
                    ]}
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Fonction / Titre</label>
                  <input
                    type="text"
                    value={formJobTitle}
                    onChange={(e) => setFormJobTitle(e.target.value)}
                    placeholder="Ex: Chargé de projets"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
              </div>
              {isDrh ? (
                <>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">Date d’intégration</label>
                      <input
                        type="date"
                        value={formJoinedAt}
                        onChange={(e) => setFormJoinedAt(e.target.value)}
                        className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">Photo (PNG/JPG)</label>
                      <label className="flex items-center gap-2 px-3 py-2 text-xs border border-dashed border-slate-300 rounded-lg cursor-pointer hover:border-[#123B66]">
                        <Upload className="w-3.5 h-3.5 text-[#123B66]" />
                        <span className="truncate">{formPhoto ? formPhoto.originalName : 'Choisir une photo'}</span>
                        <input
                          type="file"
                          accept="image/png,image/jpeg,image/webp"
                          className="hidden"
                          onChange={(e) => void handlePhotoPick(e.target.files?.[0], setFormPhoto)}
                        />
                      </label>
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Mot de passe initial (8+ car.)</label>
                    <input
                      type="password"
                      required
                      minLength={8}
                      value={formPassword}
                      onChange={(e) => setFormPassword(e.target.value)}
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                    />
                  </div>
                </>
              ) : (
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Motif de l’intégration</label>
                  <textarea
                    rows={3}
                    value={formMotivation}
                    onChange={(e) => setFormMotivation(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
              )}
              <button
                type="submit"
                className="w-full py-2.5 bg-[#123B66] hover:bg-[#0D2C4D] text-white text-sm font-semibold rounded-lg cursor-pointer"
              >
                {isDrh ? 'Créer le compte membre' : 'Soumettre à la DRH'}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* EDIT MEMBER MODAL (DRH) */}
      {editingMember && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-lg p-6 shadow-xl my-8">
            <div className="flex items-center justify-between mb-4">
              <div>
                <p className="text-xs font-mono text-slate-500">{editingMember.member_code}</p>
                <h2 className="text-lg font-bold text-[#123B66] font-display">
                  Modifier {editingMember.first_name} {editingMember.last_name}
                </h2>
              </div>
              <button type="button" onClick={() => setEditingMember(null)} className="p-1 text-slate-400 cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleUpdateMember} className="space-y-3.5">
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Prénom</label>
                  <input
                    type="text"
                    required
                    value={editFirstName}
                    onChange={(e) => setEditFirstName(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Nom</label>
                  <input
                    type="text"
                    required
                    value={editLastName}
                    onChange={(e) => setEditLastName(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Téléphone</label>
                  <input
                    type="tel"
                    required
                    value={editPhone}
                    onChange={(e) => setEditPhone(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Représentation iDEVENIR</label>
                  <CountrySelector
                    mode="representations"
                    allowEmpty
                    emptyLabel="Non affecté"
                    value={editCountryId}
                    representations={countries.filter((c) => c.status === 'active' || c.id === editingMember.country_id)}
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
                    emptyLabel="Non affecté"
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
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Rôle système</label>
                  <SubPageSelect
                    value={editRole}
                    onChange={(val) => setEditRole(val as UserRole)}
                    pageTitle="Sélectionner le rôle système"
                    searchable={false}
                    columns={1}
                    options={[
                      { value: 'membre', label: 'Membre' },
                      { value: 'responsable_departement', label: 'Responsable de département' },
                      { value: 'president_national', label: 'Président national' },
                      { value: 'drh', label: 'DRH' },
                    ]}
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Statut du compte</label>
                  <SubPageSelect
                    value={editStatus}
                    onChange={(val) => setEditStatus(val as UserStatus)}
                    pageTitle="Sélectionner le statut du compte"
                    searchable={false}
                    columns={1}
                    options={[
                      { value: 'active', label: 'Actif' },
                      { value: 'pending_verification', label: 'En attente de vérification' },
                      { value: 'suspended', label: 'Suspendu' },
                      { value: 'archived', label: 'Archivé' },
                    ]}
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Fonction officielle</label>
                  <input
                    type="text"
                    value={editJobTitle}
                    onChange={(e) => setEditJobTitle(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Date d’intégration</label>
                  <input
                    type="date"
                    value={editJoinedAt}
                    onChange={(e) => setEditJoinedAt(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Nouvelle photo (optionnel)</label>
                  <label className="flex items-center gap-2 px-3 py-2 text-xs border border-dashed border-slate-300 rounded-lg cursor-pointer hover:border-[#123B66]">
                    <Upload className="w-3.5 h-3.5 text-[#123B66]" />
                    <span className="truncate">{editPhoto ? editPhoto.originalName : 'Remplacer la photo'}</span>
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      className="hidden"
                      onChange={(e) => void handlePhotoPick(e.target.files?.[0], setEditPhoto)}
                    />
                  </label>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Motif d’affectation</label>
                  <input
                    type="text"
                    value={editAssignmentNote}
                    onChange={(e) => setEditAssignmentNote(e.target.value)}
                    placeholder="Ex: Mutation départementale"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
              </div>

              <div className="pt-2 border-t border-slate-200 flex items-center justify-between gap-3">
                <button
                  type="button"
                  onClick={() => handleIssueResetCode(editingMember.id)}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#F28C28] hover:underline cursor-pointer"
                >
                  <KeyRound className="w-3.5 h-3.5" />
                  Générer code réinitialisation
                </button>
                <button
                  type="submit"
                  className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#123B66] text-white text-xs font-semibold rounded-lg cursor-pointer"
                >
                  <UserCheck className="w-3.5 h-3.5" />
                  Enregistrer
                </button>
              </div>

              {issuedResetCode && (
                <div className="p-3 bg-amber-50 border border-amber-200 rounded-lg text-xs text-amber-900">
                  Code temporaire à communiquer au membre (valable 1h) :{' '}
                  <span className="font-mono font-bold text-sm">{issuedResetCode}</span>
                </div>
              )}
            </form>
          </div>
        </div>
      )}

      {/* RESUBMIT CORRECTION MODAL */}
      {editingRequest && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-md p-6 shadow-xl space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold text-[#123B66] font-display">Corriger la demande d’intégration</h2>
              <button type="button" onClick={() => setEditingRequest(null)} className="text-slate-400 cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleResubmitRequest} className="space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <input
                  type="text"
                  required
                  value={reqEditFirstName}
                  onChange={(e) => setReqEditFirstName(e.target.value)}
                  placeholder="Prénom"
                  className="px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
                <input
                  type="text"
                  required
                  value={reqEditLastName}
                  onChange={(e) => setReqEditLastName(e.target.value)}
                  placeholder="Nom"
                  className="px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <input
                  type="email"
                  required
                  value={reqEditEmail}
                  onChange={(e) => setReqEditEmail(e.target.value)}
                  placeholder="E-mail"
                  className="px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
                <input
                  type="tel"
                  required
                  value={reqEditPhone}
                  onChange={(e) => setReqEditPhone(e.target.value)}
                  placeholder="Téléphone"
                  className="px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <SubPageSelect
                value={reqEditDeptId}
                onChange={setReqEditDeptId}
                allowEmpty
                emptyLabel="Département non défini"
                pageTitle="Sélectionner le département"
                options={departments.map((d) => ({
                  value: String(d.id),
                  label: d.name,
                  subtitle: d.description,
                }))}
              />
              <input
                type="text"
                value={reqEditJobTitle}
                onChange={(e) => setReqEditJobTitle(e.target.value)}
                placeholder="Fonction proposée"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
              <textarea
                rows={3}
                value={reqEditMotivation}
                onChange={(e) => setReqEditMotivation(e.target.value)}
                placeholder="Motif"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
              <button
                type="submit"
                className="w-full py-2.5 bg-[#123B66] text-white text-sm font-semibold rounded-lg cursor-pointer"
              >
                Enregistrer et resoumettre à la DRH
              </button>
            </form>
          </div>
        </div>
      )}

      {approvedWhatsAppModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-md p-6 shadow-xl space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-xs font-semibold text-emerald-700">Intégration approuvée avec succès</p>
                <h3 className="text-lg font-bold text-[#123B66] font-display">Invitation WhatsApp prête</h3>
              </div>
              <button
                type="button"
                onClick={() => setApprovedWhatsAppModal(null)}
                className="text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <p className="text-sm text-slate-600">
              Un lien d’activation sécurisé unique a été généré pour <strong>{approvedWhatsAppModal.name}</strong> (Code : <span className="font-mono font-bold text-[#123B66]">{approvedWhatsAppModal.invitationCode}</span>).
            </p>
            <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg text-xs font-mono text-slate-700 break-all">
              {approvedWhatsAppModal.activationUrl}
            </div>
            <div className="flex flex-col gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => handleOpenWhatsApp(approvedWhatsAppModal)}
                className="w-full py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold rounded-lg flex items-center justify-center gap-2 cursor-pointer shadow-sm"
              >
                <span>💬 Envoyer l'invitation sur WhatsApp</span>
              </button>
              <button
                type="button"
                onClick={() => setApprovedWhatsAppModal(null)}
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
