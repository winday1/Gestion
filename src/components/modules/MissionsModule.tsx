import React, { useEffect, useState } from 'react';
import { CheckCircle2, Download, FileText, Plus, Upload, X } from 'lucide-react';
import {
  apiFetch,
  downloadProtectedFile,
  fileToUploadPayload,
  MISSION_PRIORITY_LABELS,
  MISSION_STATUS_LABELS,
} from '../../lib/api.ts';
import type {
  Country,
  Department,
  Mission,
  MissionPriority,
  MissionStatus,
  UserProfile,
} from '../../shared/types.ts';
import { CountrySelector } from '../CountrySelector.tsx';
import { SubPageSelect } from '../SelectionSubPage.tsx';

export const MissionsModule: React.FC<{ currentUser: UserProfile }> = ({ currentUser }) => {
  const [missions, setMissions] = useState<Mission[]>([]);
  const [countries, setCountries] = useState<Country[]>([]);
  const [departments, setDepartments] = useState<Department[]>([]);
  const [recipients, setRecipients] = useState<
    { id: number; member_code: string; first_name: string; last_name: string; role: string }[]
  >([]);
  const [filterStatus, setFilterStatus] = useState<string>('');
  const [showCreate, setShowCreate] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  // Create form
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [countryId, setCountryId] = useState<string>(currentUser.country_id ? String(currentUser.country_id) : '');
  const [departmentId, setDepartmentId] = useState<string>(
    currentUser.department_id ? String(currentUser.department_id) : ''
  );
  const [selectedRecipients, setSelectedRecipients] = useState<number[]>([]);
  const [startDate, setStartDate] = useState(new Date().toISOString().slice(0, 10));
  const [dueDate, setDueDate] = useState('');
  const [priority, setPriority] = useState<MissionPriority>('moyenne');
  const [expectedResult, setExpectedResult] = useState('');
  const [attachmentFile, setAttachmentFile] = useState<File | null>(null);

  const canCreate = currentUser.role !== 'membre';

  const load = async () => {
    setError(null);
    try {
      const qs = filterStatus ? `?status=${filterStatus}` : '';
      const [mRes, cRes, dRes] = await Promise.all([
        apiFetch<{ missions: Mission[] }>(`/api/missions${qs}`),
        apiFetch<{ countries: Country[] }>('/api/countries'),
        apiFetch<{ departments: Department[] }>('/api/departments'),
      ]);
      setMissions(mRes.missions);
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
  }, [filterStatus]);

  useEffect(() => {
    if (!showCreate || !canCreate) return;
    const qs = new URLSearchParams();
    if (countryId) qs.set('countryId', countryId);
    if (departmentId) qs.set('departmentId', departmentId);
    apiFetch<{ recipients: { id: number; member_code: string; first_name: string; last_name: string; role: string }[] }>(
      `/api/missions/eligible-recipients?${qs.toString()}`
    )
      .then((res) => setRecipients(res.recipients))
      .catch(() => setRecipients([]));
  }, [showCreate, countryId, departmentId]);

  const toggleRecipient = (id: number) => {
    setSelectedRecipients((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      let attachment = null;
      if (attachmentFile) attachment = await fileToUploadPayload(attachmentFile);
      await apiFetch('/api/missions', {
        method: 'POST',
        body: JSON.stringify({
          title,
          description,
          countryId: Number(countryId),
          departmentId: Number(departmentId),
          assigneeIds: selectedRecipients,
          startDate,
          dueDate,
          priority,
          expectedResult,
          attachment,
        }),
      });
      setShowCreate(false);
      setTitle('');
      setDescription('');
      setExpectedResult('');
      setSelectedRecipients([]);
      setAttachmentFile(null);
      setFeedback('Mission créée et transmise uniquement aux destinataires sélectionnés.');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Impossible de créer la mission.');
    }
  };

  const handleStatusChange = async (missionId: number, status: MissionStatus) => {
    await apiFetch(`/api/missions/${missionId}`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    });
    await load();
  };

  const handleToggleMyCompletion = async (missionId: number, currentVal: number) => {
    await apiFetch(`/api/missions/${missionId}`, {
      method: 'PATCH',
      body: JSON.stringify({ toggleMyCompletion: currentVal === 0 }),
    });
    await load();
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#123B66] font-display">Missions & Objectifs</h1>
          <p className="text-sm text-slate-600 mt-0.5">
            Attribution ciblée et suivi d’exécution sans diffusion non autorisée
          </p>
        </div>
        {canCreate && (
          <button
            type="button"
            onClick={() => setShowCreate(true)}
            className="inline-flex items-center gap-2 px-4 py-2 bg-[#123B66] text-white text-xs font-semibold rounded-lg cursor-pointer self-start"
          >
            <Plus className="w-4 h-4" />
            Nouvelle mission
          </button>
        )}
      </div>

      {error && <div className="p-3 bg-rose-50 border border-rose-200 rounded-lg text-rose-800 text-sm">{error}</div>}
      {feedback && (
        <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-lg text-emerald-800 text-sm">{feedback}</div>
      )}

      <div className="flex flex-wrap gap-1 p-1 bg-slate-200/70 rounded-lg w-fit">
        <button
          type="button"
          onClick={() => setFilterStatus('')}
          className={`px-3 py-1.5 text-xs font-semibold rounded-md cursor-pointer ${
            filterStatus === '' ? 'bg-white text-[#123B66] shadow-sm' : 'text-slate-600'
          }`}
        >
          Toutes
        </button>
        {Object.entries(MISSION_STATUS_LABELS).map(([val, label]) => (
          <button
            key={val}
            type="button"
            onClick={() => setFilterStatus(val)}
            className={`px-3 py-1.5 text-xs font-semibold rounded-md cursor-pointer ${
              filterStatus === val ? 'bg-white text-[#123B66] shadow-sm' : 'text-slate-600'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      <div className="space-y-4">
        {missions.length === 0 ? (
          <div className="bg-white border border-slate-200 rounded-lg p-8 text-center text-sm text-slate-500">
            Aucune mission trouvée dans votre périmètre.
          </div>
        ) : (
          missions.map((m) => {
            const myAssignment = m.assignees.find((a) => a.user_id === currentUser.id);
            return (
              <div key={m.id} className="bg-white border border-slate-200 rounded-lg p-5 space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                      <span>{m.country_name}</span>
                      <span>·</span>
                      <span>{m.department_name}</span>
                      <span>·</span>
                      <span>Priorité {MISSION_PRIORITY_LABELS[m.priority]}</span>
                      <span>·</span>
                      <span className="font-mono tabular-nums">
                        {m.start_date} → {m.due_date}
                      </span>
                    </div>
                    <h3 className="mt-1 text-base font-bold text-[#123B66] font-display">{m.title}</h3>
                  </div>

                  <div className="w-40 shrink-0">
                    <SubPageSelect
                      compact
                      value={m.status}
                      onChange={(val) => handleStatusChange(m.id, val as MissionStatus)}
                      pageTitle={`Statut mission — ${m.title}`}
                      searchable={false}
                      columns={1}
                      options={Object.entries(MISSION_STATUS_LABELS).map(([val, label]) => ({
                        value: val,
                        label,
                      }))}
                    />
                  </div>
                </div>

                <p className="text-sm text-slate-700">{m.description}</p>
                <p className="text-xs text-slate-600">
                  <strong>Résultat attendu :</strong> {m.expected_result}
                </p>

                {m.attachment_name && (
                  <div className="pt-2">
                    <button
                      type="button"
                      onClick={() =>
                        downloadProtectedFile(`/api/missions/${m.id}/attachment`, m.attachment_name || 'mission-doc.pdf')
                      }
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs text-[#123B66] bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer font-medium"
                    >
                      <FileText className="w-3.5 h-3.5 text-slate-500" />
                      <span>{m.attachment_name}</span>
                      <Download className="w-3 h-3 text-slate-400 ml-1" />
                    </button>
                  </div>
                )}

                <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3 text-xs">
                  <div className="text-slate-600">
                    <strong>Destinataires ciblés :</strong>{' '}
                    {m.assignees.map((a) => `${a.full_name}${a.completed ? ' (fait)' : ''}`).join(', ') || 'Aucun'}
                  </div>

                  {myAssignment && (
                    <button
                      type="button"
                      onClick={() => handleToggleMyCompletion(m.id, myAssignment.completed)}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg font-semibold cursor-pointer ${
                        myAssignment.completed
                          ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                          : 'bg-[#123B66] text-white'
                      }`}
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      {myAssignment.completed ? 'Tâche complétée' : 'Marquer ma part terminée'}
                    </button>
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>

      {showCreate && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-xl p-6 shadow-xl my-8">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-lg font-bold text-[#123B66] font-display">Créer une mission ciblée</h2>
              <button type="button" onClick={() => setShowCreate(false)} className="text-slate-400 cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleCreate} className="space-y-3.5">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Titre de la mission</label>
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
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Pays</label>
                  <CountrySelector
                    mode="representations"
                    required
                    disabled={currentUser.role !== 'drh'}
                    value={countryId}
                    representations={countries}
                    onChange={(val) => setCountryId(val)}
                    placeholder="Sélectionner une représentation..."
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Département</label>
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
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Destinataires autorisés (sélection obligatoire)
                </label>
                <div className="max-h-32 overflow-y-auto border border-slate-300 rounded-lg p-2 space-y-1 bg-[#F4F6F8]">
                  {recipients.length === 0 ? (
                    <p className="text-xs text-slate-500 p-1">
                      Aucun membre actif trouvé pour ce pays/département.
                    </p>
                  ) : (
                    recipients.map((r) => (
                      <label key={r.id} className="flex items-center gap-2 text-xs text-slate-800 p-1 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={selectedRecipients.includes(r.id)}
                          onChange={() => toggleRecipient(r.id)}
                        />
                        <span>
                          {r.first_name} {r.last_name} ({r.member_code})
                        </span>
                      </label>
                    ))
                  )}
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Début</label>
                  <input
                    type="date"
                    required
                    value={startDate}
                    onChange={(e) => setStartDate(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Échéance</label>
                  <input
                    type="date"
                    required
                    value={dueDate}
                    onChange={(e) => setDueDate(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Priorité</label>
                  <SubPageSelect
                    value={priority}
                    onChange={(val) => setPriority(val as MissionPriority)}
                    pageTitle="Sélectionner la priorité"
                    searchable={false}
                    columns={1}
                    options={Object.entries(MISSION_PRIORITY_LABELS).map(([val, label]) => ({
                      value: val,
                      label,
                    }))}
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Description</label>
                <textarea
                  rows={2}
                  required
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Résultat attendu</label>
                <input
                  type="text"
                  required
                  value={expectedResult}
                  onChange={(e) => setExpectedResult(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>

              <div>
                <label className="flex items-center gap-2 px-3 py-2 border border-dashed border-slate-300 rounded-lg text-xs text-slate-600 cursor-pointer">
                  <Upload className="w-4 h-4 text-[#123B66]" />
                  <span>{attachmentFile ? attachmentFile.name : 'Joindre un document (optionnel)'}</span>
                  <input type="file" className="hidden" onChange={(e) => setAttachmentFile(e.target.files?.[0] || null)} />
                </label>
              </div>

              <button
                type="submit"
                className="w-full py-2.5 bg-[#123B66] text-white text-sm font-semibold rounded-lg cursor-pointer"
              >
                Créer et notifier les destinataires
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
