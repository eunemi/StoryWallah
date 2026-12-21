export type Row = Record<string, string | number | boolean | null>;
export const groups: Record<string, string[]> = {
  Workspace: ["overview", "analytics", "activity"],
  Catalog: ["stories", "plans", "categories", "media"],
  Commerce: ["customers", "access", "orders", "payments", "offers", "bundles"],
  Operations: ["telegram", "members", "jobs", "tickets"],
  Website: ["appearance", "sections", "staff", "settings"],
  Automation: ["notifications", "automation"],
};
export const pages = Object.values(groups).flat();
export const permissions: Record<string, string[]> = {
  owner: pages,
  administrator: pages.filter((x) => x !== "staff"),
  content: ["stories", "categories", "media", "sections"],
  finance: ["plans", "orders", "payments", "offers", "bundles", "analytics"],
  support: ["customers", "access", "orders", "tickets"],
  customer: [],
};
export const labels: Record<string, string> = {
  overview: "Overview",
  effective_at: "Effective date and time (UTC)",
  members: "Memberships",
  access: "Customer access",
  jobs: "Fulfillment jobs",
  sections: "Homepage sections",
  activity: "Activity log",
  tickets: "Support tickets",
  offers: "Coupons",
  telegram: "Telegram channels",
  analytics: "Analytics",
  staff: "Staff roles",
};
export const title = (s: string) =>
  labels[s] ?? s[0].toUpperCase() + s.slice(1).replaceAll("_", " ");
export const route = (s: string) =>
  s === "overview" ? "/admin" : "/admin/" + s;
export const filters: Record<string, string[]> = {
  stories: ["draft", "published", "archived"],
  media: [
    "poster",
    "banner",
    "audio",
    "trailer",
    "promotion",
    "logo",
    "category",
    "thumbnail",
    "favicon",
  ],
  plans: ["true", "false"],
  orders: [
    "pending",
    "payment_processing",
    "free",
    "paid",
    "failed",
    "cancelled",
    "refunded",
    "partially_refunded",
  ],
  payments: [
    "creating",
    "created",
    "authorized",
    "captured",
    "failed",
    "refunded",
    "partially_refunded",
  ],
  access: [
    "active",
    "expired",
    "scheduled",
    "suspended",
    "revoked",
    "awaiting_activation",
  ],
  jobs: ["failed", "queued", "running", "done"],
  members: ["joined", "left", "removed", "pending"],
  tickets: ["open", "in_progress", "closed"],
  customers: ["Enabled", "Suspended"],
};
export const columns: Record<string, string> = {
  stories: "title visibility language episodes updated_at",
  categories: "name slug position stories active",
  media: "name kind bytes created_at uses",
  plans: "name story_id selling_minor currency active",
  orders:
    "story_title email paid_minor currency payment_status fulfillment_status",
  payments: "transaction_id email amount_minor currency state",
  customers: "email display_name purchases active status",
  access: "email story_title plan_name expires_at status",
  staff: "email role",
  activity: "created_at action resource actor_id",
  offers: "code campaign fixed_minor percent_bps uses active",
  bundles: "title selling_minor currency active",
  sections: "title position size active",
  tickets: "subject user_id created_at status",
  telegram: "story_id chat_id first_episode last_episode enabled",
  members: "user_id channel_id status",
  jobs: "kind state attempts run_at",
  analytics: "story_title plan_name currency gross sales renewals",
};
const design =
  "logo favicon hero promotion announcement social contact telegram faq footer maintenance";
export const fields: Record<string, string> = {
  stories:
    "title slug short_description description language author narrator status episodes currency visibility publish_at age_rating featured_rank trending_rank cover banner genres audio track_info trailer external_url thumbnail trailer_title trailer_description placement seo_title seo_description",
  plans:
    "name story_id currency selling_minor original_minor renewal_minor duration_unit duration_count first_episode last_episode badge description activation window_hours starts_at ends_at position channels active",
  categories: "name slug position artwork description featured active",
  media: "name kind path alt",
  telegram: "story_id chat_id first_episode last_episode",
  offers:
    "code campaign currency percent_bps fixed_minor minimum_minor cap_minor first_purchase per_customer max_uses story_id plan_id starts_at ends_at active",
  bundles:
    "title offer_type plans currency selling_minor starts_at ends_at active",
  sections: "title position size active",
  customers: "plan_id days reason",
  access: "days effective_at reason",
  tickets: "status response reason",
  staff: "role reason",
  appearance: design,
  settings: design,
};
export const options: Record<string, string[]> = {
  placement: ["story", "home", "both", "hidden"],
  currency: ["INR", "USD", "GBP", "AED", "EUR"],
  duration_unit: ["day", "hour", "month", "lifetime"],
  activation: ["immediate", "first_join"],
  visibility: filters.stories,
  kind: filters.media,
  offer_type: ["bundle", "membership"],
  role: ["customer", "administrator", "content", "finance", "support"],
};
export const defaults: Row = {
  episodes: 1,
  first_episode: 1,
  position: 0,
  duration_count: 30,
  per_customer: 1,
  minimum_minor: 0,
  language: "Hindi",
  days: 30,
};
export const caption: Record<string, string> = {
  title: "Title",
  cap_minor: "Maximum discount · minor units",
  first_purchase: "First purchase only",
  external_url: "External URL · YouTube or Vimeo",
  placement: "Trailer placement",
  thumbnail: "Trailer thumbnail",
  trailer: "Uploaded trailer path",
  genres: "Category IDs · comma separated",
  audio: "Preview paths · comma separated",
  channels: "Channel IDs · comma separated",
  plans: "Plan IDs · comma separated",
  selling_minor: "Selling price · minor units",
  original_minor: "Original price · minor units",
  renewal_minor: "Renewal price · minor units",
  percent_bps: "Discount · basis points (100 = 1%)",
  fixed_minor: "Fixed discount · minor units",
  chat_id: "Private Telegram chat ID",
  publish_at: "Publish from · UTC",
  starts_at: "Starts · UTC",
  ends_at: "Ends · UTC",
  reason: "Reason · exclude secrets",
  episodes: "Total episodes",
  window_hours: "Activation window · hours",
  per_customer: "Limit per customer",
};
export const toggles = ["active", "first_purchase", "featured", "maintenance"];
export const dates = ["effective_at", "publish_at", "starts_at", "ends_at"];
export const numeric =
  "episodes first_episode last_episode featured_rank trending_rank position selling_minor original_minor renewal_minor duration_count window_hours size percent_bps fixed_minor minimum_minor cap_minor per_customer max_uses days".split(
    " ",
  );
export const choices = (s: string, k: string) =>
  k === "status"
    ? s === "stories"
      ? ["Ongoing", "Completed"]
      : filters.tickets
    : options[k];
export const editable = (s: string, role: string) =>
  !!fields[s] &&
  permissions[role]?.includes(s) &&
  (!["customers", "access"].includes(s) ||
    ["owner", "administrator"].includes(role));
export const createSections = [
  "stories",
  "plans",
  "categories",
  "media",
  "telegram",
  "offers",
  "bundles",
];
