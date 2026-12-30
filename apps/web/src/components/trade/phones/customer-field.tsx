'use client';

import { useId } from 'react';
import { CONTROL, FormField } from '@/components/form-field';

export interface PersonOption {
  id: string;
  name: string;
  phone: string;
}

/** Who it is for: someone known, or a new customer named on the spot. */
export function CustomerField({
  label,
  customers,
  value,
  onChange,
  optional = false,
  choose = 'Choisissez un client',
  another = 'Nouveau client…',
  errors = {},
}: {
  label: string;
  customers: PersonOption[];
  value: string;
  onChange: (value: string) => void;
  optional?: boolean;
  /** « Choisissez un parent », in a school. */
  choose?: string;
  another?: string;
  errors?: Record<string, string>;
}) {
  const id = useId();
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-col gap-1.5">
        <label htmlFor={id} className="font-semibold">
          {label}
        </label>
        <select
          id={id}
          name="customerId"
          value={value}
          onChange={(event) => onChange(event.currentTarget.value)}
          aria-invalid={errors.customerId ? true : undefined}
          className={CONTROL}
        >
          <option value="" disabled={!optional}>
            {optional ? 'Sans nom' : choose}
          </option>
          {customers.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
              {c.phone ? `, ${c.phone}` : ''}
            </option>
          ))}
          <option value="nouveau">{another}</option>
        </select>
        {errors.customerId && (
          <p className="font-medium text-danger-ink">{errors.customerId}</p>
        )}
      </div>
      {value === 'nouveau' && (
        <>
          <FormField
            id={`${id}-nom`}
            label="Son nom"
            name="newCustomerName"
            autoComplete="off"
            maxLength={120}
            error={errors.newCustomerName || undefined}
          />
          <FormField
            id={`${id}-telephone`}
            label="Son téléphone (facultatif)"
            name="newCustomerPhone"
            type="tel"
            inputMode="tel"
            autoComplete="off"
            error={errors.newCustomerPhone || undefined}
          />
        </>
      )}
    </div>
  );
}
