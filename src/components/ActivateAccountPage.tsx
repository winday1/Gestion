import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Building2,
  CheckCircle2,
  Clock,
  FileText,
  KeyRound,
  Mail,
  Phone,
  ShieldCheck,
  Upload,
  UserCheck,
} from 'lucide-react';
import { apiFetch, fileToUploadPayload, LOGO_PATH, ROLE_LABELS } from '../lib/api.ts';
import type { InvitationPreview } from '../shared/types.ts';

interface Props {
  initialToken?: string;
  onGoToLogin: (email?: string, activated?: boolean) => void;
  onBackHome: () => void;
}

export const ActivateAccountPage: React.FC<Props> = ({ initialToken = '', onGoToLogin, onBackHome }) => {
  const [tokenInput, setTokenInput] = useState(initialToken);
  const [verifiedToken, setVerifiedToken] = useState<string | null>(null);
  const [invitation, setInvitation] = useState<InvitationPreview | null>(null);
  const [verifying, setVerifying] = useState(Boolean(initialToken));
  const [verifyError, setVerifyError] = useState<string | null>(null);

  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [candidateNote, setCandidateNote] = useState('');
  const [documentFile, setDocumentFile] = useState<File | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [acceptedResult, setAcceptedResult] = useState<{
    email: string;
    message: string;
    pendingDrhValidation: boolean;
  } | null>(null);

  const verifyInvitationToken = async (rawToken: string) => {
    const clean = rawToken.trim();
    if (!clean) {
      setVerifyError('Veuillez saisir ou coller votre jeton d’invitation.');
      setInvitation(null);
      setVerifiedToken(null);
      return;
    }

    setVerifying(true);
    setVerifyError(null);
    setSubmitError(null);
    try {
      const res = await apiFetch<{ valid: boolean; invitation: InvitationPreview }>(
        `/api/auth/invitations/verify?token=${encodeURIComponent(clean)}`
      );
      setInvitation(res.invitation);
      setVerifiedToken(clean);
    } catch (err) {
      setInvitation(null);
      setVerifiedToken(null);
      setVerifyError(err instanceof Error ? err.message : 'Lien d’invitation invalide ou expiré.');
    } finally {
      setVerifying(false);
    }
  };

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const urlToken = initialToken || params.get('token') || '';
    if (urlToken) {
      setTokenInput(urlToken);
      void verifyInvitationToken(urlToken);
    }
  }, [initialToken]);

  const handleManualVerify = (e: React.FormEvent) => {
    e.preventDefault();
    void verifyInvitationToken(tokenInput);
  };

  const handleAccept = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!verifiedToken) return;
    setSubmitError(null);

    if (password.length < 8) {
      setSubmitError('Le mot de passe doit contenir au moins 8 caractères.');
      return;
    }
    if (password !== confirmPassword) {
      setSubmitError('Les mots de passe ne correspondent pas.');
      return;
    }

    setSubmitting(true);
    try {
      const docPayload = documentFile ? await fileToUploadPayload(documentFile) : null;
      const res = await apiFetch<{
        accepted?: boolean;
        activated?: boolean;
        pendingDrhValidation?: boolean;
        email: string;
        message: string;
      }>('/api/auth/activate-account', {
        method: 'POST',
        body: JSON.stringify({
          token: verifiedToken,
          password,
          confirmPassword,
          candidateNote: candidateNote.trim() || undefined,
          document: docPayload,
        }),
      });
      setAcceptedResult({
        email: res.email,
        message: res.message,
        pendingDrhValidation: Boolean(res.pendingDrhValidation ?? !res.activated),
      });
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : 'Impossible d’enregistrer votre acceptation.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F4F6F8] flex flex-col">
      <header className="bg-white border-b border-slate-200">
        <div className="max-w-5xl mx-auto px-6 h-16 flex items-center justify-between gap-4">
          <button
            type="button"
            onClick={onBackHome}
            className="flex items-center gap-3 text-left cursor-pointer"
          >
            <img src={LOGO_PATH} alt="MY GESTION by iDEVENIR" className="h-9 w-auto object-contain" />
            <span className="text-base font-bold text-[#123B66] font-display">MY GESTION</span>
          </button>

          <button
            type="button"
            onClick={() => onGoToLogin(invitation?.email || acceptedResult?.email || undefined, false)}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-[#123B66] border border-slate-300 hover:border-[#123B66] rounded-lg cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Aller à la connexion
          </button>
        </div>
      </header>

      <main className="flex-1 flex items-center justify-center p-4 sm:p-6">
        <div className="bg-white border border-slate-200 rounded-xl shadow-sm w-full max-w-xl p-6 sm:p-8 space-y-6">
          <div className="border-b border-slate-200 pb-4">
            <p className="text-xs font-semibold uppercase tracking-wider text-[#F28C28]">
              Intégration institutionnelle · iDEVENIR
            </p>
            <h1 className="text-2xl font-bold text-[#123B66] font-display mt-1">
              Accepter mon invitation MY GESTION
            </h1>
            <p className="text-sm text-slate-600 mt-1">
              Vérifiez le poste proposé, définissez votre mot de passe personnel et transmettez votre acceptation à la DRH.
            </p>
          </div>

          {acceptedResult ? (
            <div className="space-y-4">
              <div className="p-4 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-950 flex items-start gap-3">
                <CheckCircle2 className="w-5 h-5 text-emerald-700 shrink-0 mt-0.5" />
                <div className="space-y-1.5 text-sm">
                  <p className="font-bold">Acceptation enregistrée et transmise à la DRH</p>
                  <p>{acceptedResult.message}</p>
                  <p className="text-xs text-emerald-800">
                    Compte concerné : <strong>{acceptedResult.email}</strong>. Dès que la DRH aura confirmé votre
                    intégration dans son espace, vous pourrez vous connecter et accéder automatiquement à votre
                    tableau de bord dédié.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => onGoToLogin(acceptedResult.email, false)}
                className="w-full py-2.5 bg-[#123B66] hover:bg-[#0D2C4D] text-white text-sm font-semibold rounded-lg inline-flex items-center justify-center gap-2 cursor-pointer"
              >
                Aller à la page de connexion
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          ) : verifying ? (
            <div className="py-10 text-center space-y-3">
              <div className="w-8 h-8 border-2 border-[#123B66] border-t-transparent rounded-full animate-spin mx-auto" />
              <p className="text-sm text-slate-600">Vérification sécurisée de votre invitation en cours...</p>
            </div>
          ) : !invitation ? (
            <div className="space-y-4">
              {verifyError && (
                <div className="p-3.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 text-sm flex items-start gap-2.5">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{verifyError}</span>
                </div>
              )}

              <form onSubmit={handleManualVerify} className="space-y-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Jeton d’invitation reçu sur WhatsApp
                  </label>
                  <input
                    type="text"
                    required
                    value={tokenInput}
                    onChange={(e) => setTokenInput(e.target.value)}
                    placeholder="Collez le jeton figurant dans votre lien d'invitation..."
                    className="w-full px-3.5 py-2.5 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:border-[#123B66]"
                  />
                </div>
                <button
                  type="submit"
                  className="w-full py-2.5 bg-[#123B66] hover:bg-[#0D2C4D] text-white text-sm font-semibold rounded-lg cursor-pointer"
                >
                  Vérifier mon invitation
                </button>
              </form>
            </div>
          ) : (
            <div className="space-y-6">
              <div className="bg-[#F4F6F8] border border-slate-200 rounded-lg p-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs font-bold text-[#123B66]">
                    <ShieldCheck className="w-4 h-4 text-emerald-700" />
                    Invitation individuelle authentifiée
                  </div>
                  <span className="text-xs font-mono font-semibold text-[#123B66]">
                    {invitation.invitation_code}
                  </span>
                </div>

                <div className="grid sm:grid-cols-2 gap-3 text-xs pt-1">
                  <div>
                    <p className="text-slate-500">Candidat invité</p>
                    <p className="font-bold text-slate-900 text-sm">
                      {invitation.first_name} {invitation.last_name}
                    </p>
                  </div>
                  <div>
                    <p className="text-slate-500">Poste proposé (verrouillé)</p>
                    <p className="font-bold text-[#123B66]">
                      {invitation.job_title || ROLE_LABELS[invitation.role]}
                    </p>
                    <p className="text-[11px] text-slate-500">{ROLE_LABELS[invitation.role]}</p>
                  </div>
                  <div className="flex items-center gap-1.5 text-slate-700">
                    <Mail className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                    <span className="truncate">{invitation.email}</span>
                  </div>
                  <div className="flex items-center gap-1.5 text-slate-700">
                    <Phone className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                    <span>{invitation.phone}</span>
                  </div>
                  <div>
                    <p className="text-slate-500">Représentation / Pays (verrouillé)</p>
                    <p className="font-semibold text-slate-800">
                      {invitation.country_flag ? `${invitation.country_flag} ` : ''}
                      {invitation.country_name || 'Administration centrale'}
                    </p>
                  </div>
                  <div className="flex items-start gap-1.5">
                    <Building2 className="w-3.5 h-3.5 text-slate-400 shrink-0 mt-0.5" />
                    <div>
                      <p className="text-slate-500">Département</p>
                      <p className="font-semibold text-slate-800">
                        {invitation.department_name || 'Direction / Sans département'}
                      </p>
                    </div>
                  </div>
                </div>

                {invitation.proposed_by_name && (
                  <p className="text-[11px] text-slate-600 pt-1">
                    Invitation émise par : <strong>{invitation.proposed_by_name}</strong>
                  </p>
                )}

                <div className="flex items-center gap-1.5 text-[11px] text-slate-500 pt-2 border-t border-slate-200">
                  <Clock className="w-3.5 h-3.5" />
                  <span>Lien valable jusqu’au {new Date(invitation.expires_at).toLocaleDateString('fr-FR')}</span>
                </div>
              </div>

              {submitError && (
                <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 text-sm">
                  {submitError}
                </div>
              )}

              <form onSubmit={handleAccept} className="space-y-4">
                <div className="flex items-center gap-2 text-sm font-bold text-[#123B66] font-display">
                  <KeyRound className="w-4 h-4 text-[#F28C28]" />
                  Définir votre mot de passe & transmettre votre acceptation
                </div>

                <div className="grid sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Mot de passe (8 caractères min.)
                    </label>
                    <input
                      type="password"
                      required
                      minLength={8}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Mot de passe sécurisé"
                      className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-[#123B66]"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Confirmer le mot de passe
                    </label>
                    <input
                      type="password"
                      required
                      minLength={8}
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      placeholder="Retapez le mot de passe"
                      className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-[#123B66]"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Informations complémentaires pour la DRH (optionnel)
                  </label>
                  <textarea
                    rows={2}
                    value={candidateNote}
                    onChange={(e) => setCandidateNote(e.target.value)}
                    placeholder="Présentation brève, disponibilités ou précisions utiles..."
                    className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-[#123B66]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Document justificatif / CV / Pièce d’identité (optionnel, max 5 Mo)
                  </label>
                  <label className="flex items-center justify-between gap-3 px-3.5 py-2.5 border border-dashed border-slate-300 rounded-lg cursor-pointer hover:border-[#123B66] bg-[#F4F6F8]/60">
                    <span className="inline-flex items-center gap-2 text-xs text-slate-700 truncate">
                      {documentFile ? (
                        <>
                          <FileText className="w-4 h-4 text-[#123B66] shrink-0" />
                          <span className="truncate font-medium">{documentFile.name}</span>
                        </>
                      ) : (
                        <>
                          <Upload className="w-4 h-4 text-slate-500 shrink-0" />
                          <span>Joindre un PDF, une image ou un document Word</span>
                        </>
                      )}
                    </span>
                    <input
                      type="file"
                      accept=".pdf,.png,.jpg,.jpeg,.webp,.doc,.docx"
                      className="hidden"
                      onChange={(e) => setDocumentFile(e.target.files?.[0] || null)}
                    />
                  </label>
                </div>

                <div className="p-3 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-900">
                  Après soumission, votre compte sera enregistré en attente de confirmation officielle par la DRH
                  d’iDEVENIR. Vous ne pourrez pas modifier le poste ou le pays attribués.
                </div>

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full py-3 bg-[#123B66] hover:bg-[#0D2C4D] disabled:opacity-60 text-white text-sm font-semibold rounded-lg inline-flex items-center justify-center gap-2 cursor-pointer"
                >
                  <UserCheck className="w-4 h-4" />
                  {submitting ? 'Enregistrement en cours...' : 'Enregistrer et transmettre mon acceptation'}
                </button>
              </form>
            </div>
          )}
        </div>
      </main>
    </div>
  );
};
