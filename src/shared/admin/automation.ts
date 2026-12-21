type Template = {
  kind: string;
  channels: string[];
  enabled: boolean;
  body: string;
};
export type Job = {
  id: string;
  kind: string;
  attempts: number;
  run_at: string;
  last_error: string | null;
  entitlement_id?: string;
  user_id?: string;
  medium?: string;
  sent_at?: string;
  created_at?: string;
  state?: string;
  cancelled?: boolean;
};
export type Snapshot = {
  templates: Template[];
  reminders: number[];
  counts: Record<string, number>;
  healthy: boolean;
  started: string | null;
  completed: string | null;
  next_run: string | null;
  telegram_resume: string | null;
  jobs: Job[];
  failed: Job[];
  expiring: { id: string; story_title: string; expires_at: string }[];
  discrepancies: string[];
  checks: string[];
};
