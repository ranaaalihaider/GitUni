export type QualityGrade = "good" | "average" | "bad";
export type QualityParameterStatus = "optimal" | "acceptable" | "critical";

export type QualityParameterCategory =
  | "Architecture"
  | "Coupling"
  | "Complexity"
  | "Maintainability"
  | "Modularity"
  | "Duplication"
  | "Type Safety";

export interface QualityParameterRow {
  readonly key: string;
  readonly name: string;
  readonly category: QualityParameterCategory;
  readonly source: string;
  readonly normalRange: string;
  readonly poorThreshold: string;
  readonly measuredDisplay: string;
  readonly rawValue: number;
  readonly subScore: number;
  readonly baseWeightPercent: number;
  readonly weightPercent: number;
  readonly weightedPoints: number;
  readonly status: QualityParameterStatus;
  readonly exempt?: boolean;
}

export interface QualityScorecard {
  readonly overallScore: number;
  readonly grade: QualityGrade;
  readonly gradeLabel: "Good" | "Average" | "Bad";
  readonly tooSmall: boolean;
  readonly evaluatorVersion: string;
  readonly parameters: readonly QualityParameterRow[];
}

export interface QualityBadgeSummary {
  readonly snapshotId: string;
  readonly overallScore: number;
  readonly grade: QualityGrade;
  readonly gradeLabel: "Good" | "Average" | "Bad";
}

export interface SnapshotQualityScoreRecord {
  readonly snapshot_id: string;
  readonly overall_score: number;
  readonly grade: QualityGrade;
  readonly evaluator_version: string;
  readonly scorecard: QualityScorecard;
  readonly ai_summary: string | null;
  readonly ai_model: string | null;
  readonly summary_generated_at: string | null;
  readonly created_at: string;
}
