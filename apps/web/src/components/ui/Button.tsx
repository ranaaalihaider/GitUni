import type { ButtonHTMLAttributes, ReactNode } from "react";

export type ButtonVariant = "primary" | "secondary" | "inverse" | "outline" | "danger" | "ghost";
export type ButtonSize = "sm" | "md" | "lg";

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  readonly variant?: ButtonVariant;
  readonly size?: ButtonSize;
  readonly loading?: boolean;
  readonly children: ReactNode;
}

const VARIANT_CLASSES: Record<ButtonVariant, string> = {
  primary: "bg-primary text-on-primary shadow-btn-primary hover:bg-primary-container active:translate-y-0 border border-transparent",
  secondary: "bg-secondary text-on-secondary shadow-sm hover:opacity-90 active:translate-y-0 border border-transparent",
  inverse: "bg-inverse-surface text-inverse-on-surface shadow-sm hover:opacity-90 active:translate-y-0 border border-transparent",
  outline: "bg-surface-container-lowest text-on-surface border border-outline-variant shadow-sm hover:bg-surface-container-low",
  danger: "bg-error text-on-error shadow-sm hover:opacity-90 border border-transparent",
  ghost: "bg-transparent text-on-surface-variant hover:bg-surface-container-low hover:text-on-surface border border-transparent",
};

const SIZE_CLASSES: Record<ButtonSize, string> = {
  sm: "h-8 px-3 text-label-md rounded-lg",
  md: "h-10 px-4 text-label-lg rounded-lg",
  lg: "h-11 px-5 text-label-lg rounded-xl",
};

export function Button({
  variant = "primary",
  size = "md",
  loading = false,
  disabled,
  className = "",
  children,
  type = "button",
  ...rest
}: ButtonProps) {
  return (
    <button
      type={type}
      disabled={disabled || loading}
      className={`inline-flex items-center justify-center gap-2 font-label transition-all duration-state-change ease-state-change active:scale-[0.98] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-secondary disabled:opacity-50 disabled:cursor-not-allowed ${VARIANT_CLASSES[variant]} ${SIZE_CLASSES[size]} ${className}`}
      {...rest}
    >
      {loading ? (
        <span
          aria-hidden="true"
          className="w-4 h-4 rounded-full border-2 border-current border-t-transparent animate-spin"
        />
      ) : null}
      {children}
    </button>
  );
}
