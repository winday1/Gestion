import React, { useEffect, useMemo, useState } from 'react';
import { ArrowUpRight, Clock, Plus, Trash2, X } from 'lucide-react';
import { apiFetch } from '../../lib/api.ts';
import type {
  CountdownCategory,
  CountdownImportance,
  CountdownItem,
  Country,
  Department,
  UserProfile,
} from '../../shared/types.ts';
import { CountrySelector } from '../CountrySelector.tsx';
import { SubPageSelect } from '../SelectionSubPage.tsx';

const CATEGORY_LABELS: Record<CountdownCategory, string> = {
  assemblee: 'Assemblée / Réunion',
  echeance: 'Échéance importante',
  mission: 'Mission',
  formation: 'Formation',
  gouvernance: 'Gouvernance',
  evenement: 'Événement institutionnel',
};

const IMPORTANCE_LABELS: Record<CountdownImportance, string> = {
  normal: 'Normal',
  important: 'Important',
  critique: 'Critique',
};

export function formatRemaining(targetIso: string, nowMs: number) {
  const targetMs = new Date(targetIso).getTime();
  if (Number.isNaN(targetMs)) {
    return { expired: false, days: 0, hours: 0, minutes: 0, seconds: 0, urgentLevel: 'normal' as const };
  }
  const diff = targetMs - nowMs;
  if (diff <= 0) {
    return { expired: true, days: 0, hours: 0, minutes: 0, seconds: 0, urgentLevel: 'expired' as const };
  }
  const totalSec = Math.floor(diff / 1000);
  const days = Math.floor(totalSec / 86400);
  const hours = Math.floor((totalSec % 86400) / 3600);
  const minutes = Math.floor((totalSec % 3600) / 60);
  const seconds = totalSec % 60;
  const urgentLevel = diff < 24 * 3600 * 1000 ? 'critical' : diff < 72 * 3600 * 1000 ? 'soon' : 'normal';
  return { expired: false, days, hours, minutes, seconds, urgentLevel };
}

