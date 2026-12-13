import React, { useMemo, useState } from 'react';
import { ChevronDown } from 'lucide-react';
import type { Country, WorldCountry } from '../shared/types.ts';
import { WORLD_COUNTRIES, findWorldCountryByCode } from '../shared/worldCountries.ts';
import { SelectionSubPageModal, type SelectionOption } from './SelectionSubPage.tsx';

export interface CountryOptionItem {
  value: string;
  code: string;
  iso3?: string;
  name: string;
  official_name: string;
  flag_emoji: string;
  dial_code: string;
  disabled?: boolean;
  disabledNote?: string;
}

interface Props {
  mode: 'world' | 'representations';
  value: string;
  onChange: (value: string, item: CountryOptionItem | null) => void;
  representations?: Array<
    Pick<Country, 'id' | 'name' | 'code' | 'flag_emoji'> & Partial<Pick<Country, 'official_name' | 'dial_code'>>
  >;
  worldCountries?: WorldCountry[];
  excludeCodes?: string[];
  markExcludedNote?: string;
  allowEmpty?: boolean;
  emptyLabel?: string;
  placeholder?: string;
  disabled?: boolean;
  required?: boolean;
  className?: string;
}

export const CountrySelector: React.FC<Props> = ({
  mode,
  value,
  onChange,
  representations = [],
  worldCountries = WORLD_COUNTRIES,
  excludeCodes = [],
  markExcludedNote = 'Déjà créée',
  allowEmpty = false,
  emptyLabel = 'Aucun / Tous les pays',
  placeholder = 'Sélectionner un pays...',
  disabled = false,
  required = false,
  className = '',
}) => {
  const [open, setOpen] = useState(false);

  const excludedSet = useMemo(
    () => new Set(excludeCodes.map((c) => c.trim().toUpperCase()).filter(Boolean)),
    [excludeCodes]
  );

  const items = useMemo<CountryOptionItem[]>(() => {
    if (mode === 'representations') {
      return representations.map((c) => {
        const ref = findWorldCountryByCode(c.code);
        return {
          value: String(c.id),
          code: c.code.toUpperCase(),
          iso3: ref?.iso3,
          name: c.name,
          official_name: c.official_name || ref?.official_name || c.name,
          flag_emoji: c.flag_emoji || ref?.flag_emoji || '🌍',
          dial_code: c.dial_code || ref?.dial_code || '',
        };
      });
    }

    return worldCountries.map((wc) => {
      const upper = wc.code.toUpperCase();
      const isExcluded = excludedSet.has(upper);
      return {
        value: upper,
        code: upper,
        iso3: wc.iso3,
        name: wc.name,
        official_name: wc.official_name,
        flag_emoji: wc.flag_emoji,
        dial_code: wc.dial_code,
        disabled: isExcluded,
        disabledNote: isExcluded ? markExcludedNote : undefined,
      };
    });
  }, [mode, representations, worldCountries, excludedSet, markExcludedNote]);

  const normalizedValue = mode === 'world' ? value.trim().toUpperCase() : value;

  const selectedItem = useMemo(() => {
    if (!normalizedValue) return null;
    return items.find((item) => item.value === normalizedValue) || null;
  }, [items, normalizedValue]);

  const subPageOptions = useMemo<SelectionOption[]>(() => {
    return items.map((item) => ({
      value: item.value,
      label: item.name,
      subtitle: item.official_name !== item.name ? item.official_name : undefined,
      flag: item.flag_emoji,
      badge: item.code,
      rightBadge: item.dial_code || undefined,
      searchKeywords: `${item.name} ${item.official_name} ${item.code} ${item.iso3 || ''} ${item.dial_code}`,
      disabled: item.disabled,
      disabledNote: item.disabledNote,
    }));
  }, [items]);

  const handleSelect = (selectedVal: string) => {
    if (!selectedVal) {
      onChange('', null);
      return;
    }
    const found = items.find((i) => i.value === selectedVal) || null;
    onChange(selectedVal, found);
  };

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
        className={`w-full px-3 py-2 text-sm border rounded-lg bg-white flex items-center justify-between gap-2 text-left transition-colors ${
          disabled
            ? 'bg-slate-100 border-slate-200 text-slate-500 cursor-not-allowed'
            : 'border-slate-300 hover:border-[#123B66] cursor-pointer'
        }`}
      >
        <div className="flex items-center gap-2 min-w-0 flex-1">
          {selectedItem ? (
            <>
              <span className="text-base leading-none shrink-0" aria-hidden="true">
                {selectedItem.flag_emoji}
              </span>
              <span className="font-medium text-slate-900 truncate">{selectedItem.name}</span>
              <span className="text-xs font-mono text-slate-500 shrink-0">{selectedItem.code}</span>
              {selectedItem.dial_code && (
                <span className="text-xs font-mono text-[#123B66] shrink-0">{selectedItem.dial_code}</span>
              )}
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
        title={mode === 'representations' ? 'Sélectionner une représentation iDEVENIR' : 'Sélectionner un pays'}
        subtitle={
          mode === 'representations'
            ? 'Pays disposant d’une représentation nationale activée par la DRH'
            : 'Catalogue mondial complet (nom officiel, code ISO et indicatif téléphonique)'
        }
        options={subPageOptions}
        value={normalizedValue}
        onSelect={handleSelect}
        allowEmpty={allowEmpty}
        emptyLabel={emptyLabel}
        searchPlaceholder="Rechercher par nom, nom officiel, code ISO ou indicatif (+225)..."
        searchable
        columns={2}
      />
    </div>
  );
};
