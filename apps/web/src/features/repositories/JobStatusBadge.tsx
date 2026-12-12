import type { AnalysisJobStatus } from "@gituni/contracts";
import { AlertCircle, CheckCircle2, Clock, Loader2 } from "lucide-react";
import { Badge } from "@/components/ui/Primitives";

export interface JobStatusBadgeProps {
  readonly status: AnalysisJobStatus;
  readonly stage?: string;
  readonly progress?: number;
}

export function JobStatusBadge({ status, stage, progress }: JobStatusBadgeProps) {
  if (status === "completed") {
    return (
      <Badge tone="success">
        <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
        Completed
      </Badge>
    );
  }
  if (status === "processing") {
    return (
      <Badge tone="secondary">
        <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
        <span className="capitalize">{stage ? stage : "Analyzing"}</span>
        {typeof progress === "number" ? ` · ${progress}%` : ""}
      </Badge>
    );
  }
  if (status === "failed") {
    return (
      <Badge tone="error">
        <AlertCircle className="w-3.5 h-3.5" aria-hidden="true" />
        Failed
      </Badge>
    );
  }
  return (
    <Badge tone="warning">
      <Clock className="w-3.5 h-3.5 animate-pulse" aria-hidden="true" />
      Queued · {typeof progress === "number" && progress > 0 ? `${progress}%` : "Starting"}
    </Badge>
  );
}
