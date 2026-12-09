import type { InputHTMLAttributes, ReactNode } from "react";

export interface FormFieldProps {
  readonly id: string;
  readonly label: string;
  readonly hint?: string;
  readonly error?: string;
  readonly required?: boolean;
  readonly children: ReactNode;
}

export function FormField({
  id,
  label,
  hint,
  error,
  required = false,
  children,
}: FormFieldProps) {
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="font-label text-label-lg text-on-surface">
        {label}
        {required ? <span className="text-error ml-0.5" aria-hidden="true">*</span> : null}
      </label>
      {children}
      {error ? (
        <p id={`${id}-error`} role="alert" className="font-body text-body-sm text-error">
          {error}
        </p>
      ) : hint ? (
        <p id={`${id}-hint`} className="font-body text-body-sm text-on-surface-variant">
          {hint}
        </p>
      ) : null}
    </div>
  );
}

export interface TextInputProps extends InputHTMLAttributes<HTMLInputElement> {
  readonly hasError?: boolean;
  readonly mono?: boolean;
}

export function TextInput({
  hasError = false,
  mono = false,
  className = "",
  ...rest
}: TextInputProps) {
  const borderClass = hasError ? "border-error focus:border-error focus:ring-error" : "border-outline-variant focus:border-secondary focus:ring-secondary";
  const fontClass = mono ? "font-mono text-mono-md" : "font-body text-body-md";
  return (
    <input
      aria-invalid={hasError || undefined}
      className={`w-full h-10 px-3 rounded bg-surface border text-on-surface placeholder:text-on-surface-variant focus:ring-1 focus:outline-none disabled:opacity-60 disabled:cursor-not-allowed ${borderClass} ${fontClass} ${className}`}
      {...rest}
    />
  );
}
