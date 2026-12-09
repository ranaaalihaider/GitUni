import type { ReactNode } from "react";

export type BadgeTone = "neutral" | "success" | "secondary" | "warning" | "error";

export interface BadgeProps {
  readonly tone?: BadgeTone;
  readonly mono?: boolean;
  readonly children: ReactNode;
  readonly className?: string;
}

const TONE_CLASSES: Record<BadgeTone, string> = {
  neutral: "bg-surface-container/90 text-on-surface-variant border border-outline-variant/80",
  success: "bg-success-container/90 text-on-success-container border border-success/20",
  secondary: "bg-secondary-container/90 text-on-secondary-container border border-secondary/20",
  warning: "bg-warning-container/90 text-on-warning-container border border-warning/25",
  error: "bg-error-container/90 text-on-error-container border border-error/25",
};

export function Badge({
  tone = "neutral",
  mono = false,
  children,
  className = "",
}: BadgeProps) {
  const font = mono ? "font-mono text-mono-sm" : "font-label text-label-md";
  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full shadow-[inset_0_1px_0_rgba(255,255,255,0.5)] ${font} ${TONE_CLASSES[tone]} ${className}`}
    >
      {children}
    </span>
  );
}

export interface CardProps {
  readonly children: ReactNode;
  readonly className?: string;
  readonly interactive?: boolean;
  readonly elevated?: boolean;
}

export function Card({
  children,
  className = "",
  interactive = false,
  elevated = false,
}: CardProps) {
  const depth = elevated ? "shadow-elevated" : "shadow-card";
  const motion = interactive
    ? "transition-all duration-state-change ease-state-change hover:-translate-y-0.5 hover:shadow-card-hover"
    : "transition-shadow duration-state-change ease-state-change";
  return (
    <div
      className={`rounded-lg bg-surface-container-lowest border border-outline-variant/45 ${depth} ${motion} ${className}`}
    >
      {children}
    </div>
  );
}

export interface AlertProps {
  readonly tone: "info" | "success" | "warning" | "error";
  readonly title?: string;
  readonly children: ReactNode;
}

const ALERT_STYLES: Record<AlertProps["tone"], string> = {
  info: "bg-secondary-container/75 text-on-secondary-container border-secondary/30 shadow-card",
  success: "bg-success-container/75 text-on-success-container border-success/30 shadow-card",
  warning: "bg-warning-container/75 text-on-warning-container border-warning/35 shadow-card",
  error: "bg-error-container/75 text-on-error-container border-error/35 shadow-card",
};

export function Alert({ tone, title, children }: AlertProps) {
  return (
    <div
      role={tone === "error" ? "alert" : "status"}
      className={`rounded-xl border px-4 py-3 text-body-md ${ALERT_STYLES[tone]}`}
    >
      {title ? <p className="font-title text-title-md mb-0.5">{title}</p> : null}
      <div>{children}</div>
    </div>
  );
}
