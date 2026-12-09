import type { CodeSymbolRecord, FindingRecord, FindingSeverity } from "@gituni/contracts";
import type { ThresholdsConfig } from "./config.ts";
import { evalFileSmells, makeFinding, type FileMetricInput } from "./file-rules.ts";

export interface SmellEvalInput {
  readonly files: readonly FileMetricInput[];
  readonly symbolsByFile: ReadonlyMap<string, readonly CodeSymbolRecord[]>;
  readonly unusedImportsByFile: ReadonlyMap<string, ReadonlyArray<{ readonly name: string; readonly line: number }>>;
  readonly cycles: ReadonlyArray<readonly string[]>;
  readonly repoDuplicationRatio: number;
  readonly tsStrict: boolean;
  readonly config: ThresholdsConfig;
}

export interface SmellEvalOutput {
  readonly findings: readonly FindingRecord[];
  readonly techDebtRatioEst: number;
  readonly techDebtRating: "A" | "B" | "C" | "D" | "E";
}

function evalClassWmc(filePath: string, sym: CodeSymbolRecord, t: ThresholdsConfig["thresholds"], out: FindingRecord[]): void {
  if (sym.cc > t.wmc_per_class.medium) {
    out.push(makeFinding({ ruleId: "SM-WMC", category: "complexity", severity: "medium", title: `Excessive class WMC in ${sym.name}`, message: `WMC is ${sym.cc} (threshold > ${t.wmc_per_class.medium}).`, path: filePath, lineStart: sym.start_line, lineEnd: sym.end_line, metricName: "wmc", value: sym.cc, threshold: t.wmc_per_class.medium, source: "NASA SATC" }));
  } else if (sym.cc > t.wmc_per_class.info) {
    out.push(makeFinding({ ruleId: "SM-WMC", category: "complexity", severity: "info", title: `Moderate class WMC in ${sym.name}`, message: `WMC is ${sym.cc} (reference > ${t.wmc_per_class.info}).`, path: filePath, lineStart: sym.start_line, lineEnd: sym.end_line, metricName: "wmc", value: sym.cc, threshold: t.wmc_per_class.info, source: "NASA SATC" }));
  }
}

function evalSymbolComplexity(filePath: string, sym: CodeSymbolRecord, t: ThresholdsConfig["thresholds"], out: FindingRecord[]): void {
  if (sym.cc > t.cyclomatic_complexity.info) {
    const sev: FindingSeverity = sym.cc >= t.cyclomatic_complexity.high ? "high" : sym.cc >= t.cyclomatic_complexity.medium ? "medium" : sym.cc > t.cyclomatic_complexity.low ? "low" : "info";
    const thr = sev === "high" ? t.cyclomatic_complexity.high : sev === "medium" ? t.cyclomatic_complexity.medium : sev === "low" ? t.cyclomatic_complexity.low : t.cyclomatic_complexity.info;
    const src = sev === "high" ? "Microsoft CA1502" : sev === "medium" ? "ESLint complexity" : "NIST SP 500-235";
    out.push(makeFinding({ ruleId: "SM-CC", category: "complexity", severity: sev, title: `High cyclomatic complexity in ${sym.name}`, message: `${sym.name} has CC ${sym.cc} (threshold ${thr}).`, path: filePath, lineStart: sym.start_line, lineEnd: sym.end_line, metricName: "cyclomatic_complexity", value: sym.cc, threshold: thr, source: src }));
  }
  if (sym.cognitive > t.cognitive_complexity.medium) {
    const sev: FindingSeverity = sym.cognitive >= t.cognitive_complexity.high ? "high" : "medium";
    const thr = sev === "high" ? t.cognitive_complexity.high : t.cognitive_complexity.medium;
    out.push(makeFinding({ ruleId: "SM-COG", category: "complexity", severity: sev, title: `High cognitive complexity in ${sym.name}`, message: `${sym.name} has cognitive complexity ${sym.cognitive} (threshold ${thr}).`, path: filePath, lineStart: sym.start_line, lineEnd: sym.end_line, metricName: "cognitive_complexity", value: sym.cognitive, threshold: thr, source: "SonarSource S3776" }));
  }
  if (sym.cc - 1 > t.branch_points_per_unit.info) {
    out.push(makeFinding({ ruleId: "SM-BRANCH", category: "complexity", severity: "info", title: `Branch points exceed SIG target in ${sym.name}`, message: `${sym.name} has ${sym.cc - 1} branch points (SIG target ≤ ${t.branch_points_per_unit.info}).`, path: filePath, lineStart: sym.start_line, lineEnd: sym.end_line, metricName: "branch_points_per_unit", value: sym.cc - 1, threshold: t.branch_points_per_unit.info, source: "SIG Building Maintainable Software" }));
  }
}

