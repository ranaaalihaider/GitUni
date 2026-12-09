import type { FileMetricRecord, FindingRecord, FindingSeverity } from "@gituni/contracts";
import type { ThresholdsConfig } from "./config.ts";

export interface MetricFindingSpec {
  readonly ruleId: string;
  readonly category: string;
  readonly severity: FindingSeverity;
  readonly title: string;
  readonly message: string;
  readonly path: string | null;
  readonly lineStart: number | null;
  readonly lineEnd: number | null;
  readonly metricName: string;
  readonly value: number;
  readonly threshold: number;
  readonly source: string;
  readonly estimated?: boolean;
  readonly extra?: Readonly<Record<string, unknown>>;
}

export function makeFinding(spec: MetricFindingSpec): FindingRecord {
  return {
    source_module: 3,
    rule_id: spec.ruleId,
    category: spec.category,
    severity: spec.severity,
    title: spec.title,
    message: spec.message,
    path: spec.path,
    line_start: spec.lineStart,
    line_end: spec.lineEnd,
    estimated: spec.estimated ?? false,
    evidence: {
      metric: { name: spec.metricName, value: spec.value, threshold: spec.threshold, source: spec.source },
      ...(spec.extra ?? {}),
    },
  };
}

export type FileMetricInput = Omit<FileMetricRecord, "snapshot_id">;

function evalFileSizeAndMaintainability(file: FileMetricInput, t: ThresholdsConfig["thresholds"], out: FindingRecord[]): void {
  if (file.loc > t.file_loc.medium) {
    const sev: FindingSeverity = file.loc >= t.file_loc.high ? "high" : "medium";
    const thr = sev === "high" ? t.file_loc.high : t.file_loc.medium;
    out.push(makeFinding({ ruleId: "SM-FILE-LOC", category: "size", severity: sev, title: `Large file (${file.loc} LOC)`, message: `${file.path} has ${file.loc} lines (threshold ${thr}).`, path: file.path, lineStart: 1, lineEnd: file.loc, metricName: "file_loc", value: file.loc, threshold: thr, source: "ESLint max-lines" }));
  }
  if (file.max_nested_callbacks > t.nested_callbacks.medium) {
    out.push(makeFinding({ ruleId: "SM-CB-NEST", category: "complexity", severity: "medium", title: "Deeply nested callbacks", message: `${file.path} nests callbacks ${file.max_nested_callbacks} levels deep.`, path: file.path, lineStart: 1, lineEnd: file.loc, metricName: "nested_callbacks", value: file.max_nested_callbacks, threshold: t.nested_callbacks.medium, source: "ESLint max-nested-callbacks" }));
  }
  if (file.maintainability_index < t.maintainability_index.green_min) {
    const sev: FindingSeverity = file.maintainability_index < t.maintainability_index.yellow_min ? "high" : "medium";
    out.push(makeFinding({ ruleId: "SM-MI", category: "maintainability", severity: sev, title: `Low Maintainability Index (${file.maintainability_index})`, message: `Normalized MI is ${file.maintainability_index}/100 (green ≥ ${t.maintainability_index.green_min}).`, path: file.path, lineStart: 1, lineEnd: file.loc, metricName: "maintainability_index", value: file.maintainability_index, threshold: t.maintainability_index.green_min, source: "Microsoft Visual Studio MI" }));
  }
}

