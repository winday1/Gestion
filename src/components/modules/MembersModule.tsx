import React, { useEffect, useMemo, useState } from 'react';
import {
  Archive,
  CheckCircle2,
  Clock,
  Download,
  Eye,
  FileText,
  KeyRound,
  PauseCircle,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Send,
  ShieldOff,
  Upload,
  UserCheck,
  UserPlus,
  X,
  XCircle,
} from 'lucide-react';
import {
  apiFetch,
  downloadProtectedFile,
  fetchProtectedObjectUrl,
  fileToUploadPayload,
  INVITATION_STATUS_LABELS,
  MEMBER_REQUEST_STATUS_LABELS,
  ROLE_LABELS,
  USER_STATUS_LABELS,
} from '../../lib/api.ts';
import type {
  Country,
  Department,
  InvitationRecord,
  MemberAssignment,
  MemberRequest,
  UserProfile,
  UserRole,
  UserStatus,
} from '../../shared/types.ts';
import { CountrySelector } from '../CountrySelector.tsx';
import { SubPageSelect } from '../SelectionSubPage.tsx';
import { TeamDirectoryView } from './TeamAndNotificationsModules.tsx';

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

const POST_PRESETS: { label: string; role: 'responsable_departement' | 'membre'; deptKeyword?: string; jobTitle: string }[] = [
  { label: 'Responsable Technologie', role: 'responsable_departement', deptKeyword: 'technologie', jobTitle: 'Responsable Technologie' },
  { label: 'Responsable Communication', role: 'responsable_departement', deptKeyword: 'communication', jobTitle: 'Responsable Communication' },
  { label: 'Responsable Partenariats', role: 'responsable_departement', deptKeyword: 'partenariat', jobTitle: 'Responsable Partenariats' },
  { label: 'Responsable Formations', role: 'responsable_departement', deptKeyword: 'formation', jobTitle: 'Responsable Formations' },
  { label: 'Responsable Incubation', role: 'responsable_departement', deptKeyword: 'incubation', jobTitle: 'Responsable Incubation' },
  { label: 'Responsable Opérations', role: 'responsable_departement', deptKeyword: 'opération', jobTitle: 'Responsable Opérations' },
  { label: 'Responsable Secrétariat général', role: 'responsable_departement', deptKeyword: 'secrétariat', jobTitle: 'Responsable Secrétariat général' },
  { label: 'Membre', role: 'membre', jobTitle: 'Membre iDEVENIR' },
];

