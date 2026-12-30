'use client';

import type { InputHTMLAttributes, ReactNode } from 'react';

type FieldProps = {
  name: string;
  label: ReactNode;
  error?: string;
  hint?: ReactNode;
  className?: string;
  children: (a11y: { id: string; 'aria-invalid'?: true; 'aria-describedby'?: string }) => ReactNode;
};

/** Label, control, then either the error or the hint, wired for screen readers. */
export function Field({ name, label, error, hint, className = '', children }: FieldProps) {
  const id = `f-${name}`;
  const describedBy = error ? `${id}-err` : hint ? `${id}-hint` : undefined;
  return (
    <div className={`field ${className}`}>
      <label htmlFor={id}>{label}</label>
      {children({ id, ...(error ? { 'aria-invalid': true as const } : {}), ...(describedBy ? { 'aria-describedby': describedBy } : {}) })}
      {error ? (
        <span id={`${id}-err`} className="err">
          {error}
        </span>
      ) : (
        hint && (
          <span id={`${id}-hint`} className="hint">
            {hint}
          </span>
        )
      )}
    </div>
  );
}

type TextFieldProps = Omit<InputHTMLAttributes<HTMLInputElement>, 'onChange' | 'value' | 'name'> & {
  name: string;
  label: ReactNode;
  value: string;
  onChange: (value: string) => void;
  error?: string;
  hint?: ReactNode;
  wrapClassName?: string;
};

export function TextField({ name, label, value, onChange, error, hint, wrapClassName, ...rest }: TextFieldProps) {
  return (
    <Field name={name} label={label} error={error} hint={hint} className={wrapClassName}>
      {(a11y) => <input className="input" name={name} value={value} onChange={(e) => onChange(e.target.value)} {...a11y} {...rest} />}
    </Field>
  );
}
