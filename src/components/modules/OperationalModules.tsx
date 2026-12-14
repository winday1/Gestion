import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  Calendar,
  CheckCircle2,
  Cloud,
  Database,
  Download,
  FolderKanban,
  GraduationCap,
  Handshake,
  Megaphone,
  Plus,
  RefreshCw,
  ShieldCheck,
  Upload,
  X,
} from 'lucide-react';
import { apiFetch, downloadProtectedFile, fileToUploadPayload } from '../../lib/api.ts';
import type {
  Announcement,
  Country,
  Department,
  DocumentRecord,
  Meeting,
  Partnership,
  Project,
  Training,
  UserProfile,
} from '../../shared/types.ts';
import { CountrySelector } from '../CountrySelector.tsx';
import { SubPageSelect } from '../SelectionSubPage.tsx';

// --- 1. PROJECTS & ACTIVITIES ---
export const ProjectsView: React.FC<{ currentUser: UserProfile }> = ({ currentUser }) => {
  const [projects, setProjects] = useState<Project[]>([]);
  const [countries, setCountries] = useState<Country[]>([]);
  const [departments, setDepartments] = useState<Department[]>([]);
  const [showCreate, setShowCreate] = useState(false);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [countryId, setCountryId] = useState(currentUser.country_id ? String(currentUser.country_id) : '');
  const [departmentId, setDepartmentId] = useState(currentUser.department_id ? String(currentUser.department_id) : '');
  const [startDate, setStartDate] = useState(new Date().toISOString().slice(0, 10));
  const [endDate, setEndDate] = useState('');
  const [budgetNote, setBudgetNote] = useState('');
  const [error, setError] = useState<string | null>(null);

  const canCreate = currentUser.role !== 'membre';

  const load = async () => {
    try {
      const [pRes, cRes, dRes] = await Promise.all([
        apiFetch<{ projects: Project[] }>('/api/projects'),
        apiFetch<{ countries: Country[] }>('/api/countries'),
        apiFetch<{ departments: Department[] }>('/api/departments'),
      ]);
      setProjects(pRes.projects);
      setCountries(cRes.countries);
      setDepartments(dRes.departments);
      if (!countryId && cRes.countries.length > 0) setCountryId(String(cRes.countries[0].id));
      if (!departmentId && dRes.departments.length > 0) setDepartmentId(String(dRes.departments[0].id));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur de chargement.');
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      await apiFetch('/api/projects', {
        method: 'POST',
        body: JSON.stringify({
          title,
          description,
          countryId: Number(countryId),
          departmentId: Number(departmentId),
          startDate,
          endDate,
          budgetNote,
        }),
      });
      setShowCreate(false);
      setTitle('');
      setDescription('');
      setBudgetNote('');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur.');
    }
  };

  const updateStatus = async (id: number, status: string) => {
    await apiFetch(`/api/projects/${id}`, { method: 'PATCH', body: JSON.stringify({ status }) });
    await load();
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#123B66] font-display">Projets & Activités</h1>
          <p className="text-sm text-slate-600 mt-0.5">Programmes et initiatives portés par les départements</p>
        </div>
        {canCreate && (
          <button
            type="button"
            onClick={() => setShowCreate(true)}
            className="inline-flex items-center gap-2 px-4 py-2 bg-[#123B66] text-white text-xs font-semibold rounded-lg cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            Nouveau projet
          </button>
        )}
      </div>

      {error && <div className="p-3 bg-rose-50 border border-rose-200 rounded-lg text-rose-800 text-sm">{error}</div>}

      <div className="grid md:grid-cols-2 gap-4">
        {projects.length === 0 ? (
          <div className="md:col-span-2 bg-white border border-slate-200 rounded-lg p-8 text-center text-sm text-slate-500">
            <FolderKanban className="w-7 h-7 text-slate-400 mx-auto mb-2" />
            Aucun projet enregistré dans votre périmètre.
          </div>
        ) : (
          projects.map((p) => (
            <div key={p.id} className="bg-white border border-slate-200 rounded-lg p-5 space-y-3">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-xs text-slate-500">
                    {p.country_name} · {p.department_name}
                  </p>
                  <h3 className="text-base font-bold text-[#123B66] font-display mt-1">{p.title}</h3>
                </div>
                {canCreate ? (
                  <div className="w-36 shrink-0">
                    <SubPageSelect
                      compact
                      value={p.status}
                      onChange={(val) => updateStatus(p.id, val)}
                      pageTitle={`Statut projet — ${p.title}`}
                      searchable={false}
                      columns={1}
                      options={[
                        { value: 'planifie', label: 'Planifié' },
                        { value: 'en_cours', label: 'En cours' },
                        { value: 'termine', label: 'Terminé' },
                        { value: 'suspendu', label: 'Suspendu' },
                      ]}
                    />
                  </div>
                ) : (
                  <span className="text-xs font-semibold text-[#123B66]">{p.status}</span>
                )}
              </div>
              <p className="text-sm text-slate-600">{p.description}</p>
              <div className="pt-2 border-t border-slate-100 flex items-center justify-between text-xs text-slate-500">
                <span className="font-mono tabular-nums">
                  {p.start_date} → {p.end_date}
                </span>
                <span>Resp. {p.lead_name || '—'}</span>
              </div>
            </div>
          ))
        )}
      </div>

      {showCreate && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-lg p-6 shadow-xl">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-lg font-bold text-[#123B66] font-display">Créer un projet</h2>
              <button type="button" onClick={() => setShowCreate(false)} className="text-slate-400 cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleCreate} className="space-y-3">
              <input
                type="text"
                required
                placeholder="Titre du projet"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
              <div className="grid grid-cols-2 gap-3">
                <CountrySelector
                  mode="representations"
                  required
                  disabled={currentUser.role !== 'drh'}
                  value={countryId}
                  representations={countries}
                  onChange={(val) => setCountryId(val)}
                  placeholder="Sélectionner une représentation..."
                />
                <SubPageSelect
                  disabled={currentUser.role === 'responsable_departement'}
                  value={departmentId}
                  onChange={setDepartmentId}
                  pageTitle="Sélectionner un département"
                  options={departments.map((d) => ({
                    value: String(d.id),
                    label: d.name,
                    subtitle: d.description,
                  }))}
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <input
                  type="date"
                  required
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
                <input
                  type="date"
                  required
                  value={endDate}
                  onChange={(e) => setEndDate(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <textarea
                rows={3}
                required
                placeholder="Objectifs et description..."
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
              <input
                type="text"
                placeholder="Note budgétaire / ressources (optionnel)"
                value={budgetNote}
                onChange={(e) => setBudgetNote(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
              <button
                type="submit"
                className="w-full py-2.5 bg-[#123B66] text-white text-sm font-semibold rounded-lg cursor-pointer"
              >
                Enregistrer le projet
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

// --- 2. TRAININGS & iDEVENIR ACADEMY ---
export const TrainingsView: React.FC<{ currentUser: UserProfile }> = ({ currentUser }) => {
  const [trainings, setTrainings] = useState<Training[]>([]);
  const [showCreate, setShowCreate] = useState(false);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState('Leadership & Gouvernance');
  const [instructor, setInstructor] = useState('');
  const [scheduleDate, setScheduleDate] = useState('');
  const [format, setFormat] = useState<'en_ligne' | 'presentiel' | 'hybride'>('en_ligne');
  const [capacity, setCapacity] = useState(30);
  const [feedback, setFeedback] = useState<string | null>(null);

  const canCreate = currentUser.role !== 'membre';

  const load = async () => {
    const res = await apiFetch<{ trainings: Training[] }>('/api/trainings');
    setTrainings(res.trainings);
  };

  useEffect(() => {
    void load();
  }, []);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    await apiFetch('/api/trainings', {
      method: 'POST',
      body: JSON.stringify({ title, description, category, instructor, scheduleDate, format, capacity }),
    });
    setShowCreate(false);
    setTitle('');
    setDescription('');
    setInstructor('');
    setFeedback('Session iDEVENIR ACADEMY ajoutée.');
    await load();
  };

  const handleEnroll = async (id: number) => {
    const res = await apiFetch<{ message: string }>(`/api/trainings/${id}/enroll`, { method: 'POST' });
    setFeedback(res.message);
    await load();
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#123B66] font-display">Formations & iDEVENIR ACADEMY</h1>
          <p className="text-sm text-slate-600 mt-0.5">Renforcement des capacités et parcours internes</p>
        </div>
        {canCreate && (
          <button
            type="button"
            onClick={() => setShowCreate(true)}
            className="inline-flex items-center gap-2 px-4 py-2 bg-[#123B66] text-white text-xs font-semibold rounded-lg cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            Planifier une formation
          </button>
        )}
      </div>

      {feedback && (
        <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-lg text-emerald-800 text-sm">{feedback}</div>
      )}

      <div className="grid md:grid-cols-2 gap-4">
        {trainings.length === 0 ? (
          <div className="md:col-span-2 bg-white border border-slate-200 rounded-lg p-8 text-center text-sm text-slate-500">
            <GraduationCap className="w-7 h-7 text-slate-400 mx-auto mb-2" />
            Aucune session iDEVENIR ACADEMY programmée.
          </div>
        ) : (
          trainings.map((t) => (
            <div key={t.id} className="bg-white border border-slate-200 rounded-lg p-5 flex flex-col justify-between gap-4">
              <div>
                <p className="text-xs text-[#F28C28] font-semibold">
                  {t.category} · {t.format.replace('_', ' ')}
                </p>
                <h3 className="text-base font-bold text-[#123B66] font-display mt-1">{t.title}</h3>
                <p className="text-sm text-slate-600 mt-2">{t.description}</p>
                <p className="text-xs text-slate-500 mt-2">
                  Intervenant : {t.instructor} · Date : {t.schedule_date}
                </p>
              </div>
              <div className="pt-3 border-t border-slate-100 flex items-center justify-between text-xs">
                <span className="font-mono tabular-nums text-slate-600">
                  {t.enrolled_count ?? 0} / {t.capacity} inscrits
                </span>
                {t.is_enrolled ? (
                  <span className="font-semibold text-emerald-700">Inscrit(e)</span>
                ) : (
                  <button
                    type="button"
                    onClick={() => handleEnroll(t.id)}
                    className="px-3 py-1.5 bg-[#123B66] text-white font-semibold rounded-lg cursor-pointer"
                  >
                    S’inscrire
                  </button>
                )}
              </div>
            </div>
          ))
        )}
      </div>

      {showCreate && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-md p-6 shadow-xl">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-lg font-bold text-[#123B66] font-display">Nouvelle formation</h2>
              <button type="button" onClick={() => setShowCreate(false)} className="text-slate-400 cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleCreate} className="space-y-3">
              <input
                type="text"
                required
                placeholder="Titre du module"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
              <input
                type="text"
                required
                placeholder="Catégorie"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
              <input
                type="text"
                required
                placeholder="Formateur / Intervenant"
                value={instructor}
                onChange={(e) => setInstructor(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
              <div className="grid grid-cols-2 gap-3">
                <input
                  type="date"
                  required
                  value={scheduleDate}
                  onChange={(e) => setScheduleDate(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
                <SubPageSelect
                  value={format}
                  onChange={(val) => setFormat(val as 'en_ligne' | 'presentiel' | 'hybride')}
                  pageTitle="Sélectionner le format de formation"
                  searchable={false}
                  columns={1}
                  options={[
                    { value: 'en_ligne', label: 'En ligne' },
                    { value: 'presentiel', label: 'Présentiel' },
                    { value: 'hybride', label: 'Hybride' },
                  ]}
                />
              </div>
              <input
                type="number"
                min={1}
                value={capacity}
                onChange={(e) => setCapacity(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
              <textarea
                rows={3}
                required
                placeholder="Programme et objectifs pédagogiques..."
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
              <button
                type="submit"
                className="w-full py-2.5 bg-[#123B66] text-white text-sm font-semibold rounded-lg cursor-pointer"
              >
                Publier la session
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

// --- 3. PARTNERSHIPS (CONFIDENTIAL) ---
export const PartnershipsView: React.FC<{ currentUser: UserProfile }> = ({ currentUser }) => {
  const [partnerships, setPartnerships] = useState<Partnership[]>([]);
  const [countries, setCountries] = useState<Country[]>([]);
  const [forbidden, setForbidden] = useState<string | null>(null);
  const [showCreate, setShowCreate] = useState(false);
  const [orgName, setOrgName] = useState('');
  const [sector, setSector] = useState('');
  const [countryId, setCountryId] = useState(currentUser.country_id ? String(currentUser.country_id) : '');
  const [contactName, setContactName] = useState('');
  const [contactEmail, setContactEmail] = useState('');
  const [partnershipType, setPartnershipType] = useState('Institutionnel');
  const [notes, setNotes] = useState('');

  const load = async () => {
    setForbidden(null);
    try {
      const [pRes, cRes] = await Promise.all([
        apiFetch<{ partnerships: Partnership[] }>('/api/partnerships'),
        apiFetch<{ countries: Country[] }>('/api/countries'),
      ]);
      setPartnerships(pRes.partnerships);
      setCountries(cRes.countries);
      if (!countryId && cRes.countries.length > 0) setCountryId(String(cRes.countries[0].id));
    } catch (err) {
      setForbidden(err instanceof Error ? err.message : 'Accès restreint.');
    }
  };

  useEffect(() => {
    void load();
  }, []);

  if (forbidden) {
    return (
      <div className="bg-white border border-slate-200 rounded-lg p-8 max-w-xl">
        <Handshake className="w-8 h-8 text-[#F28C28] mb-3" />
        <h2 className="text-lg font-bold text-[#123B66] font-display">Accès confidentiel restreint</h2>
        <p className="mt-2 text-sm text-slate-600">{forbidden}</p>
      </div>
    );
  }

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    await apiFetch('/api/partnerships', {
      method: 'POST',
      body: JSON.stringify({
        organizationName: orgName,
        sector,
        countryId: Number(countryId),
        contactName,
        contactEmail,
        partnershipType,
        notes,
      }),
    });
    setShowCreate(false);
    setOrgName('');
    setSector('');
    setContactName('');
    setContactEmail('');
    setNotes('');
    await load();
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#123B66] font-display">Partenariats</h1>
          <p className="text-sm text-slate-600 mt-0.5">Alliances stratégiques, mécénat et conventions</p>
        </div>
        {currentUser.role !== 'membre' && (
          <button
            type="button"
            onClick={() => setShowCreate(true)}
            className="inline-flex items-center gap-2 px-4 py-2 bg-[#123B66] text-white text-xs font-semibold rounded-lg cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            Nouveau partenariat
          </button>
        )}
      </div>

      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <table className="w-full text-sm">
          <thead className="bg-[#F4F6F8] text-xs text-slate-500 text-left">
            <tr>
              <th className="px-4 py-3 font-semibold">Organisation</th>
              <th className="px-4 py-3 font-semibold">Secteur & Type</th>
              <th className="px-4 py-3 font-semibold">Pays</th>
              <th className="px-4 py-3 font-semibold">Contact</th>
              <th className="px-4 py-3 font-semibold">Statut</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {partnerships.length === 0 ? (
              <tr>
                <td colSpan={5} className="px-4 py-8 text-center text-slate-500">
                  Aucun partenariat enregistré.
                </td>
              </tr>
            ) : (
              partnerships.map((p) => (
                <tr key={p.id}>
                  <td className="px-4 py-3 font-semibold text-[#123B66]">{p.organization_name}</td>
                  <td className="px-4 py-3 text-slate-600">
                    {p.sector} · {p.partnership_type}
                  </td>
                  <td className="px-4 py-3 text-slate-600">{p.country_name}</td>
                  <td className="px-4 py-3 text-xs text-slate-600">
                    {p.contact_name} ({p.contact_email})
                  </td>
                  <td className="px-4 py-3 text-xs font-semibold text-[#F28C28]">{p.status}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {showCreate && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-md p-6 shadow-xl">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-lg font-bold text-[#123B66] font-display">Enregistrer un partenariat</h2>
              <button type="button" onClick={() => setShowCreate(false)} className="text-slate-400 cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleCreate} className="space-y-3">
              <input
                type="text"
                required
                placeholder="Organisation partenaire"
                value={orgName}
                onChange={(e) => setOrgName(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
              <div className="grid grid-cols-2 gap-3">
                <input
                  type="text"
                  required
                  placeholder="Secteur"
                  value={sector}
                  onChange={(e) => setSector(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
                <input
                  type="text"
                  required
                  placeholder="Type"
                  value={partnershipType}
                  onChange={(e) => setPartnershipType(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              {currentUser.role === 'drh' && (
                <CountrySelector
                  mode="representations"
                  required
                  value={countryId}
                  representations={countries}
                  onChange={(val) => setCountryId(val)}
                  placeholder="Sélectionner une représentation..."
                />
              )}
              <div className="grid grid-cols-2 gap-3">
                <input
                  type="text"
                  required
                  placeholder="Nom du contact"
                  value={contactName}
                  onChange={(e) => setContactName(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
                <input
                  type="email"
                  required
                  placeholder="E-mail contact"
                  value={contactEmail}
                  onChange={(e) => setContactEmail(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <textarea
                rows={2}
                placeholder="Notes..."
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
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
    </div>
  );
};

// --- 4. MEETINGS & CALENDAR ---
export const MeetingsView: React.FC<{ currentUser: UserProfile }> = ({ currentUser }) => {
  const [meetings, setMeetings] = useState<Meeting[]>([]);
  const [showCreate, setShowCreate] = useState(false);
  const [title, setTitle] = useState('');
  const [agenda, setAgenda] = useState('');
  const [meetingDate, setMeetingDate] = useState('');
  const [locationOrLink, setLocationOrLink] = useState('');

  const canCreate = currentUser.role !== 'membre';

  const load = async () => {
    const res = await apiFetch<{ meetings: Meeting[] }>('/api/meetings');
    setMeetings(res.meetings);
  };

  useEffect(() => {
    void load();
  }, []);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    await apiFetch('/api/meetings', {
      method: 'POST',
      body: JSON.stringify({ title, agenda, meetingDate, locationOrLink }),
    });
    setShowCreate(false);
    setTitle('');
    setAgenda('');
    setLocationOrLink('');
    await load();
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#123B66] font-display">Réunions & Calendrier</h1>
          <p className="text-sm text-slate-600 mt-0.5">Instances de coordination et ordres du jour</p>
        </div>
        {canCreate && (
          <button
            type="button"
            onClick={() => setShowCreate(true)}
            className="inline-flex items-center gap-2 px-4 py-2 bg-[#123B66] text-white text-xs font-semibold rounded-lg cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            Planifier une réunion
          </button>
        )}
      </div>

      <div className="space-y-3">
        {meetings.length === 0 ? (
          <div className="bg-white border border-slate-200 rounded-lg p-8 text-center text-sm text-slate-500">
            <Calendar className="w-7 h-7 text-slate-400 mx-auto mb-2" />
            Aucune réunion planifiée.
          </div>
        ) : (
          meetings.map((m) => (
            <div key={m.id} className="bg-white border border-slate-200 rounded-lg p-5 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-base font-bold text-[#123B66] font-display">{m.title}</h3>
                <span className="text-xs font-mono text-[#F28C28] font-semibold">{m.meeting_date}</span>
              </div>
              <p className="text-sm text-slate-700">{m.agenda}</p>
              <p className="text-xs text-slate-500">
                Lieu / Lien : <strong>{m.location_or_link}</strong> · Organisateur : {m.organizer_name}
              </p>
            </div>
          ))
        )}
      </div>

      {showCreate && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-md p-6 shadow-xl">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-lg font-bold text-[#123B66] font-display">Planifier une réunion</h2>
              <button type="button" onClick={() => setShowCreate(false)} className="text-slate-400 cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleCreate} className="space-y-3">
              <input
                type="text"
                required
                placeholder="Objet de la réunion"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
              <input
                type="datetime-local"
                required
                value={meetingDate}
                onChange={(e) => setMeetingDate(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
              <input
                type="text"
                required
                placeholder="Lieu physique ou lien visioconférence"
                value={locationOrLink}
                onChange={(e) => setLocationOrLink(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
              <textarea
                rows={3}
                required
                placeholder="Ordre du jour..."
                value={agenda}
                onChange={(e) => setAgenda(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
              <button
                type="submit"
                className="w-full py-2.5 bg-[#123B66] text-white text-sm font-semibold rounded-lg cursor-pointer"
              >
                Enregistrer la réunion
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

// --- 5. DOCUMENTS & ARCHIVES ---
export const DocumentsView: React.FC<{ currentUser: UserProfile }> = ({ currentUser }) => {
  const [docs, setDocs] = useState<DocumentRecord[]>([]);
  const [showCreate, setShowCreate] = useState(false);
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState('Procédure administrative');
  const [visibility, setVisibility] = useState<'global' | 'pays' | 'departement' | 'prive'>('departement');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Supabase Cloud Storage management
  const [showSupabaseModal, setShowSupabaseModal] = useState(false);
  const [supabaseStatus, setSupabaseStatus] = useState<{
    connected: boolean;
    url: string;
    bucket: string;
    bucketExists: boolean;
    detectedBuckets: string[];
    message: string;
  } | null>(null);
  const [checkingSupabase, setCheckingSupabase] = useState(false);
  const [syncingSupabase, setSyncingSupabase] = useState(false);
  const [supabaseFeedback, setSupabaseFeedback] = useState<string | null>(null);

  const load = async () => {
    const res = await apiFetch<{ documents: DocumentRecord[] }>('/api/documents');
    setDocs(res.documents);
  };

  useEffect(() => {
    void load();
  }, []);

  const handleOpenSupabaseModal = async () => {
    setShowSupabaseModal(true);
    setCheckingSupabase(true);
    setSupabaseFeedback(null);
    try {
      const res = await apiFetch<{
        status: {
          connected: boolean;
          url: string;
          bucket: string;
          bucketExists: boolean;
          detectedBuckets: string[];
          message: string;
        };
      }>('/api/admin/supabase-storage/status');
      setSupabaseStatus(res.status);
    } catch (err) {
      setSupabaseFeedback(err instanceof Error ? err.message : 'Erreur de connexion Supabase.');
    } finally {
      setCheckingSupabase(false);
    }
  };

  const handleTestSupabase = async () => {
    setCheckingSupabase(true);
    setSupabaseFeedback(null);
    try {
      const res = await apiFetch<{
        status: {
          connected: boolean;
          url: string;
          bucket: string;
          bucketExists: boolean;
          detectedBuckets: string[];
          message: string;
        };
      }>('/api/admin/supabase-storage/test', { method: 'POST' });
      setSupabaseStatus(res.status);
      setSupabaseFeedback(res.status.message);
    } catch (err) {
      setSupabaseFeedback(err instanceof Error ? err.message : 'Échec du test Supabase.');
    } finally {
      setCheckingSupabase(false);
    }
  };

  const handleSyncToSupabase = async () => {
    setSyncingSupabase(true);
    setSupabaseFeedback(null);
    try {
      const res = await apiFetch<{
        result: {
          syncedCount: number;
          failedCount: number;
          errors: string[];
        };
      }>('/api/admin/supabase-storage/sync', { method: 'POST' });
      setSupabaseFeedback(
        `Synchronisation terminée : ${res.result.syncedCount} fichier(s) synchronisé(s) vers Supabase Storage.${
          res.result.failedCount > 0 ? ` (${res.result.failedCount} échecs : ${res.result.errors.join(', ')})` : ''
        }`
      );
    } catch (err) {
      setSupabaseFeedback(err instanceof Error ? err.message : 'Erreur lors de la synchronisation.');
    } finally {
      setSyncingSupabase(false);
    }
  };

  const handleUpload = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedFile) return;
    setError(null);
    try {
      const file = await fileToUploadPayload(selectedFile);
      await apiFetch('/api/documents', {
        method: 'POST',
        body: JSON.stringify({ title, category, visibility, file }),
      });
      setShowCreate(false);
      setTitle('');
      setSelectedFile(null);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur lors du dépôt.');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#123B66] font-display">Documents & Archives</h1>
          <p className="text-sm text-slate-600 mt-0.5">
            Coffre documentaire sécurisé par pays, département et niveau d’habilitation
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          {currentUser.role === 'drh' && (
            <button
              type="button"
              onClick={handleOpenSupabaseModal}
              className="inline-flex items-center gap-1.5 px-3 py-2 bg-emerald-50 text-emerald-800 border border-emerald-200 hover:bg-emerald-100 text-xs font-semibold rounded-lg cursor-pointer transition-colors"
            >
              <Cloud className="w-4 h-4 text-emerald-600" />
              <span>Stockage Supabase</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => setShowCreate(true)}
            className="inline-flex items-center gap-2 px-4 py-2 bg-[#123B66] text-white text-xs font-semibold rounded-lg cursor-pointer"
          >
            <Upload className="w-4 h-4" />
            Déposer un document
          </button>
        </div>
      </div>

      {error && <div className="p-3 bg-rose-50 border border-rose-200 rounded-lg text-rose-800 text-sm">{error}</div>}

      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <table className="w-full text-sm">
          <thead className="bg-[#F4F6F8] text-xs text-slate-500 text-left">
            <tr>
              <th className="px-4 py-3 font-semibold">Document</th>
              <th className="px-4 py-3 font-semibold">Catégorie</th>
              <th className="px-4 py-3 font-semibold">Périmètre</th>
              <th className="px-4 py-3 font-semibold">Déposé par</th>
              <th className="px-4 py-3 font-semibold text-right">Téléchargement</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {docs.length === 0 ? (
              <tr>
                <td colSpan={5} className="px-4 py-8 text-center text-slate-500">
                  Aucun document accessible pour votre compte.
                </td>
              </tr>
            ) : (
              docs.map((d) => (
                <tr key={d.id}>
                  <td className="px-4 py-3">
                    <p className="font-semibold text-[#123B66]">{d.title}</p>
                    <p className="text-xs text-slate-500">
                      {d.original_name} · {(d.file_size / 1024).toFixed(1)} Ko
                    </p>
                  </td>
                  <td className="px-4 py-3 text-slate-600">{d.category}</td>
                  <td className="px-4 py-3 text-xs text-slate-600">
                    {d.visibility} {d.country_name ? `· ${d.country_name}` : ''}{' '}
                    {d.department_name ? `· ${d.department_name}` : ''}
                  </td>
                  <td className="px-4 py-3 text-xs text-slate-600">{d.uploaded_by_name}</td>
                  <td className="px-4 py-3 text-right">
                    <button
                      type="button"
                      onClick={() => downloadProtectedFile(`/api/documents/${d.id}/download`, d.original_name)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold border border-slate-300 rounded-lg hover:border-[#123B66] text-[#123B66] cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5" />
                      Télécharger
                    </button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {showCreate && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-md p-6 shadow-xl">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-lg font-bold text-[#123B66] font-display">Archiver un document</h2>
              <button type="button" onClick={() => setShowCreate(false)} className="text-slate-400 cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleUpload} className="space-y-3">
              <input
                type="text"
                required
                placeholder="Titre du document"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
              <input
                type="text"
                required
                placeholder="Catégorie"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
              <SubPageSelect
                value={visibility}
                onChange={(val) => setVisibility(val as 'global' | 'pays' | 'departement' | 'prive')}
                pageTitle="Sélectionner la visibilité du document"
                searchable={false}
                columns={1}
                options={[
                  ...(currentUser.role === 'drh' ? [{ value: 'global', label: 'Global iDEVENIR' }] : []),
                  ...(currentUser.role === 'drh' || currentUser.role === 'president_national'
                    ? [{ value: 'pays', label: 'Représentation nationale' }]
                    : []),
                  { value: 'departement', label: 'Département' },
                  { value: 'prive', label: 'Privé (personnel)' },
                ]}
              />
              <input
                type="file"
                required
                onChange={(e) => setSelectedFile(e.target.files?.[0] || null)}
                className="text-xs text-slate-600"
              />
              <button
                type="submit"
                className="w-full py-2.5 bg-[#123B66] text-white text-sm font-semibold rounded-lg cursor-pointer"
              >
                Enregistrer dans les archives
              </button>
            </form>
          </div>
        </div>
      )}

      {showSupabaseModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-lg p-6 shadow-xl space-y-4 my-8">
            <div className="flex items-start justify-between gap-3 border-b border-slate-200 pb-3">
              <div className="flex items-center gap-2.5">
                <Cloud className="w-5 h-5 text-emerald-600" />
                <div>
                  <h2 className="text-lg font-bold text-[#123B66] font-display">Stockage Cloud Supabase</h2>
                  <p className="text-xs text-slate-500">Stockage dédié des fichiers, documents PDF et photos</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowSupabaseModal(false)}
                className="text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="bg-slate-50 border border-slate-200 rounded-lg p-3.5 space-y-2 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="text-slate-500">Instance Supabase :</span>
                <span className="font-mono font-semibold text-[#123B66] truncate">
                  https://kxdjpyvttdpfovlkpazm.supabase.co
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-slate-500">Bucket configuré :</span>
                <span className="font-mono font-bold text-slate-800">mygestion</span>
              </div>
              <div className="flex items-center justify-between gap-2 pt-1 border-t border-slate-200">
                <span className="text-slate-500">Statut du bucket :</span>
                {checkingSupabase ? (
                  <span className="text-slate-500 flex items-center gap-1">
                    <RefreshCw className="w-3 h-3 animate-spin" /> Vérification...
                  </span>
                ) : supabaseStatus?.bucketExists ? (
                  <span className="inline-flex items-center gap-1 font-bold text-emerald-700">
                    <CheckCircle2 className="w-3.5 h-3.5" /> Opérationnel
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 font-semibold text-amber-700">
                    <AlertCircle className="w-3.5 h-3.5" /> À initialiser dans Supabase
                  </span>
                )}
              </div>
            </div>

            {supabaseFeedback && (
              <div className="p-3 bg-slate-100 border border-slate-200 rounded-lg text-xs text-slate-700 whitespace-pre-line">
                {supabaseFeedback}
              </div>
            )}

            {!supabaseStatus?.bucketExists && (
              <div className="bg-amber-50/70 border border-amber-200 rounded-lg p-3.5 text-xs text-amber-900 space-y-2">
                <p className="font-bold">Instructions pour finaliser le stockage Supabase :</p>
                <ol className="list-decimal list-inside space-y-1 text-slate-700">
                  <li>Ouvrez votre console de projet Supabase (<span className="font-mono text-[11px]">kxdjpyvttdpfovlkpazm</span>).</li>
                  <li>Cliquez sur le menu <strong>Storage</strong> dans la barre latérale.</li>
                  <li>Cliquez sur <strong>« New bucket »</strong> et nommez-le <strong>« mygestion »</strong>.</li>
                  <li>Cochez l'option <strong>« Public bucket »</strong> pour autoriser le partage des documents institutionnels.</li>
                  <li>Cliquez sur <strong>Save</strong> puis revenez tester ici.</li>
                </ol>
                <p className="text-[11px] text-amber-800 italic">
                  Note : En attendant la création du bucket, vos documents et photos continuent d’être stockés en local sur le serveur sans aucune interruption.
                </p>
              </div>
            )}

            <div className="flex flex-col sm:flex-row gap-2 pt-2 border-t border-slate-200">
              <button
                type="button"
                disabled={checkingSupabase}
                onClick={handleTestSupabase}
                className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold bg-white border border-slate-300 rounded-lg hover:bg-slate-50 text-slate-700 disabled:opacity-60 cursor-pointer"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${checkingSupabase ? 'animate-spin' : ''}`} />
                <span>Tester la connexion</span>
              </button>
              <button
                type="button"
                disabled={syncingSupabase}
                onClick={handleSyncToSupabase}
                className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg disabled:opacity-60 cursor-pointer"
              >
                <Cloud className="w-3.5 h-3.5" />
                <span>{syncingSupabase ? 'Synchronisation...' : 'Synchroniser vers Supabase'}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

// --- 6. ANNOUNCEMENTS ---
export const AnnouncementsView: React.FC<{ currentUser: UserProfile }> = ({ currentUser }) => {
  const [announcements, setAnnouncements] = useState<Announcement[]>([]);
  const [showCreate, setShowCreate] = useState(false);
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [scope, setScope] = useState<'global' | 'pays' | 'departement'>(
    currentUser.role === 'drh' ? 'global' : currentUser.role === 'president_national' ? 'pays' : 'departement'
  );
  const [priority, setPriority] = useState<'info' | 'important' | 'urgent'>('info');

  const canCreate = currentUser.role !== 'membre';

  const load = async () => {
    const res = await apiFetch<{ announcements: Announcement[] }>('/api/announcements');
    setAnnouncements(res.announcements);
  };

  useEffect(() => {
    void load();
  }, []);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    await apiFetch('/api/announcements', {
      method: 'POST',
      body: JSON.stringify({ title, content, scope, priority }),
    });
    setShowCreate(false);
    setTitle('');
    setContent('');
    await load();
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#123B66] font-display">Annonces internes</h1>
          <p className="text-sm text-slate-600 mt-0.5">Communications officielles ciblées selon votre affectation</p>
        </div>
        {canCreate && (
          <button
            type="button"
            onClick={() => setShowCreate(true)}
            className="inline-flex items-center gap-2 px-4 py-2 bg-[#123B66] text-white text-xs font-semibold rounded-lg cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            Publier une annonce
          </button>
        )}
      </div>

      <div className="space-y-4">
        {announcements.length === 0 ? (
          <div className="bg-white border border-slate-200 rounded-lg p-8 text-center text-sm text-slate-500">
            <Megaphone className="w-7 h-7 text-slate-400 mx-auto mb-2" />
            Aucune annonce interne disponible.
          </div>
        ) : (
          announcements.map((a) => (
            <div key={a.id} className="bg-white border border-slate-200 rounded-lg p-5 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span
                  className={`text-xs font-semibold ${
                    a.priority === 'urgent'
                      ? 'text-rose-700'
                      : a.priority === 'important'
                        ? 'text-[#F28C28]'
                        : 'text-[#123B66]'
                  }`}
                >
                  {a.priority.toUpperCase()} · {a.scope}
                </span>
                <span className="text-xs font-mono text-slate-400">{a.created_at.slice(0, 10)}</span>
              </div>
              <h3 className="text-base font-bold text-[#123B66] font-display">{a.title}</h3>
              <p className="text-sm text-slate-700 whitespace-pre-line">{a.content}</p>
              <p className="text-xs text-slate-500 pt-1">Publiée par {a.author_name}</p>
            </div>
          ))
        )}
      </div>

      {showCreate && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-md p-6 shadow-xl">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-lg font-bold text-[#123B66] font-display">Nouvelle annonce interne</h2>
              <button type="button" onClick={() => setShowCreate(false)} className="text-slate-400 cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleCreate} className="space-y-3">
              <input
                type="text"
                required
                placeholder="Objet de l'annonce"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
              <div className="grid grid-cols-2 gap-3">
                <SubPageSelect
                  value={scope}
                  onChange={(val) => setScope(val as 'global' | 'pays' | 'departement')}
                  pageTitle="Sélectionner la portée de l’annonce"
                  searchable={false}
                  columns={1}
                  options={[
                    ...(currentUser.role === 'drh' ? [{ value: 'global', label: 'Toute l’organisation' }] : []),
                    ...(currentUser.role === 'drh' || currentUser.role === 'president_national'
                      ? [{ value: 'pays', label: 'Pays' }]
                      : []),
                    { value: 'departement', label: 'Département' },
                  ]}
                />
                <SubPageSelect
                  value={priority}
                  onChange={(val) => setPriority(val as 'info' | 'important' | 'urgent')}
                  pageTitle="Sélectionner le niveau de priorité"
                  searchable={false}
                  columns={1}
                  options={[
                    { value: 'info', label: 'Information' },
                    { value: 'important', label: 'Important' },
                    { value: 'urgent', label: 'Urgent' },
                  ]}
                />
              </div>
              <textarea
                rows={4}
                required
                placeholder="Contenu du communiqué..."
                value={content}
                onChange={(e) => setContent(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
              <button
                type="submit"
                className="w-full py-2.5 bg-[#123B66] text-white text-sm font-semibold rounded-lg cursor-pointer"
              >
                Publier l’annonce
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