export const MembersModule: React.FC<Props> = ({ currentUser }) => {
  const [tab, setTab] = useState<'directory' | 'team' | 'accepted' | 'invitations' | 'requests'>('directory');
  const [members, setMembers] = useState<UserProfile[]>([]);
  const [requests, setRequests] = useState<MemberRequest[]>([]);
  const [invitations, setInvitations] = useState<InvitationRecord[]>([]);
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

  // Add Member (DRH invitation) or Integration Request (President/Responsable)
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

  const [rejectionReasons, setRejectionReasons] = useState<Record<number, string>>({});
  const [processingInvId, setProcessingInvId] = useState<number | null>(null);

  const [approvedWhatsAppModal, setApprovedWhatsAppModal] = useState<{
    whatsappUrl: string;
    activationUrl: string;
    vercelActivationUrl?: string;
    invitationCode: string;
    invitationId?: number;
    requestId?: number;
    expiresAt?: string;
    phone: string;
    name: string;
    subtitle?: string;
  } | null>(null);

  const handleMarkWhatsAppSent = async (modal: NonNullable<typeof approvedWhatsAppModal>) => {
    try {
      if (modal.invitationId) {
        await apiFetch(`/api/invitations/${modal.invitationId}/whatsapp-sent`, { method: 'POST' });
      } else if (modal.requestId) {
        await apiFetch(`/api/member-requests/${modal.requestId}/whatsapp-sent`, { method: 'POST' });
      }
      setFeedback('Invitation marquée comme envoyée sur WhatsApp.');
      await loadData();
    } catch {
      // ignore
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
      setApprovedWhatsAppModal({
        whatsappUrl: res.whatsappUrl,
        activationUrl: res.activationUrl,
        vercelActivationUrl: res.vercelActivationUrl,
        invitationCode: res.invitationCode,
        invitationId: res.invitationId,
        expiresAt: res.expiresAt,
        phone: res.phone,
        name: res.name,
        subtitle: 'Lien d’activation WhatsApp régénéré',
      });
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Impossible de préparer le lien WhatsApp.');
    }
  };

  const handleConfirmSentDirect = async (invitationId: number) => {
    setError(null);
    try {
      await apiFetch(`/api/invitations/${invitationId}/whatsapp-sent`, { method: 'POST' });
      setFeedback('Envoi manuel sur WhatsApp confirmé.');
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Impossible de mettre à jour le statut.');
    }
  };

  const handleRevokeInvitation = async (invitationId: number) => {
    setError(null);
    try {
      await apiFetch(`/api/invitations/${invitationId}/revoke`, { method: 'POST' });
      setFeedback('Invitation révoquée.');
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Impossible de révoquer cette invitation.');
    }
  };

  const isDrh = currentUser.role === 'drh';
  const isPresident = currentUser.role === 'president_national';
  const isResponsable = currentUser.role === 'responsable_departement';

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
      if (isDrh || isPresident) {
        const invRes = await apiFetch<{ invitations: InvitationRecord[] }>('/api/invitations');
        setInvitations(invRes.invitations || []);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur de chargement.');
    } finally {
      setLoading(false);
    }
  };

  const handleConfirmIntegration = async (inv: InvitationRecord) => {
    setError(null);
    setFeedback(null);
    setProcessingInvId(inv.id);
    try {
      const res = await apiFetch<{ message: string }>(`/api/invitations/${inv.id}/confirm-integration`, {
        method: 'POST',
      });
      setFeedback(res.message);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Impossible de confirmer cette intégration.');
    } finally {
      setProcessingInvId(null);
    }
  };

  const handleRejectIntegration = async (inv: InvitationRecord) => {
    setError(null);
    setFeedback(null);
    setProcessingInvId(inv.id);
    try {
      const res = await apiFetch<{ message: string }>(`/api/invitations/${inv.id}/reject-integration`, {
        method: 'POST',
        body: JSON.stringify({
          reason: (rejectionReasons[inv.id] || '').trim() || 'Intégration non retenue par la DRH.',
        }),
      });
      setFeedback(res.message);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Impossible de refuser cette intégration.');
    } finally {
      setProcessingInvId(null);
    }
  };

  const applyPostPreset = (presetLabel: string) => {
    const preset = POST_PRESETS.find((p) => p.label === presetLabel);
    if (!preset) return;
    setFormRole(preset.role);
    setFormJobTitle(preset.jobTitle);
    if (preset.deptKeyword) {
      const matchedDept = departments.find((d) =>
        d.name.toLowerCase().includes(preset.deptKeyword!)
      );
      if (matchedDept) {
        setFormDeptId(String(matchedDept.id));
      }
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
        const createdFirst = formFirstName.trim();
        const createdLast = formLastName.trim();
        const createdPhone = formPhone.trim();
        const res = await apiFetch<{
          id: number;
          memberCode: string;
          invitationId?: number;
          invitationCode?: string;
          expiresAt?: string;
          activationUrl?: string;
          vercelActivationUrl?: string;
          whatsappUrl?: string;
        }>('/api/members', {
          method: 'POST',
          body: JSON.stringify({
            firstName: createdFirst,
            lastName: createdLast,
            email: formEmail,
            phone: createdPhone,
            countryId: formCountryId ? Number(formCountryId) : null,
            departmentId: formDeptId ? Number(formDeptId) : null,
            role: formRole,
            jobTitle: formJobTitle,
            joinedAt: formJoinedAt,
            photo: formPhoto,
            sendInvitation: true,
            origin: window.location.origin,
          }),
        });
        setFeedback(`Membre validé (${res.memberCode}). Invitation d’activation prête pour WhatsApp.`);
        if (res.whatsappUrl) {
          setApprovedWhatsAppModal({
            whatsappUrl: res.whatsappUrl,
            activationUrl: res.activationUrl || '',
            vercelActivationUrl: res.vercelActivationUrl,
            invitationCode: res.invitationCode || '',
            invitationId: res.invitationId,
            expiresAt: res.expiresAt,
            phone: createdPhone,
            name: `${createdFirst} ${createdLast}`,
            subtitle: 'Compte préparé par la DRH — En attente d’activation',
          });
        }
      } else if (isPresident) {
        const createdFirst = formFirstName.trim();
        const createdLast = formLastName.trim();
        const createdPhone = formPhone.trim();
        const res = await apiFetch<{
          message: string;
          invitationId: number;
          invitationCode: string;
          expiresAt: string;
          activationUrl: string;
          vercelActivationUrl?: string;
          whatsappUrl: string;
          name: string;
          phone: string;
        }>('/api/invitations/propose', {
          method: 'POST',
          body: JSON.stringify({
            firstName: createdFirst,
            lastName: createdLast,
            email: formEmail,
            phone: createdPhone,
            countryId: currentUser.country_id,
            departmentId: formDeptId ? Number(formDeptId) : null,
            role: formRole === 'responsable_departement' ? 'responsable_departement' : 'membre',
            jobTitle: formJobTitle,
            motivation: formMotivation,
            origin: window.location.origin,
          }),
        });
        setFeedback(res.message);
        setTab('invitations');
        setApprovedWhatsAppModal({
          whatsappUrl: res.whatsappUrl,
          activationUrl: res.activationUrl,
          vercelActivationUrl: res.vercelActivationUrl,
          invitationCode: res.invitationCode,
          invitationId: res.invitationId,
          expiresAt: res.expiresAt,
          phone: res.phone || createdPhone,
          name: res.name || `${createdFirst} ${createdLast}`,
          subtitle: `Invitation individuelle — ${currentUser.country_name || 'Représentation nationale'}`,
        });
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
        invitationId?: number;
        invitationCode?: string;
        expiresAt?: string;
        whatsappUrl?: string;
        activationUrl?: string;
        vercelActivationUrl?: string;
      }>(`/api/member-requests/${id}/review`, {
        method: 'PATCH',
        body: JSON.stringify({
          decision,
          comment: reviewComment[id] || '',
          origin: window.location.origin,
        }),
      });
      setFeedback(res.message);
      if (res.whatsappUrl) {
        const reqObj = requests.find((r) => r.id === id);
        setApprovedWhatsAppModal({
          whatsappUrl: res.whatsappUrl,
          activationUrl: res.activationUrl || '',
          vercelActivationUrl: res.vercelActivationUrl,
          invitationCode: res.invitationCode || '',
          invitationId: res.invitationId,
          requestId: id,
          expiresAt: res.expiresAt,
          phone: reqObj?.phone || '',
          name: reqObj ? `${reqObj.first_name} ${reqObj.last_name}` : '',
          subtitle: 'Intégration approuvée par la DRH',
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

  const acceptedInvitations = useMemo(
    () => invitations.filter((i) => i.status === 'accepted_pending_drh'),
    [invitations]
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#123B66] font-display">Gestion des membres</h1>
          <p className="text-sm text-slate-600 mt-0.5">
            {isDrh
              ? 'Annuaire global, invitations acceptées, affectations et validation officielle'
              : isPresident
                ? `Représentation ${currentUser.country_flag || ''} ${currentUser.country_name || ''} — Invitations WhatsApp & suivi des intégrations`
                : 'Membres de votre périmètre et demandes d’intégration'}
          </p>
        </div>

        {currentUser.role !== 'membre' && (
          <button
            type="button"
            onClick={() => setShowCreateModal(true)}
            className="inline-flex items-center gap-2 px-4 py-2.5 bg-[#123B66] hover:bg-[#0D2C4D] text-white text-xs font-semibold rounded-lg cursor-pointer whitespace-nowrap self-start"
          >
            {isDrh ? <Plus className="w-4 h-4" /> : isPresident ? <Send className="w-4 h-4" /> : <UserPlus className="w-4 h-4" />}
            {isDrh ? 'Ajouter / Inviter un membre' : isPresident ? 'Inviter sur WhatsApp' : 'Demander une intégration'}
          </button>
        )}
      </div>

      {error && <div className="p-3.5 bg-rose-50 border border-rose-200 rounded-lg text-rose-800 text-sm">{error}</div>}
      {feedback && (
        <div className="p-3.5 bg-emerald-50 border border-emerald-200 rounded-lg text-emerald-800 text-sm">{feedback}</div>
      )}

      {currentUser.role !== 'membre' && (
        <div className="inline-flex flex-wrap items-center gap-1 p-1 bg-slate-200/70 rounded-lg">
          <button
            type="button"
            onClick={() => setTab('directory')}
            className={`px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
              tab === 'directory' ? 'bg-white text-[#123B66] shadow-sm' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Annuaire ({members.length})
          </button>
          {isDrh && (
            <button
              type="button"
              onClick={() => setTab('accepted')}
              className={`px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap inline-flex items-center gap-1.5 ${
                tab === 'accepted' ? 'bg-white text-[#123B66] shadow-sm' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <span>Invitations acceptées</span>
              <span
                className={`px-1.5 py-0.5 rounded text-[11px] font-bold tabular-nums ${
                  acceptedInvitations.length > 0
                    ? 'bg-[#F28C28] text-white'
                    : 'bg-slate-300/70 text-slate-700'
                }`}
              >
                {acceptedInvitations.length}
              </span>
            </button>
          )}
          {(isDrh || isPresident) && (
            <button
              type="button"
              onClick={() => setTab('invitations')}
              className={`px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                tab === 'invitations' ? 'bg-white text-[#123B66] shadow-sm' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Invitations WhatsApp ({invitations.length})
            </button>
          )}
          {isResponsable && (
            <button
              type="button"
              onClick={() => setTab('team')}
              className={`px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                tab === 'team' ? 'bg-white text-[#123B66] shadow-sm' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Équipe du pays
            </button>
          )}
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

      {tab === 'team' && <TeamDirectoryView currentUser={currentUser} />}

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
                  { value: 'pending_drh_approval', label: 'En attente de validation DRH' },
                  { value: 'pending_activation', label: 'En attente d’activation' },
                  { value: 'pending_verification', label: 'En attente de vérification' },
                  { value: 'suspended', label: 'Suspendu' },
                  { value: 'rejected', label: 'Refusé' },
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
                              : m.status === 'pending_verification' || m.status === 'pending_activation'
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
                {r.status === 'approved' && (r.invitation_code || r.invitation_status) && (
                  <div className="flex flex-wrap items-center justify-between gap-2 bg-emerald-50 border border-emerald-200 px-3 py-2 rounded-lg text-xs">
                    <div className="text-emerald-900">
                      Invitation : <strong className="font-mono">{r.invitation_code || '—'}</strong>
                      {r.invitation_status && (
                        <span className="ml-2 font-semibold">
                          · {INVITATION_STATUS_LABELS[r.invitation_status]}
                        </span>
                      )}
                    </div>
                    {isDrh && r.invitation_id && r.invitation_status !== 'activated' && (
                      <button
                        type="button"
                        onClick={() => void handleResendInvitation(r.invitation_id!)}
                        className="inline-flex items-center gap-1.5 px-3 py-1 bg-emerald-600 hover:bg-emerald-700 text-white font-semibold rounded-md cursor-pointer"
                      >
                        <Send className="w-3.5 h-3.5" />
                        Envoyer / Renvoyer sur WhatsApp
                      </button>
                    )}
                  </div>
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

      {tab === 'accepted' && isDrh && (
        <div className="space-y-4">
          <div className="bg-white border border-slate-200 rounded-lg p-5">
            <h2 className="text-base font-bold text-[#123B66] font-display">
              Invitations acceptées — Validation finale DRH
            </h2>
            <p className="text-xs text-slate-600 mt-1">
              Les candidats ci-dessous ont accepté leur invitation, défini leur mot de passe et transmis leur dossier.
              Leur compte reste bloqué tant que vous n’avez pas cliqué sur « Confirmer l’intégration ».
            </p>
          </div>

          {acceptedInvitations.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-lg p-8 text-center text-sm text-slate-500">
              Aucune invitation acceptée en attente de confirmation DRH.
            </div>
          ) : (
            acceptedInvitations.map((inv) => (
              <div key={inv.id} className="bg-white border border-amber-200 rounded-lg p-5 space-y-4 shadow-sm">
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 border-b border-slate-100 pb-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-base font-bold text-[#123B66] font-display">
                        {inv.first_name} {inv.last_name}
                      </h3>
                      <span className="font-mono text-xs px-2 py-0.5 rounded bg-slate-100 text-slate-700">
                        {inv.invitation_code}
                      </span>
                    </div>
                    <p className="text-xs text-slate-600 mt-1">
                      {inv.email} · WhatsApp : {inv.phone}
                    </p>
                  </div>

                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-amber-50 border border-amber-200 text-amber-800 text-xs font-semibold whitespace-nowrap self-start">
                    <Clock className="w-3.5 h-3.5" />
                    Acceptée le {inv.accepted_at ? inv.accepted_at.slice(0, 10) : inv.updated_at.slice(0, 10)}
                  </span>
                </div>

                <div className="grid sm:grid-cols-3 gap-3 text-xs bg-[#F4F6F8] p-3.5 rounded-lg">
                  <div>
                    <p className="text-slate-500">Pays / Représentation</p>
                    <p className="font-semibold text-slate-900 mt-0.5">
                      {inv.country_flag ? `${inv.country_flag} ` : ''}
                      {inv.country_name || 'Administration centrale'}
                    </p>
                  </div>
                  <div>
                    <p className="text-slate-500">Poste & Département attribués</p>
                    <p className="font-semibold text-[#123B66] mt-0.5">
                      {inv.job_title || ROLE_LABELS[inv.role]}
                    </p>
                    <p className="text-[11px] text-slate-600">
                      {ROLE_LABELS[inv.role]}
                      {inv.department_name ? ` · ${inv.department_name}` : ''}
                    </p>
                  </div>
                  <div>
                    <p className="text-slate-500">Proposé(e) par</p>
                    <p className="font-semibold text-slate-900 mt-0.5">
                      {inv.proposed_by_name || 'DRH iDEVENIR'}
                    </p>
                  </div>
                </div>

                {(inv.candidate_note || inv.document_filename) && (
                  <div className="space-y-2 border border-slate-200 rounded-lg p-3.5 text-xs">
                    {inv.candidate_note && (
                      <div>
                        <p className="font-semibold text-slate-700 mb-0.5">Informations fournies par le candidat :</p>
                        <p className="text-slate-700 whitespace-pre-line">{inv.candidate_note}</p>
                      </div>
                    )}
                    {inv.document_filename && (
                      <div className="pt-1">
                        <button
                          type="button"
                          onClick={() =>
                            void downloadProtectedFile(
                              `/api/invitations/${inv.id}/document`,
                              inv.document_original_name || `dossier-${inv.invitation_code}.pdf`
                            )
                          }
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-white border border-[#123B66] text-[#123B66] hover:bg-[#123B66] hover:text-white rounded-md font-semibold cursor-pointer"
                        >
                          <Download className="w-3.5 h-3.5" />
                          <FileText className="w-3.5 h-3.5" />
                          Télécharger le document ({inv.document_original_name || 'Justificatif'})
                        </button>
                      </div>
                    )}
                  </div>
                )}

                <div className="flex flex-col sm:flex-row sm:items-center gap-3 pt-1">
                  <input
                    type="text"
                    placeholder="Motif en cas de refus (optionnel)..."
                    value={rejectionReasons[inv.id] || ''}
                    onChange={(e) =>
                      setRejectionReasons((prev) => ({ ...prev, [inv.id]: e.target.value }))
                    }
                    className="flex-1 px-3 py-2 text-xs border border-slate-300 rounded-lg"
                  />
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={processingInvId === inv.id}
                      onClick={() => void handleConfirmIntegration(inv)}
                      className="inline-flex items-center gap-1.5 px-4 py-2 bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 text-white text-xs font-semibold rounded-lg cursor-pointer whitespace-nowrap"
                    >
                      <CheckCircle2 className="w-4 h-4" />
                      Confirmer l’intégration
                    </button>
                    <button
                      type="button"
                      disabled={processingInvId === inv.id}
                      onClick={() => void handleRejectIntegration(inv)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-rose-700 hover:bg-rose-800 disabled:opacity-50 text-white text-xs font-semibold rounded-lg cursor-pointer whitespace-nowrap"
                    >
                      <XCircle className="w-4 h-4" />
                      Refuser
                    </button>
                  </div>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {tab === 'invitations' && (isDrh || isPresident) && (
        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="p-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2 bg-[#F4F6F8]">
            <div>
              <h2 className="text-sm font-bold text-[#123B66] font-display">
                Suivi des invitations WhatsApp
              </h2>
              <p className="text-xs text-slate-600">
                {isPresident
                  ? 'Chaque candidat dispose d’un lien individuel unique et expirable. Après acceptation du candidat, la confirmation finale appartient exclusivement à la DRH.'
                  : 'Chaque invitation est individuelle, à usage unique, expirable et synchronisée avec Supabase.'}
              </p>
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 text-slate-500 text-left border-b border-slate-200">
                <tr>
                  <th className="px-4 py-3 font-semibold">Code</th>
                  <th className="px-4 py-3 font-semibold">Candidat</th>
                  <th className="px-4 py-3 font-semibold">Poste & Périmètre</th>
                  <th className="px-4 py-3 font-semibold">Émission / Expiration</th>
                  <th className="px-4 py-3 font-semibold">Statut</th>
                  <th className="px-4 py-3 font-semibold text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {invitations.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-4 py-8 text-center text-slate-500">
                      Aucune invitation enregistrée.
                    </td>
                  </tr>
                ) : (
                  invitations.map((inv) => (
                    <tr key={inv.id} className="hover:bg-slate-50">
                      <td className="px-4 py-3 font-mono font-semibold text-[#123B66] whitespace-nowrap">
                        {inv.invitation_code}
                      </td>
                      <td className="px-4 py-3">
                        <p className="font-semibold text-slate-900">
                          {inv.first_name} {inv.last_name}
                        </p>
                        <p className="text-slate-500">
                          {inv.email} · {inv.phone}
                        </p>
                      </td>
                      <td className="px-4 py-3">
                        <p className="font-semibold text-slate-800">{inv.job_title || ROLE_LABELS[inv.role]}</p>
                        <p className="text-slate-500">
                          {inv.country_flag ? `${inv.country_flag} ` : ''}
                          {inv.country_name || 'Global'}
                          {inv.department_name ? ` · ${inv.department_name}` : ''}
                        </p>
                        {inv.proposed_by_name && (
                          <p className="text-[11px] text-slate-400">Par {inv.proposed_by_name}</p>
                        )}
                      </td>
                      <td className="px-4 py-3 text-slate-600 tabular-nums whitespace-nowrap">
                        <p>Créée : {inv.created_at.slice(0, 10)}</p>
                        <p>Expire : {inv.expires_at.slice(0, 10)}</p>
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`inline-block px-2 py-0.5 rounded font-semibold ${
                            inv.status === 'confirmed' || inv.status === 'activated'
                              ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                              : inv.status === 'accepted_pending_drh'
                                ? 'bg-amber-50 text-amber-800 border border-amber-300'
                                : inv.status === 'sent'
                                  ? 'bg-blue-50 text-blue-700 border border-blue-200'
                                  : inv.status === 'expired' || inv.status === 'revoked' || inv.status === 'rejected'
                                    ? 'bg-rose-50 text-rose-700 border border-rose-200'
                                    : 'bg-slate-100 text-slate-700 border border-slate-200'
                          }`}
                        >
                          {INVITATION_STATUS_LABELS[inv.status]}
                        </span>
                        {inv.status === 'rejected' && inv.rejection_reason && (
                          <p className="text-[11px] text-rose-600 mt-1 max-w-[200px]">{inv.rejection_reason}</p>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right">
                        {inv.status === 'confirmed' || inv.status === 'activated' ? (
                          <span className="text-emerald-700 font-semibold whitespace-nowrap">
                            Confirmé le {(inv.reviewed_at || inv.activated_at || inv.updated_at).slice(0, 10)}
                          </span>
                        ) : inv.status === 'accepted_pending_drh' ? (
                          isDrh ? (
                            <button
                              type="button"
                              onClick={() => setTab('accepted')}
                              className="px-2.5 py-1.5 bg-[#F28C28] hover:bg-[#DC7A19] text-white font-semibold rounded-md cursor-pointer whitespace-nowrap"
                            >
                              Examiner & Confirmer
                            </button>
                          ) : (
                            <span className="text-amber-700 font-semibold whitespace-nowrap">
                              En attente validation DRH
                            </span>
                          )
                        ) : inv.status === 'rejected' ? (
                          <span className="text-rose-700 font-semibold">Refusée DRH</span>
                        ) : (
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => void handleResendInvitation(inv.id)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white font-semibold rounded-md cursor-pointer whitespace-nowrap"
                            >
                              {inv.status === 'prepared' ? (
                                <>
                                  <Send className="w-3 h-3" />
                                  Envoyer l’invitation WhatsApp
                                </>
                              ) : (
                                <>
                                  <RefreshCw className="w-3 h-3" />
                                  Renvoyer
                                </>
                              )}
                            </button>
                            {inv.status === 'prepared' && (
                              <button
                                type="button"
                                onClick={() => void handleConfirmSentDirect(inv.id)}
                                className="px-2.5 py-1.5 border border-slate-300 text-slate-700 hover:border-[#123B66] font-semibold rounded-md cursor-pointer whitespace-nowrap"
                              >
                                Confirmer envoi
                              </button>
                            )}
                            {(inv.status === 'prepared' || inv.status === 'sent') && (
                              <button
                                type="button"
                                onClick={() => void handleRevokeInvitation(inv.id)}
                                title="Révoquer cette invitation"
                                className="p-1.5 border border-rose-200 text-rose-700 hover:bg-rose-50 rounded-md cursor-pointer"
                              >
                                <ShieldOff className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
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

      {/* CREATE MEMBER / WHATSAPP INVITATION MODAL */}
      {showCreateModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-lg p-6 shadow-xl my-8">
            <div className="flex items-center justify-between mb-5">
              <h2 className="text-lg font-bold text-[#123B66] font-display">
                {isDrh
                  ? 'Ajouter et inviter un membre officiel'
                  : isPresident
                    ? `Inviter sur WhatsApp (${currentUser.country_flag || ''} ${currentUser.country_name || ''})`
                    : 'Soumettre une demande d’intégration'}
              </h2>
              <button type="button" onClick={() => setShowCreateModal(false)} className="p-1 text-slate-400 cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleCreateSubmit} className="space-y-3.5">
              {(isDrh || isPresident) && (
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Poste prédéfini iDEVENIR (sélection rapide)
                  </label>
                  <SubPageSelect
                    value=""
                    onChange={(val) => applyPostPreset(val)}
                    placeholder="Choisir un poste type (Technologie, Communication, Membre...)..."
                    pageTitle="Sélectionner le poste proposé"
                    options={POST_PRESETS.map((p) => ({
                      value: p.label,
                      label: p.label,
                      subtitle: ROLE_LABELS[p.role],
                    }))}
                  />
                </div>
              )}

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
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Numéro WhatsApp</label>
                  <input
                    type="tel"
                    required
                    value={formPhone}
                    onChange={(e) => setFormPhone(e.target.value)}
                    placeholder="+225..."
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
                      ...(isDrh || isPresident
                        ? [{ value: 'responsable_departement', label: 'Responsable de département' }]
                        : []),
                      ...(isDrh ? [{ value: 'president_national', label: 'Président national' }] : []),
                    ]}
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Poste / Fonction exacte</label>
                  <input
                    type="text"
                    value={formJobTitle}
                    onChange={(e) => setFormJobTitle(e.target.value)}
                    placeholder="Ex: Responsable Technologie"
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
                  <div className="p-3 bg-blue-50 border border-blue-200 rounded-lg text-xs text-blue-900">
                    Un lien d’invitation unique et sécurisé sera généré automatiquement pour WhatsApp. Après acceptation
                    par le candidat, vous confirmerez son intégration depuis « Invitations acceptées ».
                  </div>
                </>
              ) : (
                <>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Motif / Note (optionnel)</label>
                    <textarea
                      rows={2}
                      value={formMotivation}
                      onChange={(e) => setFormMotivation(e.target.value)}
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                    />
                  </div>
                  {isPresident && (
                    <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-lg text-xs text-emerald-900">
                      Un lien individuel unique sera généré pour ce candidat afin que vous l’envoyiez depuis votre
                      propre WhatsApp. La DRH validera définitivement le compte après son acceptation.
                    </div>
                  )}
                </>
              )}
              <button
                type="submit"
                className="w-full py-2.5 bg-[#123B66] hover:bg-[#0D2C4D] text-white text-sm font-semibold rounded-lg cursor-pointer"
              >
                {isDrh
                  ? 'Valider et générer l’invitation WhatsApp'
                  : isPresident
                    ? 'Générer le lien et ouvrir WhatsApp'
                    : 'Soumettre à la DRH'}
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
                      { value: 'pending_drh_approval', label: 'En attente de validation DRH' },
                      { value: 'pending_activation', label: 'En attente d’activation' },
                      { value: 'pending_verification', label: 'En attente de vérification' },
                      { value: 'suspended', label: 'Suspendu' },
                      { value: 'rejected', label: 'Refusé' },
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
                <p className="text-xs font-semibold text-emerald-700">
                  {approvedWhatsAppModal.subtitle || 'Intégration approuvée avec succès'}
                </p>
                <h3 className="text-lg font-bold text-[#123B66] font-display">Invitation d’activation WhatsApp</h3>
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
              Un lien d’activation unique{approvedWhatsAppModal.expiresAt ? ` (valable jusqu’au ${approvedWhatsAppModal.expiresAt.slice(0, 10)})` : ''} a été généré pour{' '}
              <strong>{approvedWhatsAppModal.name}</strong> ({approvedWhatsAppModal.phone}) — Réf.{' '}
              <span className="font-mono font-bold text-[#123B66]">{approvedWhatsAppModal.invitationCode}</span>.
            </p>
            <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg text-xs font-mono text-slate-700 break-all">
              {approvedWhatsAppModal.activationUrl}
            </div>
            {approvedWhatsAppModal.vercelActivationUrl &&
              approvedWhatsAppModal.vercelActivationUrl !== approvedWhatsAppModal.activationUrl && (
                <div className="p-3 bg-sky-50 border border-sky-200 rounded-lg space-y-1">
                  <p className="text-[11px] font-semibold text-[#123B66]">
                    Lien officiel Vercel (accompagné dans le message WhatsApp) :
                  </p>
                  <p className="text-xs font-mono text-slate-700 break-all">
                    {approvedWhatsAppModal.vercelActivationUrl}
                  </p>
                </div>
              )}
            <p className="text-[11px] text-slate-500">
              Aucun mot de passe n’est envoyé sur WhatsApp. Cliquez ci-dessous pour ouvrir WhatsApp avec le message prérempli, puis appuyez sur Envoyer.
            </p>
            <div className="flex flex-col gap-2 pt-1">
              <a
                href={approvedWhatsAppModal.whatsappUrl}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => void handleMarkWhatsAppSent(approvedWhatsAppModal)}
                className="w-full py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold rounded-lg flex items-center justify-center gap-2 shadow-sm"
              >
                <Send className="w-4 h-4" />
                Envoyer l’invitation WhatsApp
              </a>
              <button
                type="button"
                onClick={() => {
                  void handleMarkWhatsAppSent(approvedWhatsAppModal);
                  setApprovedWhatsAppModal(null);
                }}
                className="w-full py-2 border border-emerald-300 text-emerald-800 text-xs font-semibold rounded-lg hover:bg-emerald-50 cursor-pointer"
              >
                Confirmer l’envoi manuel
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
