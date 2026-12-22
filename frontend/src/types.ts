export type DashboardPage = "overview" | "data";
export type DateRange = "all" | "last_7_days" | "last_30_days" | "last_90_days" | "last_6_months";
export type ChartType = "bar" | "line";

export interface ChartSpec {
  type: "bar" | "line" | "pie";
  title: string;
  x_axis: string;
  y_axis: string;
  data: Record<string, string | number>[];
}

export interface UIAction {
  type: string;
  payload: Record<string, string>;
  label: string;
}

export interface PendingConfirmation {
  confirmation_id: string;
  action_name: string;
  summary: string;
  arguments: Record<string, unknown>;
  affected_count: number;
}

export interface AssistantResponse {
  conversation_id: string;
  interaction_id?: string | null;
  response_type: "text" | "metric" | "chart" | "analysis" | "action";
  message: string;
  data?: Record<string, unknown> | null;
  chart?: ChartSpec | null;
  insights: string[];
  actions: UIAction[];
  pending_confirmation?: PendingConfirmation | null;
  sources: string[];
  data_as_of: string;
}

export interface OverviewSummary {
  total_files: number;
  resolved: number;
  in_progress: number;
  pending: number;
  sla_under_2h: number;
  sla_over_2h: number;
  sla_breached_count?: number;
  scrutiny_sla_pct?: number;
  scrutiny_avg_hours?: number;
  resolution_sla_pct?: number;
  overall_sla_pct?: number;
  resubmissions: number;
  daily_avg?: number;
  avg_resolution_minutes: number;
  sla_compliance_pct: number;
}

export interface OverviewData {
  spreadsheet_name: string;
  last_synced_at: string | null;
  summary: OverviewSummary;
  filter_options: {
    applications: string[];
    permit_types: string[];
    supported_by: string[];
    file_statuses: string[];
    support_reasons: string[];
  };
  issue_summary: {
    months: string[];
    rows: {
      issue_type: string;
      months: Record<string, number>;
      total: number;
    }[];
    monthly_chart: ChartSpec;
  };
  charts: {
    trend: ChartSpec;
    by_supported_by: ChartSpec;
    by_permit_type: ChartSpec;
  };
  investigation: {
    top_support_reasons: { reason: string; count: number }[];
    top_proposal_categories: { category: string; count: number }[];
    sla_breakdown: { sla_bucket: string; count: number }[];
  };
  team_comparison: {
    comparison: {
      supported_by: string;
      value: number;
      summary: OverviewSummary;
    }[];
  };
  records: Record<string, string | number>[];
  audit_logs: {
    id: number;
    action_name: string;
    tier: number;
    status: string;
    created_at: string;
  }[];
}

export interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  text: string;
  streaming?: boolean;
  chart?: ChartSpec | null;
  actions?: UIAction[];
  pendingConfirmation?: PendingConfirmation | null;
  confirmationResult?: string;
  dataAsOf?: string;
}