function evalSymbolStructure(filePath: string, sym: CodeSymbolRecord, t: ThresholdsConfig["thresholds"], out: FindingRecord[]): void {
  if (sym.loc > t.function_loc.info) {
    const sev: FindingSeverity = sym.loc >= t.function_loc.high ? "high" : sym.loc > t.function_loc.medium ? "medium" : "info";
    const thr = sev === "high" ? t.function_loc.high : sev === "medium" ? t.function_loc.medium : t.function_loc.info;
    out.push(makeFinding({ ruleId: "SM-FN-LOC", category: "size", severity: sev, title: `Long function ${sym.name}`, message: `${sym.name} spans ${sym.loc} lines (threshold ${thr}).`, path: filePath, lineStart: sym.start_line, lineEnd: sym.end_line, metricName: "function_loc", value: sym.loc, threshold: thr, source: sev === "info" ? "SIG Building Maintainable Software" : "ESLint max-lines-per-function" }));
  }
  if (sym.max_nesting > t.nesting_depth.medium) {
    const sev: FindingSeverity = sym.max_nesting >= t.nesting_depth.high ? "high" : "medium";
    out.push(makeFinding({ ruleId: "SM-NEST", category: "complexity", severity: sev, title: `Deep nesting in ${sym.name}`, message: `Nesting depth reaches ${sym.max_nesting} (threshold ${t.nesting_depth.medium}).`, path: filePath, lineStart: sym.start_line, lineEnd: sym.end_line, metricName: "nesting_depth", value: sym.max_nesting, threshold: t.nesting_depth.medium, source: "ESLint max-depth" }));
  }
  if (sym.params > t.params_per_function.info) {
    const sev: FindingSeverity = sym.params >= t.params_per_function.medium ? "medium" : sym.params > t.params_per_function.low ? "low" : "info";
    out.push(makeFinding({ ruleId: "SM-PARAMS", category: "design", severity: sev, title: `Too many parameters in ${sym.name}`, message: `${sym.name} accepts ${sym.params} parameters.`, path: filePath, lineStart: sym.start_line, lineEnd: sym.end_line, metricName: "params_per_function", value: sym.params, threshold: t.params_per_function.low, source: "ESLint max-params / SIG" }));
  }
  if (sym.statements > t.statements_per_function.info) {
    out.push(makeFinding({ ruleId: "SM-STMT", category: "size", severity: sym.statements > t.statements_per_function.low ? "low" : "info", title: `Many statements in ${sym.name}`, message: `${sym.name} contains ${sym.statements} statements.`, path: filePath, lineStart: sym.start_line, lineEnd: sym.end_line, metricName: "statements_per_function", value: sym.statements, threshold: t.statements_per_function.info, source: "ESLint max-statements" }));
  }
}

