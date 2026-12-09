export type FindingSeverity = "info" | "low" | "medium" | "high" | "critical";
export type ParseFileStatus = "ok" | "partial" | "skipped";

export interface RepoMetricsSummary {
  readonly totalLoc: number;
  readonly totalSloc: number;
  readonly avgCc: number;
  readonly maxCc: number;
  readonly avgCognitive: number;
  readonly avgMi: number;
  readonly commentRatio: number;
  readonly duplicationRatio: number;
  readonly anyCount: number;
  readonly tsStrict: boolean;
  readonly filesOver300Loc: number;
  readonly cycleCount: number;
  readonly longestDependencyChain: number;
  readonly techDebtRatioEst: number;
  readonly techDebtRating: "A" | "B" | "C" | "D" | "E";
  readonly folderCohesionAvg: number | null;
  readonly findingsBySeverity: Readonly<Record<FindingSeverity, number>>;
}

export interface AnalysisSnapshotRecord {
  readonly id: string;
  readonly job_id: string;
  readonly repository_id: string;
  readonly user_id: string;
  readonly commit_sha: string;
  readonly branch: string;
  readonly commit_message_first_line: string | null;
  readonly is_private: boolean;
  readonly extractor_version: string;
  readonly config_hash: string;
  readonly file_count: number;
  readonly analyzed_file_count: number;
  readonly skipped_file_count: number;
  readonly parse_failure_count: number;
  readonly too_small: boolean;
  readonly repo_metrics: RepoMetricsSummary;
  readonly workspace_info: Readonly<Record<string, unknown>>;
  readonly completed_at: string;
}

export interface FileMetricRecord {
  readonly snapshot_id: string;
  readonly path: string;
  readonly folder: string;
  readonly ext: string;
  readonly workspace_package: string;
  readonly is_test: boolean;
  readonly is_config: boolean;
  readonly is_barrel: boolean;
  readonly is_entry_point: boolean;
  readonly directive: string;
  readonly role: string;
  readonly content_hash: string;
  readonly loc: number;
  readonly sloc: number;
  readonly comment_lines: number;
  readonly blank_lines: number;
  readonly function_count: number;
  readonly class_count: number;
  readonly component_count: number;
  readonly export_count: number;
  readonly import_count: number;
  readonly cc_avg: number;
  readonly cc_max: number;
  readonly cc_sum: number;
  readonly cognitive_avg: number;
  readonly cognitive_max: number;
  readonly max_nesting: number;
  readonly longest_function_loc: number;
  readonly max_params: number;
  readonly max_statements: number;
  readonly max_nested_callbacks: number;
  readonly halstead_volume: number;
  readonly halstead_difficulty: number;
  readonly halstead_effort: number;
  readonly maintainability_index: number;
  readonly comment_ratio: number;
  readonly duplication_ratio: number;
  readonly any_count: number;
  readonly ts_ignore_count: number;
  readonly ts_expect_error_count: number;
  readonly non_null_count: number;
  readonly hooks_used: readonly string[];
  readonly props_count_max: number;
  readonly fan_in: number;
  readonly fan_out: number;
  readonly instability: number;
  readonly cbo: number;
  readonly depth_from_entry: number | null;
  readonly lcom4_max: number | null;
  readonly wmc_max: number | null;
  readonly has_matching_test: boolean;
  readonly parse_status: ParseFileStatus;
}

export interface CodeSymbolRecord {
  readonly id?: string;
  readonly snapshot_id?: string;
  readonly path: string;
  readonly kind: string;
  readonly name: string;
  readonly start_line: number;
  readonly end_line: number;
  readonly start_col: number;
  readonly exported: boolean;
  readonly loc: number;
  readonly cc: number;
  readonly cognitive: number;
  readonly params: number;
  readonly statements: number;
  readonly max_nesting: number;
  readonly parent_symbol: string | null;
  readonly extends_name: string | null;
  readonly implements_names: readonly string[];
  readonly members: readonly Readonly<Record<string, unknown>>[];
}

export interface FindingRecord {
  readonly id?: string;
  readonly snapshot_id?: string;
  readonly source_module: 3 | 4;
  readonly rule_id: string;
  readonly category: string;
  readonly severity: FindingSeverity;
  readonly title: string;
  readonly message: string;
  readonly path: string | null;
  readonly line_start: number | null;
  readonly line_end: number | null;
  readonly evidence: Readonly<Record<string, unknown>>;
  readonly estimated: boolean;
}