function evalFileTsHygiene(file: FileMetricInput, t: ThresholdsConfig["thresholds"], out: FindingRecord[]): void {
  if (file.any_count >= t.ts_explicit_any.low) {
    const sev: FindingSeverity = file.any_count >= t.ts_explicit_any.medium ? "medium" : "low";
    out.push(makeFinding({ ruleId: "SM-TS-ANY", category: "type_safety", severity: sev, title: `Explicit 'any' usage (${file.any_count})`, message: `${file.path} contains ${file.any_count} explicit 'any' annotation(s).`, path: file.path, lineStart: 1, lineEnd: file.loc, metricName: "ts_explicit_any", value: file.any_count, threshold: 0, source: "typescript-eslint no-explicit-any" }));
  }
  if (file.ts_ignore_count > 0) {
    out.push(makeFinding({ ruleId: "SM-TS-IGNORE", category: "type_safety", severity: "low", title: `@ts-ignore directive used (${file.ts_ignore_count})`, message: `Prefer @ts-expect-error with justification over @ts-ignore.`, path: file.path, lineStart: 1, lineEnd: file.loc, metricName: "ts_ignore_count", value: file.ts_ignore_count, threshold: 0, source: "typescript-eslint ban-ts-comment" }));
  }
  if (file.non_null_count >= t.ts_non_null.info) {
    const sev: FindingSeverity = file.non_null_count >= t.ts_non_null.low ? "low" : "info";
    out.push(makeFinding({ ruleId: "SM-TS-NONNULL", category: "type_safety", severity: sev, title: `Non-null assertions (${file.non_null_count})`, message: `${file.path} uses ${file.non_null_count} non-null '!' assertion(s).`, path: file.path, lineStart: 1, lineEnd: file.loc, metricName: "ts_non_null", value: file.non_null_count, threshold: 0, source: "typescript-eslint no-non-null-assertion" }));
  }
}

export function evalFileSmells(
  file: FileMetricInput,
  unused: ReadonlyArray<{ readonly name: string; readonly line: number }>,
  t: ThresholdsConfig["thresholds"],
  out: FindingRecord[]
): void {
  evalFileSizeAndMaintainability(file, t, out);
  evalFileTsHygiene(file, t, out);
  const dupPct = Number((file.duplication_ratio * 100).toFixed(2));
  if (dupPct >= t.duplication_percent.file_low) {
    const sev: FindingSeverity = dupPct >= t.duplication_percent.file_medium ? "medium" : "low";
    out.push(makeFinding({ ruleId: "SM-DUP-FILE", category: "duplication", severity: sev, title: `Duplicated code in file (${dupPct}%)`, message: `${dupPct}% of lines match cloned 10-line blocks.`, path: file.path, lineStart: 1, lineEnd: file.loc, metricName: "file_duplication_percent", value: dupPct, threshold: t.duplication_percent.file_low, source: "SonarQube Sonar way" }));
  }
  if (file.fan_out >= t.fan_out.low) {
    const sev: FindingSeverity = file.fan_out >= t.fan_out.medium ? "medium" : "low";
    out.push(makeFinding({ ruleId: "SM-FANOUT", category: "coupling", severity: sev, title: `High outbound dependencies (fan-out ${file.fan_out})`, message: `${file.path} imports ${file.fan_out} internal files.`, path: file.path, lineStart: 1, lineEnd: Math.min(30, file.loc), metricName: "fan_out", value: file.fan_out, threshold: t.fan_out.low, source: "Robert C. Martin / CBO" }));
  }
  for (const item of unused.slice(0, 5)) {
    out.push(makeFinding({ ruleId: "SM-UNUSED-IMPORT", category: "hygiene", severity: "low", title: `Unused import '${item.name}'`, message: `Imported binding '${item.name}' is never referenced.`, path: file.path, lineStart: item.line, lineEnd: item.line, metricName: "unused_imports", value: 1, threshold: 0, source: "ESLint no-unused-vars" }));
  }
  if (!file.is_test && !file.is_config && !file.has_matching_test && file.sloc >= 40) {
    out.push(makeFinding({ ruleId: "SM-NO-TEST", category: "testability", severity: "info", title: "No matching unit test file detected", message: `${file.path} (${file.sloc} SLOC) has no matching *.test.* sibling.`, path: file.path, lineStart: 1, lineEnd: 1, metricName: "has_matching_test", value: 0, threshold: 1, source: "SonarQube testability heuristic" }));
  }
}