export const LiveCountdownBadge: React.FC<{ targetAt: string; nowMs: number }> = ({ targetAt, nowMs }) => {
  const rem = formatRemaining(targetAt, nowMs);
  const pad = (n: number) => String(n).padStart(2, '0');

  if (rem.expired) {
    return (
      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-rose-100 text-rose-800 text-xs font-mono font-bold">
        Échéance atteinte
      </span>
    );
  }

  const colorCls =
    rem.urgentLevel === 'critical'
      ? 'bg-rose-50 text-rose-800 border-rose-200'
      : rem.urgentLevel === 'soon'
        ? 'bg-amber-50 text-[#C26A12] border-amber-200'
        : 'bg-[#123B66]/5 text-[#123B66] border-[#123B66]/20';

  return (
    <div className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border text-xs font-mono font-bold tabular-nums ${colorCls}`}>
      <Clock className="w-3.5 h-3.5 shrink-0" />
      <span>
        {rem.days > 0 ? `${rem.days}j ` : ''}
        {pad(rem.hours)}:{pad(rem.minutes)}:{pad(rem.seconds)}
      </span>
    </div>
  );
};

export const CountdownsDashboardStrip: React.FC<{
  countdowns: CountdownItem[];
  onNavigate: (module: string) => void;
}> = ({ countdowns, onNavigate }) => {
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    const id = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);

  const upcoming = useMemo(() => {
    const active = countdowns.filter((c) => new Date(c.target_at).getTime() > nowMs - 3600 * 1000);
    return active.slice(0, 3);
  }, [countdowns, nowMs]);

  return (
    <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
      <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Clock className="w-4 h-4 text-[#F28C28]" />
          <h2 className="text-sm font-bold text-[#123B66] font-display">
            Comptes à rebours — Échéances & rendez-vous importants
          </h2>
        </div>
        <button
          type="button"
          onClick={() => onNavigate('countdowns')}
          className="text-xs font-semibold text-[#123B66] hover:underline inline-flex items-center gap-1 cursor-pointer shrink-0"
        >
          Gérer / Tout voir <ArrowUpRight className="w-3.5 h-3.5" />
        </button>
      </div>

      {upcoming.length === 0 ? (
        <div className="px-5 py-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-slate-500">
          <span>Aucune échéance ou événement critique imminent pour votre périmètre.</span>
          <button
            type="button"
            onClick={() => onNavigate('countdowns')}
            className="text-[#F28C28] font-semibold hover:underline cursor-pointer self-start sm:self-auto"
          >
            Créer un compte à rebours
          </button>
        </div>
      ) : (
        <div className="grid md:grid-cols-3 divide-y md:divide-y-0 md:divide-x divide-slate-100">
          {upcoming.map((item) => (
            <div key={item.id} className="p-4 flex flex-col justify-between gap-3 hover:bg-slate-50/60">
              <div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold text-[#F28C28]">
                    {CATEGORY_LABELS[item.category] || item.category}
                  </span>
                  {item.importance === 'critique' && (
                    <span className="text-[11px] font-bold text-rose-700">CRITIQUE</span>
                  )}
                </div>
                <p className="text-sm font-bold text-[#123B66] mt-1 line-clamp-1">{item.title}</p>
                {item.description && <p className="text-xs text-slate-500 mt-0.5 line-clamp-1">{item.description}</p>}
              </div>

              <div className="flex items-center justify-between gap-2 pt-1">
                <LiveCountdownBadge targetAt={item.target_at} nowMs={nowMs} />
                <button
                  type="button"
                  onClick={() => onNavigate(item.link_module || 'countdowns')}
                  className="text-xs font-semibold text-[#123B66] hover:underline cursor-pointer"
                >
                  Ouvrir
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

export const CountdownsView: React.FC<{
  currentUser: UserProfile;
  onNavigate: (module: string) => void;
}> = ({ currentUser, onNavigate }) => {
  const [countdowns, setCountdowns] = useState<CountdownItem[]>([]);
  const [countries, setCountries] = useState<Country[]>([]);
  const [departments, setDepartments] = useState<Department[]>([]);
  const [filterCategory, setFilterCategory] = useState('');
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [showCreate, setShowCreate] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  // Create form
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState<CountdownCategory>('echeance');
  const [targetAt, setTargetAt] = useState('');
  const [importance, setImportance] = useState<CountdownImportance>('important');
  const [scope, setScope] = useState<'global' | 'pays' | 'departement'>(
    currentUser.role === 'drh' ? 'global' : currentUser.role === 'president_national' ? 'pays' : 'departement'
  );
  const [countryId, setCountryId] = useState(currentUser.country_id ? String(currentUser.country_id) : '');
  const [departmentId, setDepartmentId] = useState(currentUser.department_id ? String(currentUser.department_id) : '');

  const canCreate = currentUser.role !== 'membre';

  const load = async () => {
    const [cdRes, cRes, dRes] = await Promise.all([
      apiFetch<{ countdowns: CountdownItem[] }>('/api/countdowns'),
      apiFetch<{ countries: Country[] }>('/api/countries'),
      apiFetch<{ departments: Department[] }>('/api/departments'),
    ]);
    setCountdowns(cdRes.countdowns);
    setCountries(cRes.countries);
    setDepartments(dRes.departments);
    if (!countryId && cRes.countries.length > 0) setCountryId(String(cRes.countries[0].id));
  };

  useEffect(() => {
    void load();
  }, []);

  useEffect(() => {
    const id = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);

  const visibleCountdowns = useMemo(() => {
    if (!filterCategory) return countdowns;
    return countdowns.filter((c) => c.category === filterCategory);
  }, [countdowns, filterCategory]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setFeedback(null);
    try {
      await apiFetch('/api/countdowns', {
        method: 'POST',
        body: JSON.stringify({
          title,
          description,
          category,
          targetAt,
          importance,
          scope,
          countryId: scope === 'global' ? null : countryId ? Number(countryId) : null,
          departmentId: scope === 'departement' && departmentId ? Number(departmentId) : null,
        }),
      });
      setShowCreate(false);
      setTitle('');
      setDescription('');
      setTargetAt('');
      setFeedback('Compte à rebours important enregistré et notifié aux membres concernés.');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur lors de la création.');
    }
  };

  const handleDelete = async (sourceId: number) => {
    await apiFetch(`/api/countdowns/${sourceId}`, { method: 'DELETE' });
    await load();
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#123B66] font-display">Comptes à rebours & Échéances importantes</h1>
          <p className="text-sm text-slate-600 mt-0.5">
            Décompte en direct des échéances critiques, réunions, missions et formations
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="w-52">
            <SubPageSelect
              compact
              value={filterCategory}
              onChange={setFilterCategory}
              allowEmpty
              emptyLabel="Toutes les catégories"
              pageTitle="Filtrer par catégorie d'échéance"
              searchable={false}
              columns={1}
              options={Object.entries(CATEGORY_LABELS).map(([val, label]) => ({
                value: val,
                label,
              }))}
            />
          </div>

          {canCreate && (
            <button
              type="button"
              onClick={() => setShowCreate(true)}
              className="inline-flex items-center gap-2 px-4 py-2 bg-[#123B66] hover:bg-[#0D2C4D] text-white text-xs font-semibold rounded-lg cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              Nouveau compte à rebours
            </button>
          )}
        </div>
      </div>

      {error && <div className="p-3 bg-rose-50 border border-rose-200 rounded-lg text-rose-800 text-sm">{error}</div>}
      {feedback && (
        <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-lg text-emerald-800 text-sm">{feedback}</div>
      )}

      <div className="grid md:grid-cols-2 gap-4">
        {visibleCountdowns.length === 0 ? (
          <div className="md:col-span-2 bg-white border border-slate-200 rounded-lg p-10 text-center text-sm text-slate-500">
            <Clock className="w-8 h-8 text-slate-400 mx-auto mb-2" />
            Aucun compte à rebours ou échéance à venir pour ce filtre.
          </div>
        ) : (
          visibleCountdowns.map((item) => {
            const rem = formatRemaining(item.target_at, nowMs);
            const targetDateFormatted = new Date(item.target_at).toLocaleString('fr-FR', {
              dateStyle: 'medium',
              timeStyle: 'short',
            });
            return (
              <div
                key={item.id}
                className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between gap-4"
              >
                <div className="space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className="font-semibold text-[#F28C28]">
                        {CATEGORY_LABELS[item.category] || item.category}
                      </span>
                      <span className="text-slate-400">·</span>
                      <span
                        className={`font-semibold ${
                          item.importance === 'critique'
                            ? 'text-rose-700'
                            : item.importance === 'important'
                              ? 'text-[#123B66]'
                              : 'text-slate-500'
                        }`}
                      >
                        {IMPORTANCE_LABELS[item.importance]}
                      </span>
                    </div>
                    {item.can_delete && item.source === 'custom' && (
                      <button
                        type="button"
                        onClick={() => handleDelete(item.source_id)}
                        className="text-slate-400 hover:text-rose-600 cursor-pointer"
                        title="Supprimer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>

                  <h3 className="text-base font-bold text-[#123B66] font-display">{item.title}</h3>
                  {item.description && <p className="text-sm text-slate-600">{item.description}</p>}

                  <p className="text-xs text-slate-500">
                    Cible : <strong>{targetDateFormatted}</strong>
                    {item.country_name ? ` · ${item.country_flag || ''} ${item.country_name}` : ' · Global iDEVENIR'}
                    {item.department_name ? ` · ${item.department_name}` : ''}
                  </p>
                </div>

                <div className="pt-3 border-t border-slate-100 flex items-center justify-between gap-3">
                  {rem.expired ? (
                    <span className="text-xs font-mono font-bold text-rose-700">Échéance atteinte</span>
                  ) : (
                    <div className="grid grid-cols-4 gap-1.5 text-center font-mono tabular-nums">
                      <div className="bg-[#F4F6F8] px-2.5 py-1.5 rounded-md">
                        <p className="text-sm font-bold text-[#123B66]">{rem.days}</p>
                        <p className="text-[10px] text-slate-500">JOURS</p>
                      </div>
                      <div className="bg-[#F4F6F8] px-2.5 py-1.5 rounded-md">
                        <p className="text-sm font-bold text-[#123B66]">{String(rem.hours).padStart(2, '0')}</p>
                        <p className="text-[10px] text-slate-500">HRS</p>
                      </div>
                      <div className="bg-[#F4F6F8] px-2.5 py-1.5 rounded-md">
                        <p className="text-sm font-bold text-[#123B66]">{String(rem.minutes).padStart(2, '0')}</p>
                        <p className="text-[10px] text-slate-500">MIN</p>
                      </div>
                      <div className="bg-[#123B66] px-2.5 py-1.5 rounded-md text-white">
                        <p className="text-sm font-bold">{String(rem.seconds).padStart(2, '0')}</p>
                        <p className="text-[10px] text-slate-200">SEC</p>
                      </div>
                    </div>
                  )}

                  {item.source !== 'custom' && (
                    <button
                      type="button"
                      onClick={() => onNavigate(item.link_module)}
                      className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold border border-slate-300 rounded-lg text-[#123B66] hover:border-[#123B66] cursor-pointer shrink-0"
                    >
                      Voir module <ArrowUpRight className="w-3.5 h-3.5" />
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
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-lg p-6 shadow-xl my-8">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-lg font-bold text-[#123B66] font-display">Nouveau compte à rebours important</h2>
              <button type="button" onClick={() => setShowCreate(false)} className="text-slate-400 cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleCreate} className="space-y-3.5">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Titre de l’échéance / événement</label>
                <input
                  type="text"
                  required
                  placeholder="Ex: Assemblée Générale Annuelle iDEVENIR"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Catégorie</label>
                  <SubPageSelect
                    value={category}
                    onChange={(val) => setCategory(val as CountdownCategory)}
                    pageTitle="Sélectionner la catégorie"
                    searchable={false}
                    columns={1}
                    options={Object.entries(CATEGORY_LABELS).map(([val, label]) => ({
                      value: val,
                      label,
                    }))}
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Importance</label>
                  <SubPageSelect
                    value={importance}
                    onChange={(val) => setImportance(val as CountdownImportance)}
                    pageTitle="Sélectionner le niveau d'importance"
                    searchable={false}
                    columns={1}
                    options={Object.entries(IMPORTANCE_LABELS).map(([val, label]) => ({
                      value: val,
                      label,
                    }))}
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Date et heure cible</label>
                <input
                  type="datetime-local"
                  required
                  value={targetAt}
                  onChange={(e) => setTargetAt(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Portée</label>
                  <SubPageSelect
                    value={scope}
                    onChange={(val) => setScope(val as 'global' | 'pays' | 'departement')}
                    pageTitle="Sélectionner la portée"
                    searchable={false}
                    columns={1}
                    options={[
                      ...(currentUser.role === 'drh' ? [{ value: 'global', label: 'Toute l’organisation' }] : []),
                      ...(currentUser.role === 'drh' || currentUser.role === 'president_national'
                        ? [{ value: 'pays', label: 'Représentation nationale' }]
                        : []),
                      { value: 'departement', label: 'Département' },
                    ]}
                  />
                </div>
                {scope !== 'global' && currentUser.role === 'drh' && (
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Pays</label>
                    <CountrySelector
                      mode="representations"
                      required
                      value={countryId}
                      representations={countries}
                      onChange={(val) => setCountryId(val)}
                      placeholder="Sélectionner..."
                    />
                  </div>
                )}
              </div>

              {scope === 'departement' && currentUser.role !== 'responsable_departement' && (
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Département</label>
                  <SubPageSelect
                    value={departmentId}
                    onChange={setDepartmentId}
                    allowEmpty
                    emptyLabel="Tous départements"
                    pageTitle="Sélectionner un département"
                    options={departments.map((d) => ({
                      value: String(d.id),
                      label: d.name,
                      subtitle: d.description,
                    }))}
                  />
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Description / Consignes</label>
                <textarea
                  rows={2}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Détails clés, livrables attendus avant l'échéance..."
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>

              <button
                type="submit"
                className="w-full py-2.5 bg-[#123B66] text-white text-sm font-semibold rounded-lg cursor-pointer"
              >
                Créer et notifier l’équipe
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
