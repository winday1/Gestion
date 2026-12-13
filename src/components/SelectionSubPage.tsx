import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ArrowLeft, Check, ChevronDown, Search, X } from 'lucide-react';

export interface SelectionOption {
  value: string;
  label: string;
  subtitle?: string;
  badge?: string;
  rightBadge?: string;
  flag?: string;
  searchKeywords?: string;
  disabled?: boolean;
  disabledNote?: string;
}

function normalizeText(input: string): string {
  return input
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

interface SubPageModalProps {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  options: SelectionOption[];
  value: string;
  onSelect: (value: string, option: SelectionOption | null) => void;
  allowEmpty?: boolean;
  emptyLabel?: string;
  searchPlaceholder?: string;
  searchable?: boolean;
  columns?: 1 | 2;
}

export const SelectionSubPageModal: React.FC<SubPageModalProps> = ({
  open,
  onClose,
  title,
  subtitle,
  options,
  value,
  onSelect,
  allowEmpty = false,
  emptyLabel = 'Aucun / Tout afficher',
  searchPlaceholder = 'Rechercher dans la liste...',
  searchable = true,
  columns = 2,
}) => {
  const [query, setQuery] = useState('');
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!open) {
      setQuery('');
      return;
    }
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKey);
    const timer = setTimeout(() => {
      searchInputRef.current?.focus();
    }, 30);
    return () => {
      window.removeEventListener('keydown', handleKey);
      clearTimeout(timer);
    };
  }, [open, onClose]);

  const filtered = useMemo(() => {
    const q = normalizeText(query);
    if (!q) return options;
    const qNoPlus = q.replace(/^\+/, '');
    return options.filter((opt) => {
      const hay = normalizeText(
        `${opt.label} ${opt.subtitle || ''} ${opt.badge || ''} ${opt.rightBadge || ''} ${opt.searchKeywords || ''}`
      );
      if (hay.includes(q)) return true;
      if (qNoPlus && opt.rightBadge && normalizeText(opt.rightBadge).replace(/^\+/, '').includes(qNoPlus)) {
        return true;
      }
      return false;
    });
  }, [options, query]);

  if (!open || typeof document === 'undefined') return null;

  return createPortal(
    <div
      className="fixed inset-0 z-[90] bg-[#F4F6F8] flex flex-col"
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      {/* Institutional Header */}
      <header className="bg-[#123B66] text-white border-b border-white/10 px-4 sm:px-6 py-3.5 shrink-0">
        <div className="max-w-5xl mx-auto flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={onClose}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-white/10 hover:bg-white/20 text-white rounded-lg transition-colors cursor-pointer shrink-0"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>Retour</span>
            </button>
            <div className="min-w-0">
              <h2 className="text-base sm:text-lg font-bold font-display truncate">{title}</h2>
              {subtitle && <p className="text-xs text-slate-300 truncate">{subtitle}</p>}
            </div>
          </div>
          <span className="text-xs font-mono bg-white/10 px-2.5 py-1 rounded-md shrink-0">
            {filtered.length} choix
          </span>
        </div>
      </header>

      {/* Search Bar */}
      {searchable && (
        <div className="bg-white border-b border-slate-200 px-4 sm:px-6 py-3 shrink-0">
          <div className="max-w-5xl mx-auto relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
            <input
              ref={searchInputRef}
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={searchPlaceholder}
              className="w-full pl-10 pr-10 py-2.5 text-sm bg-[#F4F6F8] border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-[#123B66]"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery('')}
                className="absolute right-3 top-2.5 text-slate-400 hover:text-slate-600 cursor-pointer"
                aria-label="Effacer la recherche"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>
      )}

      {/* Selection List Sub-page Body */}
      <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-5">
        <div className="max-w-5xl mx-auto space-y-3">
          {allowEmpty && (
            <button
              type="button"
              onClick={() => {
                onSelect('', null);
                onClose();
              }}
              className={`w-full px-4 py-3.5 rounded-xl border text-left flex items-center justify-between transition-colors cursor-pointer ${
                !value
                  ? 'bg-[#123B66]/10 border-[#123B66] text-[#123B66]'
                  : 'bg-white border-slate-200 hover:border-[#123B66]/40 text-slate-700'
              }`}
            >
              <div>
                <p className="text-sm font-semibold">{emptyLabel}</p>
                <p className="text-xs text-slate-500 mt-0.5">Réinitialiser ou laisser cette sélection vide</p>
              </div>
              {!value && <Check className="w-4 h-4 text-[#123B66] shrink-0" />}
            </button>
          )}

          {filtered.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-xl p-10 text-center">
              <p className="text-sm font-semibold text-[#123B66]">Aucun élément trouvé</p>
              <p className="text-xs text-slate-500 mt-1">Essayez avec un autre terme de recherche.</p>
            </div>
          ) : (
            <div className={`grid gap-2.5 ${columns === 2 ? 'sm:grid-cols-2' : 'grid-cols-1'}`}>
              {filtered.map((opt) => {
                const isSelected = value === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    disabled={opt.disabled}
                    onClick={() => {
                      if (opt.disabled) return;
                      onSelect(opt.value, opt);
                      onClose();
                    }}
                    className={`w-full px-4 py-3.5 rounded-xl border text-left flex items-center justify-between gap-3 transition-all ${
                      opt.disabled
                        ? 'opacity-55 bg-slate-100 border-slate-200 cursor-not-allowed'
                        : isSelected
                          ? 'bg-white border-2 border-[#123B66] shadow-sm cursor-pointer'
                          : 'bg-white border-slate-200 hover:border-[#F28C28] hover:shadow-sm cursor-pointer'
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0 flex-1">
                      {opt.flag && (
                        <span className="text-2xl leading-none shrink-0" aria-hidden="true">
                          {opt.flag}
                        </span>
                      )}
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-slate-900 truncate">{opt.label}</p>
                        {opt.subtitle && <p className="text-xs text-slate-500 truncate mt-0.5">{opt.subtitle}</p>}
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      {opt.disabledNote && (
                        <span className="text-[11px] font-medium text-slate-500">{opt.disabledNote}</span>
                      )}
                      {opt.badge && (
                        <span className="text-xs font-mono text-slate-500 bg-slate-100 px-2 py-0.5 rounded">
                          {opt.badge}
                        </span>
                      )}
                      {opt.rightBadge && (
                        <span className="text-xs font-mono font-semibold text-[#123B66] bg-[#123B66]/10 px-2 py-0.5 rounded">
                          {opt.rightBadge}
                        </span>
                      )}
                      {isSelected && (
                        <span className="w-6 h-6 rounded-full bg-[#123B66] text-white flex items-center justify-center">
                          <Check className="w-3.5 h-3.5" />
                        </span>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
};

interface SubPageSelectProps {
  value: string;
  onChange: (value: string) => void;
  options: SelectionOption[];
  pageTitle: string;
  pageSubtitle?: string;
  placeholder?: string;
  allowEmpty?: boolean;
  emptyLabel?: string;
  searchPlaceholder?: string;
  searchable?: boolean;
  disabled?: boolean;
  required?: boolean;
  className?: string;
  compact?: boolean;
  columns?: 1 | 2;
}

export const SubPageSelect: React.FC<SubPageSelectProps> = ({
  value,
  onChange,
  options,
  pageTitle,
  pageSubtitle,
  placeholder = 'Sélectionner...',
  allowEmpty = false,
  emptyLabel = 'Aucun / Tout',
  searchPlaceholder = 'Rechercher...',
  searchable,
  disabled = false,
  required = false,
  className = '',
  compact = false,
  columns = 2,
}) => {
  const [open, setOpen] = useState(false);

  const selected = useMemo(() => options.find((o) => o.value === value) || null, [options, value]);
  const showSearch = searchable ?? options.length > 5;

  return (
    <div className={`relative ${className}`}>
      {required && (
        <input
          type="text"
          tabIndex={-1}
          aria-hidden="true"
          required
          value={value}
          onChange={() => {}}
          className="sr-only"
        />
      )}

      <button
        type="button"
        disabled={disabled}
        onClick={() => !disabled && setOpen(true)}
        className={`w-full border rounded-lg bg-white flex items-center justify-between gap-2 text-left transition-colors ${
          compact ? 'px-3 py-1.5 text-xs' : 'px-3 py-2 text-sm'
        } ${
          disabled
            ? 'bg-slate-100 border-slate-200 text-slate-500 cursor-not-allowed'
            : 'border-slate-300 hover:border-[#123B66] cursor-pointer'
        }`}
      >
        <div className="flex items-center gap-2 min-w-0 flex-1">
          {selected ? (
            <>
              {selected.flag && <span className="shrink-0">{selected.flag}</span>}
              <span className="font-medium text-slate-900 truncate">{selected.label}</span>
              {selected.badge && <span className="text-xs font-mono text-slate-500 shrink-0">{selected.badge}</span>}
            </>
          ) : allowEmpty && !value ? (
            <span className="text-slate-600 truncate">{emptyLabel}</span>
          ) : (
            <span className="text-slate-400 truncate">{placeholder}</span>
          )}
        </div>
        <ChevronDown className="w-4 h-4 text-slate-400 shrink-0" />
      </button>

      <SelectionSubPageModal
        open={open}
        onClose={() => setOpen(false)}
        title={pageTitle}
        subtitle={pageSubtitle}
        options={options}
        value={value}
        onSelect={(val) => onChange(val)}
        allowEmpty={allowEmpty}
        emptyLabel={emptyLabel}
        searchPlaceholder={searchPlaceholder}
        searchable={showSearch}
        columns={columns}
      />
    </div>
  );
};
