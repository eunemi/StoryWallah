export const genres = [
  "Fantasy",
  "Romance",
  "Thriller",
  "Horror",
  "Adventure",
  "Mystery",
  "Action",
  "Science Fiction",
] as const;
export type Genre = string;

export const languages = ["English", "Hindi"] as const;
export const statuses = ["Ongoing", "Completed"] as const;
export type StoryStatus = (typeof statuses)[number];
export type Language = string;
export type Category = string;
export interface AccessPlan {
  id: string;
  name: string;
  description: string;
  durationUnit: "hour" | "day" | "month" | "lifetime";
  durationCount: number | null;
  currency: string;
  range: { from: number; to: number };
  originalMinor?: number;
  priceMinor: number;
  badge?: string;
  available: boolean;
}
export interface AudioPreview {
  description?: string;
  episode?: number;
  seconds?: number;
  freeEpisode?: boolean;
  title: string;
  language: Language;
  url?: string;
  transcript?: string;
  narrator?: string;
}
export interface StoryMedia {
  cover: string;
  alt: string;
  banner?: string;
  previews: AudioPreview[];
}
export interface Story {
  seoTitle?: string;
  seoDescription?: string;
  shortDescription?: string;
  rating?: string;
  trailer?: string;
  trailerTitle?: string;
  trailerDescription?: string;
  thumbnail?: string;
  placement?: string;
  id: string;
  slug: string;
  title: string;
  genre: Genre;
  genres?: string[];
  language: Language;
  category: Category;
  episodes: number;
  status: StoryStatus;
  description: string;
  media: StoryMedia;
  author?: string;
  narrator?: string;
  plans: AccessPlan[];
}
export interface Offer {
  membership?: boolean;
  title: string;
  items: Story[];
  plan: Pick<AccessPlan, "id" | "durationCount" | "currency" | "priceMinor"> & {
    durationUnit: AccessPlan["durationUnit"] | null;
  };
  regularMinor?: number;
}
export interface Catalog {
  genres?: string[];
  featured: Story[];
  collections: { id: CollectionId; title: string; items: Story[] }[];
  offers: Offer[];
}
export function money(minor: number, currency = "INR") {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency,
    minimumFractionDigits: 0,
  }).format(minor / 100);
}
export function duration(plan: Offer["plan"]) {
  const { durationUnit: unit, durationCount: n } = plan;
  if (!unit) return "Varies by story";
  if (unit === "lifetime") return "Lifetime";
  return n + " " + unit + (n === 1 ? "" : "s");
}
export function startingPlan(story: Story) {
  return story.plans
    .filter((p) => p.available)
    .sort((a, b) => a.priceMinor - b.priceMinor)[0] as AccessPlan | undefined;
}
export function discount(plan: AccessPlan) {
  return plan.originalMinor && plan.originalMinor > plan.priceMinor
    ? Math.round(100 * (1 - plan.priceMinor / plan.originalMinor))
    : 0;
}
export const startingPrice = (story: Story) => {
  const plan = startingPlan(story);
  return plan ? money(plan.priceMinor, plan.currency) : null;
};
export const episodes = (story: Story) =>
  story.episodes.toLocaleString("en-IN") + " Episodes";
export const storyPath = (story: Story) => "/stories/" + story.slug;
export const collections = ["trending", "popular", "recent"] as const;
export type CollectionId = (typeof collections)[number];
export const sorts = {
  popular: "Most popular",
  recent: "Recently added",
  low: "Price · Low to high",
  high: "Price · High to low",
};
export interface StoryFilters {
  q: string;
  genre?: Genre;
  language?: Language;
  status?: StoryStatus;
  min?: number;
  max?: number;
  collection?: CollectionId;
  sort: keyof typeof sorts;
  page: number;
}

export const defaults: StoryFilters = { q: "", sort: "popular", page: 1 };
export function catalogUrl(filters: Partial<StoryFilters>) {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(filters)) {
    if (
      value !== undefined &&
      value !== "" &&
      value !== defaults[key as keyof StoryFilters]
    )
      params.set(key, String(value));
  }
  return "/stories" + (params.size ? "?" + params : "");
}
export interface SearchResult {
  facets?: { genres: string[]; languages: string[] };
  items: Story[];
  filters: StoryFilters;
  total: number;
  pages: number;
  collectionTitle?: string;
}
