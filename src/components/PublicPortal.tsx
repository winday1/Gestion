import React, { useEffect, useState } from 'react';
import {
  ArrowRight,
  Briefcase,
  Building2,
  CheckCircle2,
  Globe2,
  KeyRound,
  Lock,
  Mail,
  ShieldCheck,
  Upload,
  UserPlus,
  X,
} from 'lucide-react';
import { apiFetch, fileToUploadPayload, LOGO_PATH } from '../lib/api.ts';
import type { Country, Department, JobOffer, SupabaseSessionTokens, UserProfile } from '../shared/types.ts';
import { CountrySelector } from './CountrySelector.tsx';

type AuthModalMode = 'closed' | 'login' | 'register' | 'verify' | 'forgot' | 'reset' | 'bootstrap' | 'activate';

interface PublicOverviewResponse {
  countries: Pick<Country, 'id' | 'name' | 'official_name' | 'code' | 'flag_emoji' | 'dial_code' | 'description'>[];
  departments: Pick<Department, 'id' | 'name' | 'slug' | 'description'>[];
  stats: {
    countriesCount: number;
    departmentsCount: number;
    openOffersCount: number;
    activeMembersCount: number;
    activeProjectsCount: number;
  };
}

interface Props {
  onAuthenticated: (token: string, user: UserProfile, supabaseSession?: SupabaseSessionTokens) => void;
  onGoToActivate?: (token?: string) => void;
  prefillEmail?: string | null;
  justActivated?: boolean;
}

