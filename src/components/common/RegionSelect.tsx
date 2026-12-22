import React from 'react';
import {
  ALL_COUNTRIES,
  DISPLAY_MACRO_REGIONS,
  getCountriesByMacroRegion,
} from '../../data/regions';

interface RegionSelectProps {
  value: string;
  onChange: (value: string) => void;
  includeGlobal?: boolean;
  includeAfrica?: boolean;
  globalLabel?: string;
  className?: string;
  id?: string;
  required?: boolean;
}

export const RegionSelect: React.FC<RegionSelectProps> = ({
  value,
  onChange,
  includeGlobal = true,
  includeAfrica = true,
  globalLabel = 'Worldwide (Global)',
  className = '',
  id,
  required = false,
}) => {
  const isCustomValue =
    Boolean(value) &&
    value !== 'Global' &&
    value !== 'Africa' &&
    value !== 'All Regions' &&
    !DISPLAY_MACRO_REGIONS.includes(value as (typeof DISPLAY_MACRO_REGIONS)[number]) &&
    !ALL_COUNTRIES.some((r) => r.name.toLowerCase() === value.toLowerCase());

  return (
    <select
      id={id}
      value={value}
      required={required}
      onChange={(e) => onChange(e.target.value)}
      className={
        className ||
        'w-full min-h-[48px] px-3.5 py-2.5 bg-[var(--lv-surface)] border border-[var(--lv-border-strong)] rounded-2xl text-sm text-[var(--lv-text)] focus:outline-none focus:ring-2 focus:ring-[#C6FF3D] transition cursor-pointer'
      }
    >
      {includeGlobal && <option value="Global">{globalLabel}</option>}
      {includeAfrica && <option value="Africa">Africa (All Countries)</option>}
      {isCustomValue && <option value={value}>{value}</option>}
      {DISPLAY_MACRO_REGIONS.map((regionGroup) => {
        const countries = getCountriesByMacroRegion(regionGroup);
        if (countries.length === 0) return null;
        return (
          <optgroup key={regionGroup} label={regionGroup}>
            {countries.map((region) => (
              <option key={`${regionGroup}-${region.code}`} value={region.name}>
                {region.name}
              </option>
            ))}
          </optgroup>
        );
      })}
    </select>
  );
};
