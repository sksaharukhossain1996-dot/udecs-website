import React from 'react';

/*
 SKU field with two modes (Boss, 17 Dec): 1 Manual, 2 Automatic.
 - Manual: the user types the code, exactly as before.
 - Automatic: the system generates a code that is not already in the catalogue,
   and a Generate button makes a fresh one.
 Presentation and one small helper only; saving, validation and permissions are
 unchanged.
*/

export type SkuMode = 'manual' | 'automatic';

export function generateSku(category?: string, taken: string[] = []): string {
  const cat = (String(category || 'gen').replace(/[^a-z]/gi, '').slice(0, 3) || 'gen').toUpperCase();
  const used = new Set(taken.map((t) => String(t || '').trim().toUpperCase()).filter(Boolean));
  for (let i = 0; i < 60; i += 1) {
    const stamp = Date.now().toString(36).slice(-4).toUpperCase();
    const rand = Math.random().toString(36).slice(2, 4).toUpperCase();
    const sku = 'UD-' + cat + '-' + stamp + rand;
    if (!used.has(sku)) return sku;
  }
  return 'UD-' + cat + '-' + Date.now().toString(36).toUpperCase();
}

export function SkuField({
  value,
  mode,
  onMode,
  onChange,
  taken = [],
  category,
  disabled,
  inputClass = '',
  hint,
}: {
  value: string;
  mode: SkuMode;
  onMode: (mode: SkuMode) => void;
  onChange: (sku: string) => void;
  taken?: string[];
  category?: string;
  disabled?: boolean;
  inputClass?: string;
  hint?: string;
}) {
  const automatic = mode === 'automatic';
  const regen = () => onChange(generateSku(category, taken));
  return (
    <div className="space-y-2">
      <div className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)_auto]">
        <label className="block text-sm font-semibold text-[#0F1913]">
          SKU mode
          <select
            className={inputClass}
            value={mode}
            disabled={disabled}
            aria-label="SKU mode"
            onChange={(e) => {
              const next = e.target.value === 'automatic' ? 'automatic' : 'manual';
              onMode(next);
              if (next === 'automatic') onChange(generateSku(category, taken));
            }}
          >
            <option value="manual">1. Manual - I type the SKU</option>
            <option value="automatic">2. Automatic - system makes the SKU</option>
          </select>
        </label>
        <label className="block text-sm font-semibold text-[#0F1913]">
          SKU
          <input
            className={inputClass}
            value={value}
            readOnly={automatic}
            disabled={disabled}
            maxLength={64}
            required
            aria-label="SKU"
            placeholder={automatic ? 'Generated automatically' : 'Your product code'}
            onChange={(e) => onChange(e.target.value)}
          />
        </label>
        <div className="flex items-end">
          <button
            type="button"
            className="btn btn-secondary btn-block"
            disabled={disabled}
            onClick={regen}
            title="Make a new SKU that is not already in the catalogue"
          >
            {automatic ? 'Generate new' : 'Generate'}
          </button>
        </div>
      </div>
      <p className="text-xs text-[#565F52]">
        {hint ||
          (automatic
            ? 'The system makes a code that is not already in the catalogue. Press Generate new for another one.'
            : 'Type your own product code. Use Generate if you want one made for you.')}
      </p>
    </div>
  );
}
