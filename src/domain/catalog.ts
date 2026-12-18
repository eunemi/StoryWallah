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
export type Genre = (typeof genres)[number];

export const languages = ["English", "Hindi"] as const;
export const statuses = ["Ongoing", "Completed"] as const;
export type StoryStatus = (typeof statuses)[number];
export type Language = (typeof languages)[number];
export type Category = "Legends" | "Suspense" | "Heartstrings" | "Expeditions";
export interface AccessPlan {
  id: string;
  name: string;
  description: string;
  days: number;
  range: { from: number; to: number };
  originalPaise?: number;
  pricePaise: number;
  badge?: string;
  available: boolean;
}
export interface AudioPreview {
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
  id: string;
  slug: string;
  title: string;
  genre: Genre;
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
  title: string;
  items: Story[];
  plan: Pick<AccessPlan, "id" | "days" | "pricePaise">;
  regularPaise?: number;
}
export interface Catalog {
  featured: Story[];
  collections: { id: CollectionId; title: string; items: Story[] }[];
  offers: Offer[];
}
const currency = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  minimumFractionDigits: 0,
});
export const rupees = (paise: number) => currency.format(paise / 100);
export function startingPlan(story: Story) {
  return story.plans
    .filter((p) => p.available)
    .sort((a, b) => a.pricePaise - b.pricePaise)[0] as AccessPlan | undefined;
}
export function discount(plan: AccessPlan) {
  return plan.originalPaise && plan.originalPaise > plan.pricePaise
    ? Math.round(100 * (1 - plan.pricePaise / plan.originalPaise))
    : 0;
}
export const startingPrice = (story: Story) => {
  const plan = startingPlan(story);
  return plan ? rupees(plan.pricePaise) : null;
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
  items: Story[];
  filters: StoryFilters;
  total: number;
  pages: number;
  collectionTitle?: string;
}