function evalRepoLevelSmells(input: SmellEvalInput, out: FindingRecord[]): void {
  const t = input.config.thresholds;
  for (const cycle of input.cycles) {
    out.push(makeFinding({ ruleId: "SM-CYCLE", category: "coupling", severity: cycle.length >= t.cycle_size.high ? "high" : "medium", title: `Circular runtime dependency (${cycle.length} files)`, message: `Cycle: ${cycle.join(" -> ")} -> ${cycle[0]}.`, path: cycle[0] ?? null, lineStart: 1, lineEnd: 1, metricName: "cycle_size", value: cycle.length, threshold: 1, source: "Tarjan SCC / Robert C. Martin ADP", extra: { cycle } }));
  }
  const repoDupPct = Number((input.repoDuplicationRatio * 100).toFixed(2));
  if (repoDupPct > t.duplication_percent.repo_medium) {
    out.push(makeFinding({ ruleId: "SM-DUP-REPO", category: "duplication", severity: "medium", title: `Repository duplication ${repoDupPct}% exceeds Sonar gate`, message: `Cloned code covers ${repoDupPct}% (Sonar gate ≤ ${t.duplication_percent.repo_medium}%).`, path: null, lineStart: null, lineEnd: null, metricName: "repo_duplication_percent", value: repoDupPct, threshold: t.duplication_percent.repo_medium, source: "SonarQube Sonar way" }));
  }
  if (!input.tsStrict) {
    out.push(makeFinding({ ruleId: "SM-TS-STRICT", category: "type_safety", severity: "medium", title: "TypeScript strict mode disabled", message: "One or more tsconfig files do not enable compilerOptions.strict: true.", path: null, lineStart: null, lineEnd: null, metricName: "ts_strict", value: 0, threshold: 1, source: "TypeScript TSConfig strict" }));
  }
}

function computeTechDebt(prodFiles: readonly FileMetricInput[], findings: readonly FindingRecord[], t: ThresholdsConfig["thresholds"]["technical_debt_ratio_percent"]) {
  const weights: Record<FindingSeverity, number> = { info: 0, low: 5, medium: 20, high: 45, critical: 90 };
  const remMin = findings.reduce((sum, f) => sum + weights[f.severity], 0);
  const devCostMin = Math.max(1, prodFiles.reduce((sum, f) => sum + f.sloc, 0)) * 3;
  const ratio = Number(Math.min(100, (remMin / devCostMin) * 100).toFixed(2));
  const rating: "A" | "B" | "C" | "D" | "E" = ratio <= t.A_max ? "A" : ratio <= t.B_max ? "B" : ratio <= t.C_max ? "C" : ratio <= t.D_max ? "D" : "E";
  return { ratio, rating };
}

export function evaluateCodeSmells(input: SmellEvalInput): SmellEvalOutput {
  const t = input.config.thresholds;
  const findings: FindingRecord[] = [];
  const prodFiles = input.files.filter((f) => !f.is_test && !f.is_config);

  for (const file of prodFiles) {
    for (const sym of input.symbolsByFile.get(file.path) ?? []) {
      if (sym.kind === "class") evalClassWmc(file.path, sym, t, findings);
      else if (["function", "method", "component", "hook"].includes(sym.kind)) {
        evalSymbolComplexity(file.path, sym, t, findings);
        evalSymbolStructure(file.path, sym, t, findings);
      }
    }
    evalFileSmells(file, input.unusedImportsByFile.get(file.path) ?? [], t, findings);
  }
  evalRepoLevelSmells(input, findings);

  const debt = computeTechDebt(prodFiles, findings, t.technical_debt_ratio_percent);
  if (debt.ratio > t.technical_debt_ratio_percent.B_max) {
    findings.push(makeFinding({ ruleId: "SM-DEBT", category: "maintainability", severity: debt.rating === "E" ? "high" : "medium", title: `Estimated Technical Debt Rating ${debt.rating} (${debt.ratio}%)`, message: `Estimated SQALE ratio is ${debt.ratio}% (A ≤ 5%, B ≤ 10%).`, path: null, lineStart: null, lineEnd: null, metricName: "technical_debt_ratio_est", value: debt.ratio, threshold: t.technical_debt_ratio_percent.B_max, source: "SonarQube SQALE (estimated)", estimated: true }));
  }
  return { findings, techDebtRatioEst: debt.ratio, techDebtRating: debt.rating };
}
