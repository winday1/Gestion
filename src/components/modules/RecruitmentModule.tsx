import React, { useEffect, useState } from 'react';
import { Download, Plus, Send, UserCheck, X } from 'lucide-react';
import { apiFetch, APPLICATION_STATUS_LABELS, downloadProtectedFile } from '../../lib/api.ts';
import type {
  ApplicationStatus,
  Country,
  Department,
  JobApplication,
  JobOffer,
  UserRole,
} from '../../shared/types.ts';
import { CountrySelector } from '../CountrySelector.tsx';
import { SubPageSelect } from '../SelectionSubPage.tsx';

export const RecruitmentModule: React.FC = () => {
  const [tab, setTab] = useState<'offers' | 'applications'>('offers');
  const [offers, setOffers] = useState<JobOffer[]>([]);
  const [applications, setApplications] = useState<JobApplication[]>([]);
  const [countries, setCountries] = useState<Country[]>([]);
  const [departments, setDepartments] = useState<Department[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  // Offer modal
  const [showOfferModal, setShowOfferModal] = useState(false);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [countryId, setCountryId] = useState('');
  const [departmentId, setDepartmentId] = useState('');
  const [positionsCount, setPositionsCount] = useState(1);
  const [skills, setSkills] = useState('');
  const [contractType, setContractType] = useState('Engagement / Mission');

  // Application notes
  const [notesDraft, setNotesDraft] = useState<Record<number, string>>({});

  // Convert modal
  const [convertingApp, setConvertingApp] = useState<JobApplication | null>(null);
  const [convCountryId, setConvCountryId] = useState('');
  const [convDeptId, setConvDeptId] = useState('');
  const [convRole, setConvRole] = useState<UserRole>('membre');
  const [convJobTitle, setConvJobTitle] = useState('');
  const [whatsappModal, setWhatsappModal] = useState<{
    invitationId: number;
    invitationCode: string;
    expiresAt: string;
    activationUrl: string;
    vercelActivationUrl?: string;
    whatsappUrl: string;
    name: string;
    phone: string;
  } | null>(null);

  const load = async () => {
    setError(null);
    try {
      const [oRes, aRes, cRes, dRes] = await Promise.all([
        apiFetch<{ offers: JobOffer[] }>('/api/recruitment/offers'),
        apiFetch<{ applications: JobApplication[] }>('/api/recruitment/applications'),
        apiFetch<{ countries: Country[] }>('/api/countries'),
        apiFetch<{ departments: Department[] }>('/api/departments'),
      ]);
      setOffers(oRes.offers);
      setApplications(aRes.applications);
      setCountries(cRes.countries || []);
      setDepartments(dRes.departments);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur de chargement.');
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const handleCreateOffer = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      await apiFetch('/api/recruitment/offers', {
        method: 'POST',
        body: JSON.stringify({
          title,
          description,
          countryId: countryId ? Number(countryId) : null,
          departmentId: departmentId ? Number(departmentId) : null,
          positionsCount,
          skills,
          contractType,
        }),
      });
      setShowOfferModal(false);
      setTitle('');
      setDescription('');
      setCountryId('');
      setSkills('');
      setFeedback('Offre publiée et visible sur le portail public.');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur lors de la publication.');
    }
  };

  const toggleOfferStatus = async (offer: JobOffer) => {
    await apiFetch(`/api/recruitment/offers/${offer.id}`, {
      method: 'PATCH',
      body: JSON.stringify({ status: offer.status === 'open' ? 'closed' : 'open' }),
    });
    await load();
  };

  const updateApplication = async (id: number, status?: ApplicationStatus, internalNotes?: string) => {
    setError(null);
    try {
      await apiFetch(`/api/recruitment/applications/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status, internalNotes }),
      });
      setFeedback('Candidature mise à jour.');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur de mise à jour.');
    }
  };

  const handleConvert = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!convertingApp) return;
    setError(null);
    try {
      const res = await apiFetch<{
        message: string;
        memberCode: string;
        invitationId: number;
        invitationCode: string;
        expiresAt: string;
        activationUrl: string;
        vercelActivationUrl?: string;
        whatsappUrl: string;
      }>(`/api/recruitment/applications/${convertingApp.id}/convert`, {
        method: 'POST',
        body: JSON.stringify({
          countryId: convCountryId ? Number(convCountryId) : convertingApp.country_id ?? null,
          departmentId: convDeptId ? Number(convDeptId) : null,
          role: convRole,
          jobTitle: convJobTitle,
          origin: window.location.origin,
        }),
      });
      setFeedback(`Candidat approuvé (${res.memberCode}) · Invitation ${res.invitationCode} prête pour WhatsApp.`);
      setWhatsappModal({
        invitationId: res.invitationId,
        invitationCode: res.invitationCode,
        expiresAt: res.expiresAt,
        activationUrl: res.activationUrl,
        vercelActivationUrl: res.vercelActivationUrl,
        whatsappUrl: res.whatsappUrl,
        name: `${convertingApp.first_name} ${convertingApp.last_name}`,
        phone: convertingApp.phone,
      });
      setConvertingApp(null);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Conversion impossible.');
    }
  };

  const handleMarkWhatsAppSent = async (invitationId: number) => {
    try {
      await apiFetch(`/api/invitations/${invitationId}/whatsapp-sent`, { method: 'POST' });
    } catch {
      // ignore
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#123B66] font-display">Recrutement</h1>
          <p className="text-sm text-slate-600 mt-0.5">
            Gestion des campagnes, examen des candidatures et conversion en membres officiels
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowOfferModal(true)}
          className="inline-flex items-center gap-2 px-4 py-2 bg-[#123B66] text-white text-xs font-semibold rounded-lg cursor-pointer self-start"
        >
          <Plus className="w-4 h-4" />
          Publier une offre
        </button>
      </div>

      {error && <div className="p-3 bg-rose-50 border border-rose-200 rounded-lg text-rose-800 text-sm">{error}</div>}
      {feedback && (
        <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-lg text-emerald-800 text-sm">{feedback}</div>
      )}

      <div className="inline-flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg">
        <button
          type="button"
          onClick={() => setTab('offers')}
          className={`px-3.5 py-1.5 text-xs font-semibold rounded-md cursor-pointer ${
            tab === 'offers' ? 'bg-white text-[#123B66] shadow-sm' : 'text-slate-600'
          }`}
        >
          Offres ({offers.length})
        </button>
        <button
          type="button"
          onClick={() => setTab('applications')}
          className={`px-3.5 py-1.5 text-xs font-semibold rounded-md cursor-pointer ${
            tab === 'applications' ? 'bg-white text-[#123B66] shadow-sm' : 'text-slate-600'
          }`}
        >
          Candidatures ({applications.length})
        </button>
      </div>

      {tab === 'offers' ? (
        <div className="grid md:grid-cols-2 gap-4">
          {offers.length === 0 ? (
            <div className="md:col-span-2 bg-white border border-slate-200 rounded-lg p-8 text-center text-sm text-slate-500">
              Aucune offre publiée. Cliquez sur « Publier une offre » pour lancer une campagne.
            </div>
          ) : (
            offers.map((o) => (
              <div key={o.id} className="bg-white border border-slate-200 rounded-lg p-5 space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="text-xs text-slate-500">
                      {o.country_flag ? `${o.country_flag} ` : ''}
                      {o.country_name || 'Tous pays'} · {o.department_name || 'Multidépartement'} ·{' '}
                      <span className="tabular-nums">{o.positions_count} poste(s)</span>
                    </p>
                    <h3 className="text-base font-bold text-[#123B66] font-display mt-1">{o.title}</h3>
                  </div>
                  <span className={`text-xs font-semibold ${o.status === 'open' ? 'text-emerald-700' : 'text-slate-500'}`}>
                    {o.status === 'open' ? 'Ouverte' : 'Fermée'}
                  </span>
                </div>
                <p className="text-sm text-slate-600">{o.description}</p>
                <p className="text-xs text-slate-500">
                  <strong>Compétences :</strong> {o.skills}
                </p>
                <div className="pt-3 border-t border-slate-100 flex items-center justify-between text-xs">
                  <span className="font-mono tabular-nums text-slate-600">
                    {o.applications_count ?? 0} candidature(s)
                  </span>
                  <button
                    type="button"
                    onClick={() => toggleOfferStatus(o)}
                    className="font-semibold text-[#123B66] hover:underline cursor-pointer"
                  >
                    {o.status === 'open' ? 'Fermer la campagne' : 'Rouvrir la campagne'}
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      ) : (
        <div className="space-y-4">
          {applications.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-lg p-8 text-center text-sm text-slate-500">
              Aucune candidature reçue pour le moment.
            </div>
          ) : (
            applications.map((a) => (
              <div key={a.id} className="bg-white border border-slate-200 rounded-lg p-5 space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <h3 className="text-base font-bold text-[#123B66] font-display">
                      {a.first_name} {a.last_name}
                    </h3>
                    <p className="text-xs text-slate-500">
                      Offre : <strong>{a.offer_title}</strong> · {a.email} · {a.phone} ·{' '}
                      {a.country_flag ? `${a.country_flag} ` : ''}
                      {a.country_name || '—'}
                    </p>
                  </div>
                  <div className="w-44">
                    <SubPageSelect
                      compact
                      value={a.status}
                      onChange={(val) => updateApplication(a.id, val as ApplicationStatus)}
                      pageTitle={`Statut candidature — ${a.first_name} ${a.last_name}`}
                      searchable={false}
                      columns={1}
                      options={Object.entries(APPLICATION_STATUS_LABELS).map(([val, label]) => ({
                        value: val,
                        label,
                      }))}
                    />
                  </div>
                </div>

                {a.cover_letter && <p className="text-sm text-slate-700 bg-[#F4F6F8] p-3 rounded-lg">{a.cover_letter}</p>}

                <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 pt-2">
                  <input
                    type="text"
                    placeholder="Notes internes DRH..."
                    value={notesDraft[a.id] ?? a.internal_notes ?? ''}
                    onChange={(e) => setNotesDraft((prev) => ({ ...prev, [a.id]: e.target.value }))}
                    className="flex-1 px-3 py-1.5 text-xs border border-slate-300 rounded-lg"
                  />
                  <button
                    type="button"
                    onClick={() => updateApplication(a.id, undefined, notesDraft[a.id] ?? a.internal_notes ?? '')}
                    className="px-3 py-1.5 text-xs font-semibold border border-slate-300 rounded-lg hover:border-[#123B66] cursor-pointer"
                  >
                    Enregistrer note
                  </button>
                  {a.cv_filename && (
                    <button
                      type="button"
                      onClick={() =>
                        downloadProtectedFile(
                          `/api/recruitment/applications/${a.id}/cv`,
                          a.cv_original_name || `cv_${a.id}.pdf`
                        )
                      }
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-slate-100 text-slate-800 rounded-lg cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5" />
                      CV
                    </button>
                  )}
                  {a.status === 'acceptee' && !a.converted_user_id && (
                    <button
                      type="button"
                      onClick={() => {
                        setConvertingApp(a);
                        setConvCountryId(a.country_id ? String(a.country_id) : '');
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-[#F28C28] text-white rounded-lg cursor-pointer"
                    >
                      <UserCheck className="w-3.5 h-3.5" />
                      Convertir en membre
                    </button>
                  )}
                  {a.converted_user_id && (
                    <span className="text-xs font-semibold text-emerald-700">Converti en membre</span>
                  )}
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* PUBLISH OFFER MODAL */}
      {showOfferModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-lg p-6 shadow-xl">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-lg font-bold text-[#123B66] font-display">Publier une offre de recrutement</h2>
              <button type="button" onClick={() => setShowOfferModal(false)} className="text-slate-400 cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleCreateOffer} className="space-y-3.5">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Intitulé du poste / mission</label>
                <input
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Représentation iDEVENIR</label>
                  <CountrySelector
                    mode="representations"
                    allowEmpty
                    emptyLabel="International / Toutes représentations"
                    value={countryId}
                    representations={countries.filter((c) => c.status === 'active')}
                    onChange={(val) => setCountryId(val)}
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Département</label>
                  <SubPageSelect
                    value={departmentId}
                    onChange={setDepartmentId}
                    allowEmpty
                    emptyLabel="Multidépartement"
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
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Nombre de postes</label>
                  <input
                    type="number"
                    min={1}
                    value={positionsCount}
                    onChange={(e) => setPositionsCount(Number(e.target.value))}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Type d’engagement</label>
                  <input
                    type="text"
                    value={contractType}
                    onChange={(e) => setContractType(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Compétences recherchées</label>
                <input
                  type="text"
                  required
                  value={skills}
                  onChange={(e) => setSkills(e.target.value)}
                  placeholder="Ex: React, gestion de projet, communication..."
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Description détaillée</label>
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
                Publier l’offre
              </button>
            </form>
          </div>
        </div>
      )}

      {/* CONVERT APPLICANT MODAL */}
      {convertingApp && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-md p-6 shadow-xl">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-lg font-bold text-[#123B66] font-display">
                Intégrer {convertingApp.first_name} {convertingApp.last_name}
              </h2>
              <button type="button" onClick={() => setConvertingApp(null)} className="text-slate-400 cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleConvert} className="space-y-3.5">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Représentation iDEVENIR</label>
                <CountrySelector
                  mode="representations"
                  required
                  value={convCountryId}
                  representations={countries.filter((c) => c.status === 'active')}
                  onChange={(val) => setConvCountryId(val)}
                  placeholder="Sélectionner une représentation..."
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Département</label>
                <SubPageSelect
                  required
                  value={convDeptId}
                  onChange={setConvDeptId}
                  placeholder="Sélectionner..."
                  pageTitle="Sélectionner le département d'affectation"
                  options={departments.map((d) => ({
                    value: String(d.id),
                    label: d.name,
                    subtitle: d.description,
                  }))}
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Rôle</label>
                <SubPageSelect
                  value={convRole}
                  onChange={(val) => setConvRole(val as UserRole)}
                  pageTitle="Sélectionner le rôle d'intégration"
                  searchable={false}
                  columns={1}
                  options={[
                    { value: 'membre', label: 'Membre' },
                    { value: 'responsable_departement', label: 'Responsable de département' },
                    { value: 'president_national', label: 'Président national' },
                  ]}
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Fonction officielle</label>
                <input
                  type="text"
                  required
                  value={convJobTitle}
                  onChange={(e) => setConvJobTitle(e.target.value)}
                  placeholder="Ex: Développeur Web"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <button
                type="submit"
                className="w-full py-2.5 bg-[#F28C28] text-white text-sm font-semibold rounded-lg cursor-pointer"
              >
                Créer le compte membre
              </button>
            </form>
          </div>
        </div>
      )}
      {whatsappModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-md p-6 shadow-xl space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-xs font-semibold text-emerald-700">Candidature approuvée par la DRH</p>
                <h3 className="text-lg font-bold text-[#123B66] font-display">Invitation WhatsApp prête</h3>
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
              Un lien d’activation unique a été préparé pour <strong>{whatsappModal.name}</strong> ({whatsappModal.phone}) — Réf.{' '}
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
