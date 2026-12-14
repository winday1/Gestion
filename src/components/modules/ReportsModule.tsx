import React, { useEffect, useState } from 'react';
import { BarChart3, Check, Download, FileText, Plus, Printer, X } from 'lucide-react';
import {
  apiFetch,
  downloadProtectedFile,
  fileToUploadPayload,
  REPORT_STAGE_LABELS,
  REPORT_TYPE_LABELS,
} from '../../lib/api.ts';
import type { Country, Department, Report, ReportType, UserProfile } from '../../shared/types.ts';
import { CountrySelector } from '../CountrySelector.tsx';
import { SubPageSelect } from '../SelectionSubPage.tsx';

export const ReportsModule: React.FC<{ currentUser: UserProfile }> = ({ currentUser }) => {
  const [reports, setReports] = useState<Report[]>([]);
  const [countries, setCountries] = useState<Country[]>([]);
  const [departments, setDepartments] = useState<Department[]>([]);
  const [synthesis, setSynthesis] = useState<{
    byCountry: { country_name: string; flag_emoji: string; total_reports: number; validated_reports: number; pending_drh: number }[];
    byDepartment: { department_name: string; total_reports: number; validated_reports: number }[];
  } | null>(null);
  const [showSynthesis, setShowSynthesis] = useState(false);
  const [showCreate, setShowCreate] = useState(false);
  const [commentMap, setCommentMap] = useState<Record<number, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  // Form
  const [title, setTitle] = useState('');
  const [type, setType] = useState<ReportType>('hebdomadaire');
  const [countryId, setCountryId] = useState(currentUser.country_id ? String(currentUser.country_id) : '');
  const [departmentId, setDepartmentId] = useState(currentUser.department_id ? String(currentUser.department_id) : '');
  const [period, setPeriod] = useState('');
  const [activitiesDone, setActivitiesDone] = useState('');
  const [results, setResults] = useState('');
  const [difficulties, setDifficulties] = useState('');
  const [unmetObjectives, setUnmetObjectives] = useState('');
  const [nextActions, setNextActions] = useState('');
  const [attachmentFile, setAttachmentFile] = useState<File | null>(null);

  const isDrh = currentUser.role === 'drh';

  const load = async () => {
    setError(null);
    try {
      const [rRes, cRes, dRes] = await Promise.all([
        apiFetch<{ reports: Report[] }>('/api/reports'),
        apiFetch<{ countries: Country[] }>('/api/countries'),
        apiFetch<{ departments: Department[] }>('/api/departments'),
      ]);
      setReports(rRes.reports);
      setCountries(cRes.countries);
      setDepartments(dRes.departments);
      if (!countryId && cRes.countries.length > 0) setCountryId(String(cRes.countries[0].id));

      if (isDrh) {
        const syn = await apiFetch<typeof synthesis>('/api/reports/synthesis');
        setSynthesis(syn);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur de chargement.');
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      let attachment = null;
      if (attachmentFile) attachment = await fileToUploadPayload(attachmentFile);
      await apiFetch('/api/reports', {
        method: 'POST',
        body: JSON.stringify({
          title,
          type,
          countryId: countryId ? Number(countryId) : currentUser.country_id,
          departmentId: departmentId ? Number(departmentId) : currentUser.department_id,
          period,
          activitiesDone,
          results,
          difficulties,
          unmetObjectives,
          nextActions,
          attachment,
        }),
      });
      setShowCreate(false);
      setTitle('');
      setPeriod('');
      setActivitiesDone('');
      setResults('');
      setDifficulties('');
      setUnmetObjectives('');
      setNextActions('');
      setAttachmentFile(null);
      setFeedback('Rapport soumis dans le circuit de validation hiérarchique.');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur lors de la soumission.');
    }
  };

  const handleValidate = async (reportId: number, decision: 'approve' | 'reject') => {
    setError(null);
    try {
      await apiFetch(`/api/reports/${reportId}/validate`, {
        method: 'PATCH',
        body: JSON.stringify({ decision, comment: commentMap[reportId] || '' }),
      });
      setFeedback(decision === 'approve' ? 'Rapport validé et transmis à l’étape suivante.' : 'Rapport refusé.');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Action impossible.');
    }
  };

  const canValidateReport = (r: Report): boolean => {
    if (isDrh && r.validation_stage !== 'valide' && r.validation_stage !== 'refuse') return true;
    if (currentUser.role === 'president_national' && r.validation_stage === 'en_attente_president') return true;
    if (currentUser.role === 'responsable_departement' && r.validation_stage === 'en_attente_responsable') return true;
    return false;
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 no-print">
        <div>
          <h1 className="text-2xl font-bold text-[#123B66] font-display">Rapports & Validation</h1>
          <p className="text-sm text-slate-600 mt-0.5">
            Circuit : Responsable départemental → Président national → DRH
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {isDrh && (
            <button
              type="button"
              onClick={() => setShowSynthesis((s) => !s)}
              className="inline-flex items-center gap-2 px-4 py-2 border border-slate-300 bg-white text-[#123B66] text-xs font-semibold rounded-lg cursor-pointer"
            >
              <BarChart3 className="w-4 h-4" />
              {showSynthesis ? 'Masquer synthèse' : 'Synthèse globale DRH'}
            </button>
          )}
          <button
            type="button"
            onClick={() => setShowCreate(true)}
            className="inline-flex items-center gap-2 px-4 py-2 bg-[#123B66] text-white text-xs font-semibold rounded-lg cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            Nouveau rapport
          </button>
        </div>
      </div>

      {error && <div className="p-3 bg-rose-50 border border-rose-200 rounded-lg text-rose-800 text-sm">{error}</div>}
      {feedback && (
        <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-lg text-emerald-800 text-sm">{feedback}</div>
      )}

      {isDrh && showSynthesis && synthesis && (
        <div className="bg-white border border-slate-200 rounded-lg p-6 space-y-5">
          <div className="flex items-center justify-between border-b border-slate-200 pb-3">
            <h2 className="text-base font-bold text-[#123B66] font-display">Synthèse globale des rapports — DRH</h2>
            <button
              type="button"
              onClick={() => window.print()}
              className="no-print inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold border border-slate-300 rounded-lg cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" />
              Imprimer
            </button>
          </div>
          <div className="grid md:grid-cols-2 gap-6">
            <div>
              <h3 className="text-xs font-bold text-slate-600 mb-2">Par pays</h3>
              <table className="w-full text-xs border border-slate-200">
                <thead className="bg-[#F4F6F8] text-left">
                  <tr>
                    <th className="p-2.5">Pays</th>
                    <th className="p-2.5 text-right">Total</th>
                    <th className="p-2.5 text-right">Validés</th>
                    <th className="p-2.5 text-right">Attente DRH</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {synthesis.byCountry.map((row) => (
                    <tr key={row.country_name}>
                      <td className="p-2.5 font-medium">
                        {row.flag_emoji} {row.country_name}
                      </td>
                      <td className="p-2.5 text-right font-mono tabular-nums">{row.total_reports}</td>
                      <td className="p-2.5 text-right font-mono tabular-nums text-emerald-700">{row.validated_reports}</td>
                      <td className="p-2.5 text-right font-mono tabular-nums text-[#F28C28]">{row.pending_drh}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div>
              <h3 className="text-xs font-bold text-slate-600 mb-2">Par département</h3>
              <table className="w-full text-xs border border-slate-200">
                <thead className="bg-[#F4F6F8] text-left">
                  <tr>
                    <th className="p-2.5">Département</th>
                    <th className="p-2.5 text-right">Total</th>
                    <th className="p-2.5 text-right">Validés</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {synthesis.byDepartment.map((row) => (
                    <tr key={row.department_name}>
                      <td className="p-2.5 font-medium">{row.department_name}</td>
                      <td className="p-2.5 text-right font-mono tabular-nums">{row.total_reports}</td>
                      <td className="p-2.5 text-right font-mono tabular-nums text-emerald-700">{row.validated_reports}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      <div className="space-y-4">
        {reports.length === 0 ? (
          <div className="bg-white border border-slate-200 rounded-lg p-8 text-center text-sm text-slate-500">
            Aucun rapport soumis dans ce périmètre.
          </div>
        ) : (
          reports.map((r) => (
            <div key={r.id} className="bg-white border border-slate-200 rounded-lg p-5 space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                    <span>{REPORT_TYPE_LABELS[r.type]}</span>
                    <span>·</span>
                    <span>{r.period}</span>
                    <span>·</span>
                    <span>{r.country_name}</span>
                    {r.department_name && (
                      <>
                        <span>·</span>
                        <span>{r.department_name}</span>
                      </>
                    )}
                  </div>
                  <h3 className="text-base font-bold text-[#123B66] font-display mt-1">{r.title}</h3>
                  <p className="text-xs text-slate-500">Auteur : {r.author_name}</p>
                </div>
                <span
                  className={`text-xs font-semibold ${
                    r.validation_stage === 'valide'
                      ? 'text-emerald-700'
                      : r.validation_stage === 'refuse'
                        ? 'text-rose-700'
                        : 'text-[#F28C28]'
                  }`}
                >
                  {REPORT_STAGE_LABELS[r.validation_stage]}
                </span>
              </div>

              <div className="grid md:grid-cols-2 gap-4 text-xs text-slate-700 bg-[#F4F6F8] p-4 rounded-lg">
                <div>
                  <p className="font-semibold text-[#123B66]">Activités réalisées</p>
                  <p className="mt-1 whitespace-pre-line">{r.activities_done}</p>
                </div>
                <div>
                  <p className="font-semibold text-[#123B66]">Résultats obtenus</p>
                  <p className="mt-1 whitespace-pre-line">{r.results}</p>
                </div>
                {r.difficulties && (
                  <div>
                    <p className="font-semibold text-[#123B66]">Difficultés</p>
                    <p className="mt-1">{r.difficulties}</p>
                  </div>
                )}
                <div>
                  <p className="font-semibold text-[#123B66]">Prochaines actions</p>
                  <p className="mt-1">{r.next_actions}</p>
                </div>
              </div>

              {r.attachment_name && (
                <div>
                  <button
                    type="button"
                    onClick={() =>
                      downloadProtectedFile(`/api/reports/${r.id}/attachment`, r.attachment_name || 'rapport-doc.pdf')
                    }
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs text-[#123B66] bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer font-medium"
                  >
                    <FileText className="w-3.5 h-3.5 text-slate-500" />
                    <span>Pièce jointe : {r.attachment_name}</span>
                    <Download className="w-3 h-3 text-slate-400 ml-1" />
                  </button>
                </div>
              )}

              {canValidateReport(r) && (
                <div className="pt-3 border-t border-slate-100 flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                  <input
                    type="text"
                    placeholder="Commentaire de validation..."
                    value={commentMap[r.id] || ''}
                    onChange={(e) => setCommentMap((prev) => ({ ...prev, [r.id]: e.target.value }))}
                    className="flex-1 px-3 py-1.5 text-xs border border-slate-300 rounded-lg"
                  />
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => handleValidate(r.id, 'approve')}
                      className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold bg-emerald-700 text-white rounded-lg cursor-pointer"
                    >
                      <Check className="w-3.5 h-3.5" />
                      Valider
                    </button>
                    <button
                      type="button"
                      onClick={() => handleValidate(r.id, 'reject')}
                      className="px-3 py-1.5 text-xs font-semibold bg-rose-700 text-white rounded-lg cursor-pointer"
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

      {showCreate && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-xl p-6 shadow-xl my-8">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-lg font-bold text-[#123B66] font-display">Soumettre un rapport</h2>
              <button type="button" onClick={() => setShowCreate(false)} className="text-slate-400 cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSubmit} className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Titre du rapport</label>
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
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Type</label>
                  <SubPageSelect
                    value={type}
                    onChange={(val) => setType(val as ReportType)}
                    pageTitle="Sélectionner le type de rapport"
                    searchable={false}
                    columns={1}
                    options={Object.entries(REPORT_TYPE_LABELS).map(([val, label]) => ({
                      value: val,
                      label,
                    }))}
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Période (ex: Semaine 50 / Déc 2026)</label>
                  <input
                    type="text"
                    required
                    value={period}
                    onChange={(e) => setPeriod(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
              </div>
              {isDrh && (
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Pays</label>
                    <CountrySelector
                      mode="representations"
                      required
                      value={countryId}
                      representations={countries}
                      onChange={(val) => setCountryId(val)}
                      placeholder="Sélectionner une représentation..."
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Département</label>
                    <SubPageSelect
                      value={departmentId}
                      onChange={setDepartmentId}
                      allowEmpty
                      emptyLabel="National"
                      pageTitle="Sélectionner un département"
                      options={departments.map((d) => ({
                        value: String(d.id),
                        label: d.name,
                        subtitle: d.description,
                      }))}
                    />
                  </div>
                </div>
              )}
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Activités réalisées</label>
                <textarea
                  rows={2}
                  required
                  value={activitiesDone}
                  onChange={(e) => setActivitiesDone(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Résultats</label>
                <textarea
                  rows={2}
                  required
                  value={results}
                  onChange={(e) => setResults(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Difficultés</label>
                  <input
                    type="text"
                    value={difficulties}
                    onChange={(e) => setDifficulties(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Objectifs non atteints</label>
                  <input
                    type="text"
                    value={unmetObjectives}
                    onChange={(e) => setUnmetObjectives(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Prochaines actions</label>
                <textarea
                  rows={2}
                  required
                  value={nextActions}
                  onChange={(e) => setNextActions(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <input
                type="file"
                onChange={(e) => setAttachmentFile(e.target.files?.[0] || null)}
                className="text-xs text-slate-600"
              />
              <button
                type="submit"
                className="w-full py-2.5 bg-[#123B66] text-white text-sm font-semibold rounded-lg cursor-pointer"
              >
                Soumettre le rapport
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
