"use client";

import type { ProfileCategory } from "@gituni/contracts";

export interface CategoryOption {
  readonly value: ProfileCategory;
  readonly label: string;
  readonly description: string;
}

export const CATEGORY_OPTIONS: readonly CategoryOption[] = [
  {
    value: "student",
    label: "Student",
    description: "Full analysis access, self-declared university affiliation, and Student Leaderboard eligibility.",
  },
  {
    value: "developer",
    label: "Developer",
    description: "Full repository analysis, architecture diagrams, and Developer Leaderboard eligibility.",
  },
  {
    value: "recruiter",
    label: "Recruiter",
    description: "Full repository analysis and discovery access. Excluded from leaderboard rankings.",
  },
];

export interface CategorySelectorProps {
  readonly value: ProfileCategory | "";
  readonly onChange: (category: ProfileCategory) => void;
  readonly error?: string;
  readonly name?: string;
}

export function CategorySelector({
  value,
  onChange,
  error,
  name = "category",
}: CategorySelectorProps) {
  return (
    <fieldset className="space-y-2">
      <legend className="font-label text-label-lg text-on-surface">
        Profile category <span className="text-error" aria-hidden="true">*</span>
      </legend>
      <div className="grid grid-cols-1 gap-2">
        {CATEGORY_OPTIONS.map((opt) => {
          const selected = value === opt.value;
          return (
            <label
              key={opt.value}
              className={`flex items-start gap-3 p-3 rounded border cursor-pointer transition-colors duration-state-change ${
                selected
                  ? "border-secondary bg-secondary-container/40"
                  : "border-outline-variant bg-surface hover:bg-surface-container"
              }`}
            >
              <input
                type="radio"
                name={name}
                value={opt.value}
                checked={selected}
                onChange={() => onChange(opt.value)}
                className="mt-1 accent-secondary"
              />
              <div className="flex flex-col">
                <span className="font-title text-title-md text-on-surface">{opt.label}</span>
                <span className="font-body text-body-sm text-on-surface-variant">{opt.description}</span>
              </div>
            </label>
          );
        })}
      </div>
      {error ? (
        <p role="alert" className="font-body text-body-sm text-error">
          {error}
        </p>
      ) : null}
    </fieldset>
  );
}
