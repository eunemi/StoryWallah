export const avatars = [
  "initials",
  "garud",
  "tigress",
  "orbit",
  "frost",
] as const;
export type Profile = {
  display_name: string;
  avatar: (typeof avatars)[number];
  language: "English" | "Hindi";
  story_updates: boolean;
  access_reminders: boolean;
};
export type Access = {
  id: string;
  story_id: string;
  story_title: string;
  plan_name: string;
  first_episode: number;
  last_episode: number;
  purchased_at: string;
  expires_at: string | null;
  status:
    | "active"
    | "awaiting_activation"
    | "expired"
    | "revoked"
    | "pending_fulfillment";
};
export type Order = {
  id: string;
  story_title: string;
  plan_name: string;
  paid_paise: number;
  created_at: string;
  payment_status: "pending" | "successful" | "failed" | "refunded";
  fulfillment_status: "pending" | "fulfilled" | "failed" | "cancelled";
};
export type Connection = { display_name: string | null; verified_at: string };
export function status(row: Access, now: number): Access["status"] {
  if (row.status !== "active") return row.status;
  if (!row.expires_at || !Number.isFinite(Date.parse(row.expires_at)))
    return "pending_fulfillment";
  return Date.parse(row.expires_at) <= now ? "expired" : "active";
}