export const PublicPortal: React.FC<Props> = ({
  onAuthenticated,
  onGoToActivate,
  prefillEmail,
  justActivated,
}) => {
  const [overview, setOverview] = useState<PublicOverviewResponse | null>(null);
  const [activeCountries, setActiveCountries] = useState<
    Pick<Country, 'id' | 'name' | 'official_name' | 'code' | 'flag_emoji' | 'dial_code' | 'description'>[]
  >([]);
  const [offers, setOffers] = useState<JobOffer[]>([]);
  const [bootstrapStatus, setBootstrapStatus] = useState<{ drhInitialized: boolean; passcodeRequired: boolean }>({
    drhInitialized: true,
    passcodeRequired: false,
  });
  const [loading, setLoading] = useState(true);

  const [authMode, setAuthMode] = useState<AuthModalMode>('closed');
  const [authError, setAuthError] = useState<string | null>(null);
  const [authSuccess, setAuthSuccess] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // Login form
  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');

  // Register form (NO role field!)
  const [regFirstName, setRegFirstName] = useState('');
  const [regLastName, setRegLastName] = useState('');
  const [regEmail, setRegEmail] = useState('');
  const [regPhone, setRegPhone] = useState('');
  const [regCountryId, setRegCountryId] = useState<string>('');
  const [regPassword, setRegPassword] = useState('');
  const [regConfirmPassword, setRegConfirmPassword] = useState('');

  // Verification form
  const [verifyEmail, setVerifyEmail] = useState('');
  const [verifyCode, setVerifyCode] = useState('');
  const [previewVerificationCode, setPreviewVerificationCode] = useState<string | null>(null);

  // Activation form (WhatsApp invitation)
  const [activateToken, setActivateToken] = useState('');
  const [activatePassword, setActivatePassword] = useState('');
  const [activateConfirm, setActivateConfirm] = useState('');

  // Forgot / Reset form
  const [forgotEmail, setForgotEmail] = useState('');
  const [resetEmail, setResetEmail] = useState('');
  const [resetCode, setResetCode] = useState('');
  const [resetPassword, setResetPassword] = useState('');
  const [resetConfirm, setResetConfirm] = useState('');

  // Bootstrap DRH form (first-run setup)
  const [bootFirstName, setBootFirstName] = useState('');
  const [bootLastName, setBootLastName] = useState('');
  const [bootEmail, setBootEmail] = useState('');
  const [bootPhone, setBootPhone] = useState('');
  const [bootCountryId, setBootCountryId] = useState<string>('');
  const [bootPassword, setBootPassword] = useState('');
  const [bootConfirm, setBootConfirm] = useState('');
  const [bootPasscode, setBootPasscode] = useState('');

  // Public Job Application modal
  const [selectedOffer, setSelectedOffer] = useState<JobOffer | null>(null);
  const [appFirstName, setAppFirstName] = useState('');
  const [appLastName, setAppLastName] = useState('');
  const [appEmail, setAppEmail] = useState('');
  const [appPhone, setAppPhone] = useState('');
  const [appCountryId, setAppCountryId] = useState<string>('');
  const [appCoverLetter, setAppCoverLetter] = useState('');
  const [appCvFile, setAppCvFile] = useState<File | null>(null);
  const [appMessage, setAppMessage] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const refreshActiveCountries = async () => {
    try {
      const res = await apiFetch<{
        countries: Pick<Country, 'id' | 'name' | 'official_name' | 'code' | 'flag_emoji' | 'dial_code' | 'description'>[];
      }>('/api/public/countries');
      setActiveCountries(res.countries || []);
    } catch (err) {
      console.error(err);
    }
  };

  const loadPublicData = async () => {
    setLoading(true);
    try {
      const [ov, off, boot, pc] = await Promise.all([
        apiFetch<PublicOverviewResponse>('/api/public/overview'),
        apiFetch<{ offers: JobOffer[] }>('/api/public/offers'),
        apiFetch<{ drhInitialized: boolean; passcodeRequired: boolean }>('/api/auth/bootstrap-status'),
        apiFetch<{
          countries: Pick<
            Country,
            'id' | 'name' | 'official_name' | 'code' | 'flag_emoji' | 'dial_code' | 'description'
          >[];
        }>('/api/public/countries'),
      ]);
      setOverview(ov);
      setOffers(off.offers);
      setBootstrapStatus(boot);
      setActiveCountries(pc.countries || ov.countries || []);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadPublicData();
    const params = new URLSearchParams(window.location.search);
    const t = params.get('token');
    if (t) {
      if (onGoToActivate) {
        onGoToActivate(t);
      } else {
        setActivateToken(t);
        setAuthMode('activate');
      }
      return;
    }
    const activatedParam = params.get('activated') === '1' || Boolean(justActivated);
    const emailParam = params.get('email') || prefillEmail || '';
    if (activatedParam) {
      setLoginEmail(emailParam);
      setAuthSuccess('Votre compte a été confirmé. Connectez-vous pour accéder à votre tableau de bord personnel.');
      setAuthMode('login');
    } else if (emailParam) {
      setLoginEmail(emailParam);
      setAuthMode('login');
    }
  }, [prefillEmail, justActivated]);

  const handleActivateAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setSubmitting(true);
    try {
      const data = await apiFetch<{
        activated?: boolean;
        pendingDrhValidation?: boolean;
        email?: string;
        message: string;
      }>('/api/auth/activate-account', {
        method: 'POST',
        body: JSON.stringify({
          token: activateToken,
          password: activatePassword,
          confirmPassword: activateConfirm,
        }),
      });
      setAuthSuccess(data.message);
      setLoginEmail(data.email || '');
      if (data.activated && !data.pendingDrhValidation) {
        setAuthMode('login');
      }
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Erreur lors de l’acceptation de l’invitation.');
    } finally {
      setSubmitting(false);
    }
  };

  const openAuth = (mode: AuthModalMode) => {
    setAuthError(null);
    setAuthSuccess(null);
    setAuthMode(mode);
    if (mode === 'register' || mode === 'bootstrap') {
      void refreshActiveCountries();
    }
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setSubmitting(true);
    try {
      const data = await apiFetch<{
        token: string;
        user: UserProfile;
        supabaseSession?: SupabaseSessionTokens;
      }>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email: loginEmail, password: loginPassword }),
      });
      onAuthenticated(data.token, data.user, data.supabaseSession);
    } catch (err) {
      const eObj = err as Error & { needsVerification?: boolean; email?: string };
      if (eObj.needsVerification && eObj.email) {
        setVerifyEmail(eObj.email);
        setAuthError(eObj.message);
        setAuthMode('verify');
      } else {
        setAuthError(eObj.message);
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    if (!regCountryId) {
      setAuthError('Veuillez sélectionner une représentation nationale iDEVENIR active.');
      return;
    }
    setSubmitting(true);
    try {
      const data = await apiFetch<{
        message: string;
        requiresVerification: boolean;
        email: string;
        verificationPreviewCode?: string;
      }>('/api/auth/register', {
        method: 'POST',
        body: JSON.stringify({
          firstName: regFirstName,
          lastName: regLastName,
          email: regEmail,
          phone: regPhone,
          countryId: Number(regCountryId),
          password: regPassword,
          confirmPassword: regConfirmPassword,
        }),
      });
      setVerifyEmail(data.email);
      setPreviewVerificationCode(data.verificationPreviewCode || null);
      setAuthSuccess(data.message);
      setAuthMode('verify');
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Erreur lors de l’inscription.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleVerifyEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setSubmitting(true);
    try {
      const data = await apiFetch<{ token: string; user: UserProfile }>('/api/auth/verify-email', {
        method: 'POST',
        body: JSON.stringify({ email: verifyEmail, code: verifyCode }),
      });
      onAuthenticated(data.token, data.user);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Code invalide.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleForgotPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setSubmitting(true);
    try {
      const data = await apiFetch<{ message: string }>('/api/auth/forgot-password', {
        method: 'POST',
        body: JSON.stringify({ email: forgotEmail }),
      });
      setAuthSuccess(data.message);
      setResetEmail(forgotEmail);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Erreur lors de la demande.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setSubmitting(true);
    try {
      const data = await apiFetch<{ message: string }>('/api/auth/reset-password', {
        method: 'POST',
        body: JSON.stringify({
          email: resetEmail,
          code: resetCode,
          newPassword: resetPassword,
          confirmPassword: resetConfirm,
        }),
      });
      setAuthSuccess(data.message);
      setLoginEmail(resetEmail);
      setAuthMode('login');
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Erreur de réinitialisation.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleBootstrapDrh = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setSubmitting(true);
    try {
      const data = await apiFetch<{ token: string; user: UserProfile }>('/api/auth/bootstrap-drh', {
        method: 'POST',
        body: JSON.stringify({
          firstName: bootFirstName,
          lastName: bootLastName,
          email: bootEmail,
          phone: bootPhone,
          countryId: bootCountryId ? Number(bootCountryId) : null,
          password: bootPassword,
          confirmPassword: bootConfirm,
          passcode: bootPasscode || undefined,
        }),
      });
      onAuthenticated(data.token, data.user);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Erreur lors de l’initialisation DRH.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleApplySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedOffer) return;
    setAppMessage(null);
    if (!appCountryId) {
      setAppMessage({ type: 'err', text: 'Veuillez sélectionner une représentation nationale iDEVENIR active.' });
      return;
    }
    setSubmitting(true);
    try {
      let cvFile = null;
      if (appCvFile) {
        cvFile = await fileToUploadPayload(appCvFile);
      }
      const res = await apiFetch<{ message: string }>('/api/public/apply', {
        method: 'POST',
        body: JSON.stringify({
          offerId: selectedOffer.id,
          firstName: appFirstName,
          lastName: appLastName,
          email: appEmail,
          phone: appPhone,
          countryId: Number(appCountryId),
          coverLetter: appCoverLetter,
          cvFile,
        }),
      });
      setAppMessage({ type: 'ok', text: res.message });
      setAppFirstName('');
      setAppLastName('');
      setAppEmail('');
      setAppPhone('');
      setAppCoverLetter('');
      setAppCvFile(null);
    } catch (err) {
      setAppMessage({ type: 'err', text: err instanceof Error ? err.message : 'Erreur lors de la soumission.' });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F4F6F8] text-slate-900 flex flex-col">
      {/* Top Bar Contract: 3 zones separated by gap-8 */}
      <header className="sticky top-0 z-30 bg-white border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-6 h-16 flex items-center justify-between gap-8">
          <a href="#accueil" className="text-lg font-bold tracking-tight text-[#123B66] whitespace-nowrap shrink-0 font-display">
            MY GESTION
          </a>

          <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-slate-600">
            <a href="#gouvernance" className="hover:text-[#123B66] transition-colors whitespace-nowrap shrink-0">
              Gouvernance
            </a>
            <a href="#representations" className="hover:text-[#123B66] transition-colors whitespace-nowrap shrink-0">
              Représentations
            </a>
            <a href="#departements" className="hover:text-[#123B66] transition-colors whitespace-nowrap shrink-0">
              Départements
            </a>
            <a href="#recrutement" className="hover:text-[#123B66] transition-colors whitespace-nowrap shrink-0">
              Recrutement
            </a>
          </nav>

          <div className="shrink-0">
            <button
              type="button"
              onClick={() => openAuth(bootstrapStatus.drhInitialized ? 'login' : 'bootstrap')}
              className="px-4 py-2 text-sm font-semibold text-white bg-[#123B66] hover:bg-[#0D2C4D] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {bootstrapStatus.drhInitialized ? 'Connexion' : 'Initialiser la DRH'}
            </button>
          </div>
        </div>
      </header>

      {/* First-run setup banner if DRH not yet initialized */}
      {!loading && !bootstrapStatus.drhInitialized && (
        <div className="bg-[#123B66] text-white border-b border-[#0D2C4D]">
          <div className="max-w-7xl mx-auto px-6 py-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 text-sm">
            <div className="flex items-center gap-2.5">
              <ShieldCheck className="w-4 h-4 text-[#F28C28] shrink-0" />
              <span>
                Premier démarrage : l’espace Administrateur Principal (DRH) n’est pas encore activé.
              </span>
            </div>
            <button
              type="button"
              onClick={() => openAuth('bootstrap')}
              className="px-3.5 py-1.5 bg-[#F28C28] hover:bg-[#DC7A19] text-white text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer self-start sm:self-auto"
            >
              Configurer le compte DRH
            </button>
          </div>
        </div>
      )}

      {/* Hero Section */}
      <section id="accueil" className="bg-white border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-6 py-14 lg:py-20 grid lg:grid-cols-12 gap-12 items-center">
          <div className="lg:col-span-7 space-y-6">
            <p className="text-xs font-semibold tracking-wider uppercase text-[#F28C28]">
              Plateforme institutionnelle · iDEVENIR
            </p>
            <h1 className="text-3xl sm:text-5xl font-extrabold text-[#123B66] tracking-tight leading-[1.12] text-balance font-display">
              Organiser aujourd’hui, structurer demain.
            </h1>
            <p className="text-base sm:text-lg text-slate-600 leading-relaxed max-w-2xl">
              MY GESTION centralise la gouvernance administrative, la gestion des ressources humaines, le suivi des missions
              et la coordination des représentations nationales de l’organisation iDEVENIR.
            </p>

            <div className="flex flex-wrap items-center gap-4 pt-2">
              <button
                type="button"
                onClick={() => openAuth('login')}
                className="inline-flex items-center gap-2 px-6 py-3 bg-[#123B66] hover:bg-[#0D2C4D] text-white text-sm font-semibold rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                Accéder à mon espace
                <ArrowRight className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => (onGoToActivate ? onGoToActivate() : openAuth('activate'))}
                className="inline-flex items-center gap-2 px-5 py-3 bg-white border border-slate-300 hover:border-[#123B66] text-[#123B66] text-sm font-semibold rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <KeyRound className="w-4 h-4" />
                Activer mon invitation
              </button>
            </div>
          </div>

          <div className="lg:col-span-5 flex flex-col items-center justify-center bg-[#F4F6F8] border border-slate-200 rounded-xl p-8">
            <img
              src={LOGO_PATH}
              alt="Logo officiel MY GESTION by iDEVENIR — Organiser aujourd'hui, structurer demain."
              referrerPolicy="no-referrer"
              className="w-full max-w-sm h-auto object-contain"
            />
          </div>
        </div>

        {/* Full-width 4-column Institutional Metrics Strip */}
        <div className="border-t border-slate-200 bg-[#F4F6F8]">
          <div className="max-w-7xl mx-auto px-6 py-8 grid grid-cols-2 lg:grid-cols-4 gap-6">
            <div className="bg-white border border-slate-200 rounded-lg p-5">
              <p className="text-xs font-medium text-slate-500">Représentations nationales</p>
              <p className="mt-1 text-3xl font-bold text-[#123B66] tabular-nums font-display">
                {overview ? overview.stats.countriesCount : '—'}
              </p>
            </div>
            <div className="bg-white border border-slate-200 rounded-lg p-5">
              <p className="text-xs font-medium text-slate-500">Départements structurés</p>
              <p className="mt-1 text-3xl font-bold text-[#123B66] tabular-nums font-display">
                {overview ? overview.stats.departmentsCount : '—'}
              </p>
            </div>
            <div className="bg-white border border-slate-200 rounded-lg p-5">
              <p className="text-xs font-medium text-slate-500">Membres actifs enregistrés</p>
              <p className="mt-1 text-3xl font-bold text-[#123B66] tabular-nums font-display">
                {overview ? overview.stats.activeMembersCount : '—'}
              </p>
            </div>
            <div className="bg-white border border-slate-200 rounded-lg p-5">
              <p className="text-xs font-medium text-slate-500">Postes ouverts au recrutement</p>
              <p className="mt-1 text-3xl font-bold text-[#F28C28] tabular-nums font-display">
                {overview ? overview.stats.openOffersCount : '—'}
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Governance & Role Architecture */}
      <section id="gouvernance" className="max-w-7xl mx-auto px-6 py-16 w-full">
        <div className="max-w-2xl mb-10">
          <h2 className="text-2xl sm:text-3xl font-bold text-[#123B66] tracking-tight font-display">
            Architecture de gouvernance et séparation des accès
          </h2>
          <p className="mt-2 text-slate-600">
            Chaque niveau hiérarchique dispose d’un périmètre strictement cloisonné et vérifié côté serveur.
          </p>
        </div>

        <div className="grid md:grid-cols-2 lg:grid-cols-4 gap-6">
          <div className="bg-white border border-slate-200 rounded-lg p-6 space-y-3">
            <p className="text-xs font-semibold text-[#F28C28]">01 · Administration centrale</p>
            <h3 className="text-lg font-bold text-[#123B66] font-display">DRH</h3>
            <p className="text-sm text-slate-600 leading-relaxed">
              Administratrice principale unique. Supervision globale des pays, départements, nominations, recrutements et
              validation finale des rapports.
            </p>
          </div>
          <div className="bg-white border border-slate-200 rounded-lg p-6 space-y-3">
            <p className="text-xs font-semibold text-[#F28C28]">02 · Coordination territoriale</p>
            <h3 className="text-lg font-bold text-[#123B66] font-display">Président national</h3>
            <p className="text-sm text-slate-600 leading-relaxed">
              Pilotage exclusif de sa représentation nationale, coordination des départements locaux, propositions de
              nominations et demandes d’intégration.
            </p>
          </div>
          <div className="bg-white border border-slate-200 rounded-lg p-6 space-y-3">
            <p className="text-xs font-semibold text-[#F28C28]">03 · Direction métier</p>
            <h3 className="text-lg font-bold text-[#123B66] font-display">Responsable départemental</h3>
            <p className="text-sm text-slate-600 leading-relaxed">
              Gestion de son équipe, attribution ciblée des missions, suivi des objectifs et validation de premier niveau
              des rapports du département.
            </p>
          </div>
          <div className="bg-white border border-slate-200 rounded-lg p-6 space-y-3">
            <p className="text-xs font-semibold text-[#F28C28]">04 · Exécution opérationnelle</p>
            <h3 className="text-lg font-bold text-[#123B66] font-display">Membre</h3>
            <p className="text-sm text-slate-600 leading-relaxed">
              Espace personnel dédié : missions et tâches attribuées, soumission de rapports, annonces ciblées et
              inscriptions iDEVENIR ACADEMY.
            </p>
          </div>
        </div>
      </section>

      {/* Countries */}
      <section id="representations" className="bg-white border-y border-slate-200">
        <div className="max-w-7xl mx-auto px-6 py-16">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-10">
            <div>
              <h2 className="text-2xl sm:text-3xl font-bold text-[#123B66] tracking-tight font-display">
                Représentations nationales actives
              </h2>
              <p className="mt-2 text-slate-600">
                Présence territoriale coordonnée sous l’égide des présidences nationales.
              </p>
            </div>
            <div className="flex items-center gap-2 text-xs text-slate-500">
              <Globe2 className="w-4 h-4 text-[#123B66]" />
              <span>Données en direct de l’annuaire institutionnel</span>
            </div>
          </div>

          {(overview?.countries || []).length === 0 ? (
            <div className="border border-slate-200 rounded-lg p-8 bg-[#F4F6F8] text-center">
              <Globe2 className="w-8 h-8 text-slate-400 mx-auto mb-3" />
              <p className="font-semibold text-[#123B66]">Aucune représentation nationale active enregistrée</p>
              <p className="text-sm text-slate-600 mt-1">
                Les représentations iDEVENIR sont créées et activées officiellement par la Direction des Ressources Humaines.
              </p>
            </div>
          ) : (
            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-5">
              {(overview?.countries || []).map((c) => (
                <div key={c.id} className="border border-slate-200 rounded-lg p-5 bg-[#F4F6F8]/50">
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <span className="text-2xl shrink-0" aria-hidden="true">
                        {c.flag_emoji}
                      </span>
                      <div className="min-w-0">
                        <h3 className="font-bold text-[#123B66] font-display truncate">{c.name}</h3>
                        {c.official_name && c.official_name !== c.name && (
                          <p className="text-[11px] text-slate-500 truncate">{c.official_name}</p>
                        )}
                      </div>
                    </div>
                    <span className="text-xs font-mono text-slate-500 shrink-0">
                      {c.code}
                      {c.dial_code ? ` · ${c.dial_code}` : ''}
                    </span>
                  </div>
                  {c.description && <p className="mt-3 text-sm text-slate-600">{c.description}</p>}
                </div>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* Departments */}
      <section id="departements" className="max-w-7xl mx-auto px-6 py-16 w-full">
        <div className="max-w-2xl mb-10">
          <h2 className="text-2xl sm:text-3xl font-bold text-[#123B66] tracking-tight font-display">
            Départements opérationnels et fonctionnels
          </h2>
          <p className="mt-2 text-slate-600">
            Chaque pôle métier dispose de son espace cloisonné, de ses objectifs et de ses archives documentaires.
          </p>
        </div>

        <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-5">
          {(overview?.departments || []).map((dept, index) => (
            <div key={dept.id} className="bg-white border border-slate-200 rounded-lg p-5 flex flex-col justify-between">
              <div>
                <p className="text-xs font-mono text-slate-400 tabular-nums">
                  {String(index + 1).padStart(2, '0')}.
                </p>
                <h3 className="mt-1 font-bold text-[#123B66] font-display flex items-center gap-2">
                  <Building2 className="w-4 h-4 text-[#F28C28] shrink-0" />
                  <span>{dept.name}</span>
                </h3>
                <p className="mt-2 text-sm text-slate-600 leading-relaxed">{dept.description}</p>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Public Recruitment */}
      <section id="recrutement" className="bg-white border-t border-slate-200">
        <div className="max-w-7xl mx-auto px-6 py-16">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-10">
            <div>
              <h2 className="text-2xl sm:text-3xl font-bold text-[#123B66] tracking-tight font-display">
                Campagnes de recrutement ouvertes
              </h2>
              <p className="mt-2 text-slate-600">
                Consultez les appels à candidatures publiés par la Direction des Ressources Humaines d’iDEVENIR.
              </p>
            </div>
          </div>

          {offers.length === 0 ? (
            <div className="border border-slate-200 rounded-lg p-8 bg-[#F4F6F8] text-center">
              <Briefcase className="w-8 h-8 text-slate-400 mx-auto mb-3" />
              <p className="font-semibold text-[#123B66]">Aucune campagne ouverte actuellement</p>
              <p className="text-sm text-slate-600 mt-1">
                Consultez régulièrement cette page pour découvrir les prochaines campagnes publiées par la Direction des Ressources Humaines.
              </p>
            </div>
          ) : (
            <div className="grid md:grid-cols-2 gap-6">
              {offers.map((offer) => (
                <div
                  key={offer.id}
                  className="border border-slate-200 rounded-lg p-6 bg-white flex flex-col justify-between gap-5"
                >
                  <div>
                    <div className="flex items-center gap-2 text-xs text-slate-500">
                      <span>
                        {offer.country_flag ? `${offer.country_flag} ` : ''}
                        {offer.country_name || 'International'}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{offer.department_name || 'Multidépartement'}</span>
                      <span aria-hidden="true">·</span>
                      <span className="tabular-nums">{offer.positions_count} poste(s)</span>
                    </div>
                    <h3 className="mt-2 text-lg font-bold text-[#123B66] font-display">{offer.title}</h3>
                    <p className="mt-2 text-sm text-slate-600 leading-relaxed">{offer.description}</p>
                    <p className="mt-3 text-xs text-slate-500">
                      <span className="font-semibold text-slate-700">Compétences :</span> {offer.skills}
                    </p>
                  </div>

                  <div className="flex items-center justify-between pt-4 border-t border-slate-100">
                    <span className="text-xs font-medium text-slate-500">{offer.contract_type}</span>
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedOffer(offer);
                        setAppMessage(null);
                        setAppCountryId(offer.country_id ? String(offer.country_id) : '');
                        void refreshActiveCountries();
                      }}
                      className="px-4 py-2 bg-[#F28C28] hover:bg-[#DC7A19] text-white text-xs font-semibold rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0"
                    >
                      Postuler
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* Quiet Footer */}
      <footer className="mt-auto bg-[#123B66] text-white">
        <div className="max-w-7xl mx-auto px-6 py-8 flex flex-col sm:flex-row items-center justify-between gap-4 text-sm">
          <div>
            <span className="font-bold font-display">MY GESTION</span>{' '}
            <span className="text-slate-300">by iDEVENIR · Organiser aujourd’hui, structurer demain.</span>
          </div>
          <p className="text-xs text-slate-300">© {new Date().getFullYear()} iDEVENIR. Tous droits réservés.</p>
        </div>
      </footer>

      {/* AUTHENTICATION MODAL */}
      {authMode !== 'closed' && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-lg p-6 sm:p-8 shadow-xl my-8">
            <div className="flex items-start justify-between gap-4 mb-6">
              <div>
                <p className="text-xs font-semibold text-[#F28C28]">MY GESTION by iDEVENIR</p>
                <h2 className="text-xl font-bold text-[#123B66] font-display mt-0.5">
                  {authMode === 'login' && 'Connexion sécurisée'}
                  {authMode === 'register' && 'Inscription membre'}
                  {authMode === 'verify' && 'Vérification du compte'}
                  {authMode === 'forgot' && 'Mot de passe oublié'}
                  {authMode === 'reset' && 'Réinitialiser le mot de passe'}
                  {authMode === 'bootstrap' && 'Initialisation du compte DRH'}
                  {authMode === 'activate' && 'Activation de votre compte institutionnel'}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setAuthMode('closed')}
                aria-label="Fermer"
                className="p-2 text-slate-400 hover:text-slate-700 rounded-lg cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {authError && (
              <div className="mb-4 p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 text-sm">
                {authError}
              </div>
            )}
            {authSuccess && (
              <div className="mb-4 p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 text-sm">
                {authSuccess}
              </div>
            )}

            {authMode === 'activate' && (
              <form onSubmit={handleActivateAccount} className="space-y-4">
                <p className="text-xs text-slate-600 bg-emerald-50 p-3 rounded-lg border border-emerald-200">
                  Votre demande d’intégration a été approuvée par la DRH. Définissez votre mot de passe pour activer définitivement votre compte MY GESTION.
                </p>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Jeton d’activation sécurisé</label>
                  <input
                    type="text"
                    required
                    value={activateToken}
                    onChange={(e) => setActivateToken(e.target.value)}
                    className="w-full px-3.5 py-2 text-sm font-mono border border-slate-300 rounded-lg bg-slate-50"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Nouveau mot de passe (8 caractères minimum)</label>
                  <input
                    type="password"
                    required
                    minLength={8}
                    value={activatePassword}
                    onChange={(e) => setActivatePassword(e.target.value)}
                    className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-[#123B66]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Confirmer le mot de passe</label>
                  <input
                    type="password"
                    required
                    minLength={8}
                    value={activateConfirm}
                    onChange={(e) => setActivateConfirm(e.target.value)}
                    className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-[#123B66]"
                  />
                </div>
                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full py-2.5 bg-[#123B66] hover:bg-[#0D2C4D] disabled:opacity-60 text-white text-sm font-semibold rounded-lg transition-colors cursor-pointer"
                >
                  {submitting ? 'Activation en cours...' : 'Activer mon compte et me connecter'}
                </button>
              </form>
            )}

            {authMode === 'login' && (
              <form onSubmit={handleLogin} className="space-y-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">Adresse e-mail</label>
                  <input
                    type="email"
                    required
                    value={loginEmail}
                    onChange={(e) => setLoginEmail(e.target.value)}
                    placeholder="nom@idevenir.org"
                    className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-[#123B66]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">Mot de passe</label>
                  <input
                    type="password"
                    required
                    value={loginPassword}
                    onChange={(e) => setLoginPassword(e.target.value)}
                    className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-[#123B66]"
                  />
                </div>
                <div className="flex items-center justify-between text-xs">
                  <button
                    type="button"
                    onClick={() => openAuth('forgot')}
                    className="text-[#123B66] hover:underline font-medium cursor-pointer"
                  >
                    Mot de passe oublié ?
                  </button>
                  <button
                    type="button"
                    onClick={() => openAuth('verify')}
                    className="text-slate-600 hover:underline cursor-pointer"
                  >
                    Vérifier un compte
                  </button>
                </div>
                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full py-2.5 bg-[#123B66] hover:bg-[#0D2C4D] disabled:opacity-60 text-white text-sm font-semibold rounded-lg transition-colors cursor-pointer"
                >
                  {submitting ? 'Connexion en cours...' : 'Se connecter'}
                </button>
                <div className="pt-3 border-t border-slate-200 text-center text-xs text-slate-600">
                  Vous avez reçu un lien d’activation de la DRH ?{' '}
                  <button
                    type="button"
                    onClick={() => {
                      setAuthMode('closed');
                      if (onGoToActivate) onGoToActivate();
                      else openAuth('activate');
                    }}
                    className="font-semibold text-[#F28C28] hover:underline cursor-pointer"
                  >
                    Activer mon compte
                  </button>
                </div>
              </form>
            )}

            {authMode === 'register' && (
              <form onSubmit={handleRegister} className="space-y-3.5">
                <p className="text-xs text-slate-600 bg-[#F4F6F8] p-3 rounded-lg border border-slate-200">
                  Votre rôle, département et niveau d’accès seront attribués exclusivement par la Direction des Ressources
                  Humaines après validation de votre compte.
                </p>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Prénom</label>
                    <input
                      type="text"
                      required
                      value={regFirstName}
                      onChange={(e) => setRegFirstName(e.target.value)}
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-[#123B66]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Nom</label>
                    <input
                      type="text"
                      required
                      value={regLastName}
                      onChange={(e) => setRegLastName(e.target.value)}
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-[#123B66]"
                    />
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Adresse e-mail</label>
                    <input
                      type="email"
                      required
                      value={regEmail}
                      onChange={(e) => setRegEmail(e.target.value)}
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-[#123B66]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Téléphone</label>
                    <input
                      type="tel"
                      required
                      value={regPhone}
                      onChange={(e) => setRegPhone(e.target.value)}
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-[#123B66]"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Représentation nationale iDEVENIR
                  </label>
                  {activeCountries.length === 0 ? (
                    <div className="p-2.5 text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg">
                      Aucune représentation nationale active n’est disponible pour le moment.
                    </div>
                  ) : (
                    <CountrySelector
                      mode="representations"
                      required
                      value={regCountryId}
                      representations={activeCountries}
                      onChange={(val) => setRegCountryId(val)}
                      placeholder="Sélectionner une représentation iDEVENIR active..."
                    />
                  )}
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Mot de passe (8 car. min)</label>
                    <input
                      type="password"
                      required
                      minLength={8}
                      value={regPassword}
                      onChange={(e) => setRegPassword(e.target.value)}
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-[#123B66]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Confirmation</label>
                    <input
                      type="password"
                      required
                      minLength={8}
                      value={regConfirmPassword}
                      onChange={(e) => setRegConfirmPassword(e.target.value)}
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-[#123B66]"
                    />
                  </div>
                </div>
                <button
                  type="submit"
                  disabled={submitting || activeCountries.length === 0}
                  className="w-full py-2.5 bg-[#123B66] hover:bg-[#0D2C4D] disabled:opacity-60 text-white text-sm font-semibold rounded-lg transition-colors cursor-pointer"
                >
                  {submitting ? 'Enregistrement...' : 'S’inscrire'}
                </button>
                <div className="pt-2 text-center text-sm text-slate-600">
                  Déjà inscrit(e) ?{' '}
                  <button
                    type="button"
                    onClick={() => openAuth('login')}
                    className="font-semibold text-[#123B66] hover:underline cursor-pointer"
                  >
                    Se connecter
                  </button>
                </div>
              </form>
            )}

            {authMode === 'verify' && (
              <form onSubmit={handleVerifyEmail} className="space-y-4">
                {previewVerificationCode && (
                  <div className="p-3 rounded-lg bg-amber-50 border border-amber-200 text-amber-900 text-xs">
                    Code de vérification généré pour l’activation de votre compte :{' '}
                    <span className="font-mono font-bold text-sm">{previewVerificationCode}</span>
                  </div>
                )}
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Adresse e-mail</label>
                  <input
                    type="email"
                    required
                    value={verifyEmail}
                    onChange={(e) => setVerifyEmail(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Code à 6 chiffres</label>
                  <input
                    type="text"
                    required
                    value={verifyCode}
                    onChange={(e) => setVerifyCode(e.target.value)}
                    placeholder="123456"
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
                  />
                </div>
                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full py-2.5 bg-[#123B66] hover:bg-[#0D2C4D] text-white text-sm font-semibold rounded-lg cursor-pointer"
                >
                  {submitting ? 'Vérification...' : 'Valider et activer mon compte'}
                </button>
              </form>
            )}

            {authMode === 'forgot' && (
              <form onSubmit={handleForgotPassword} className="space-y-4">
                <p className="text-xs text-slate-600">
                  Saisissez votre adresse e-mail. Une notification sera transmise à la DRH afin d’émettre un code
                  temporaire de réinitialisation.
                </p>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Adresse e-mail</label>
                  <div className="relative">
                    <Mail className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
                    <input
                      type="email"
                      required
                      value={forgotEmail}
                      onChange={(e) => setForgotEmail(e.target.value)}
                      className="w-full pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-lg"
                    />
                  </div>
                </div>
                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full py-2.5 bg-[#123B66] hover:bg-[#0D2C4D] text-white text-sm font-semibold rounded-lg cursor-pointer"
                >
                  Envoyer la demande
                </button>
                <div className="flex justify-between text-xs pt-2">
                  <button type="button" onClick={() => openAuth('reset')} className="text-[#F28C28] font-semibold hover:underline cursor-pointer">
                    J’ai déjà un code de réinitialisation
                  </button>
                  <button type="button" onClick={() => openAuth('login')} className="text-slate-600 hover:underline cursor-pointer">
                    Retour
                  </button>
                </div>
              </form>
            )}

            {authMode === 'reset' && (
              <form onSubmit={handleResetPassword} className="space-y-3.5">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Adresse e-mail</label>
                  <input
                    type="email"
                    required
                    value={resetEmail}
                    onChange={(e) => setResetEmail(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Code reçu de la DRH</label>
                  <div className="relative">
                    <KeyRound className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                    <input
                      type="text"
                      required
                      value={resetCode}
                      onChange={(e) => setResetCode(e.target.value)}
                      className="w-full pl-9 pr-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
                    />
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Nouveau mot de passe</label>
                    <input
                      type="password"
                      required
                      minLength={8}
                      value={resetPassword}
                      onChange={(e) => setResetPassword(e.target.value)}
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Confirmation</label>
                    <input
                      type="password"
                      required
                      minLength={8}
                      value={resetConfirm}
                      onChange={(e) => setResetConfirm(e.target.value)}
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                    />
                  </div>
                </div>
                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full py-2.5 bg-[#123B66] hover:bg-[#0D2C4D] text-white text-sm font-semibold rounded-lg cursor-pointer"
                >
                  Réinitialiser mon mot de passe
                </button>
              </form>
            )}

            {authMode === 'bootstrap' && (
              <form onSubmit={handleBootstrapDrh} className="space-y-3.5">
                <div className="p-3 rounded-lg bg-[#F4F6F8] border border-slate-200 text-xs text-slate-700 flex items-start gap-2">
                  <Lock className="w-4 h-4 text-[#123B66] shrink-0 mt-0.5" />
                  <span>
                    Configuration unique du compte <strong>DRH — Administrateur principal</strong>. Une fois ce compte
                    créé, cette opération est définitivement verrouillée.
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Prénom</label>
                    <input
                      type="text"
                      required
                      value={bootFirstName}
                      onChange={(e) => setBootFirstName(e.target.value)}
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Nom</label>
                    <input
                      type="text"
                      required
                      value={bootLastName}
                      onChange={(e) => setBootLastName(e.target.value)}
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                    />
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">E-mail DRH</label>
                    <input
                      type="email"
                      required
                      value={bootEmail}
                      onChange={(e) => setBootEmail(e.target.value)}
                      placeholder="drh@idevenir.org"
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Téléphone</label>
                    <input
                      type="tel"
                      required
                      value={bootPhone}
                      onChange={(e) => setBootPhone(e.target.value)}
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Représentation de rattachement</label>
                  <CountrySelector
                    mode="representations"
                    allowEmpty
                    emptyLabel="Administration centrale (optionnel)"
                    value={bootCountryId}
                    representations={activeCountries}
                    onChange={(val) => setBootCountryId(val)}
                    placeholder="Administration centrale (optionnel)..."
                  />
                </div>
                {bootstrapStatus.passcodeRequired && (
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Code secret d’activation DRH</label>
                    <input
                      type="password"
                      required
                      value={bootPasscode}
                      onChange={(e) => setBootPasscode(e.target.value)}
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                    />
                  </div>
                )}
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Mot de passe (8+ car.)</label>
                    <input
                      type="password"
                      required
                      minLength={8}
                      value={bootPassword}
                      onChange={(e) => setBootPassword(e.target.value)}
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Confirmation</label>
                    <input
                      type="password"
                      required
                      minLength={8}
                      value={bootConfirm}
                      onChange={(e) => setBootConfirm(e.target.value)}
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                    />
                  </div>
                </div>
                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full py-2.5 bg-[#F28C28] hover:bg-[#DC7A19] text-white text-sm font-semibold rounded-lg cursor-pointer"
                >
                  {submitting ? 'Initialisation...' : 'Activer l’espace DRH'}
                </button>
              </form>
            )}
          </div>
        </div>
      )}

      {/* PUBLIC APPLICATION MODAL */}
      {selectedOffer && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-lg p-6 sm:p-8 shadow-xl my-8">
            <div className="flex items-start justify-between gap-4 mb-5">
              <div>
                <p className="text-xs font-semibold text-[#F28C28]">Candidature · iDEVENIR</p>
                <h2 className="text-lg font-bold text-[#123B66] font-display">{selectedOffer.title}</h2>
              </div>
              <button
                type="button"
                onClick={() => setSelectedOffer(null)}
                aria-label="Fermer"
                className="p-2 text-slate-400 hover:text-slate-700 rounded-lg cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {appMessage && (
              <div
                className={`mb-4 p-3 rounded-lg border text-sm flex items-start gap-2 ${
                  appMessage.type === 'ok'
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                    : 'bg-rose-50 border-rose-200 text-rose-800'
                }`}
              >
                {appMessage.type === 'ok' && <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />}
                <span>{appMessage.text}</span>
              </div>
            )}

            <form onSubmit={handleApplySubmit} className="space-y-3.5">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Prénom</label>
                  <input
                    type="text"
                    required
                    value={appFirstName}
                    onChange={(e) => setAppFirstName(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Nom</label>
                  <input
                    type="text"
                    required
                    value={appLastName}
                    onChange={(e) => setAppLastName(e.target.value)}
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
                    value={appEmail}
                    onChange={(e) => setAppEmail(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Téléphone</label>
                  <input
                    type="tel"
                    required
                    value={appPhone}
                    onChange={(e) => setAppPhone(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Représentation nationale iDEVENIR
                </label>
                {activeCountries.length === 0 ? (
                  <div className="p-2.5 text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg">
                    Aucune représentation nationale active n’est disponible pour le moment.
                  </div>
                ) : (
                  <CountrySelector
                    mode="representations"
                    required
                    value={appCountryId}
                    representations={activeCountries}
                    onChange={(val) => setAppCountryId(val)}
                    placeholder="Sélectionner une représentation iDEVENIR active..."
                  />
                )}
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">CV (PDF, DOC, DOCX · max 5 Mo)</label>
                <label className="flex items-center gap-2 px-3 py-2 border border-dashed border-slate-300 rounded-lg text-sm text-slate-600 cursor-pointer hover:border-[#123B66]">
                  <Upload className="w-4 h-4 text-[#123B66]" />
                  <span className="truncate">{appCvFile ? appCvFile.name : 'Joindre votre CV'}</span>
                  <input
                    type="file"
                    accept=".pdf,.doc,.docx"
                    className="hidden"
                    onChange={(e) => setAppCvFile(e.target.files?.[0] || null)}
                  />
                </label>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Motivation</label>
                <textarea
                  rows={3}
                  value={appCoverLetter}
                  onChange={(e) => setAppCoverLetter(e.target.value)}
                  placeholder="Présentez brièvement votre parcours et vos motivations..."
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <button
                type="submit"
                disabled={submitting || activeCountries.length === 0}
                className="w-full py-2.5 bg-[#123B66] hover:bg-[#0D2C4D] disabled:opacity-60 text-white text-sm font-semibold rounded-lg cursor-pointer"
              >
                {submitting ? 'Transmission...' : 'Envoyer ma candidature'}
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
