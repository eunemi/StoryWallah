export const avatars = [
  "initials",
  "garud",
  "tigress",
  "orbit",
  "frost",
] as const;
export type Profile = {
  photo?: string;
  display_name: string;
  avatar: (typeof avatars)[number];
  language: "English" | "Hindi";
  story_updates: boolean;
  access_reminders: boolean;
};
export type Access = {
  membership?: string;
  revoke?: string | null;
  renewed?: boolean;
  modern?: boolean;
  id: string;
  story_id: string;
  story_title: string;
  plan_name: string;
  first_episode: number;
  last_episode: number;
  purchased_at: string;
  expires_at: string | null;
  starts_at: string | null;
  lifetime: boolean;
  status:
    | "active"
    | "awaiting_activation"
    | "expired"
    | "revoked"
    | "suspended"
    | "scheduled"
    | "pending_fulfillment";
};
export type Order = {
  modern?: boolean;
  id: string;
  story_title: string;
  plan_name: string;
  paid_minor: number;
  currency: string;
  created_at: string;
  payment_status:
    | "pending"
    | "successful"
    | "free"
    | "paid"
    | "payment_processing"
    | "partially_refunded"
    | "cancelled"
    | "failed"
    | "refunded";
  fulfillment_status:
    "pending" | "processing" | "fulfilled" | "failed" | "cancelled";
};
export type Connection = { display_name: string | null; verified_at: string };
export function status(row: Access, now: number): Access["status"] {
  if (row.status !== "active") return row.status;
  if (row.lifetime && !row.expires_at) return "active";
  if (!row.expires_at || !Number.isFinite(Date.parse(row.expires_at)))
    return "pending_fulfillment";
  return Date.parse(row.expires_at) <= now ? "expired" : "active";
}
