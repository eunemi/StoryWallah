import "server-only";
import {
  collections,
  genres,
  languages,
  sorts,
  statuses,
  startingPlan,
  type SearchResult,
  type Story,
  type StoryFilters,
} from "@/domain/catalog";
import { published, featured, shelves } from "./catalog";

export type Params = Record<string, string | string[] | undefined>;
const pageSize = 8;
const index = published.map((entry) => ({
  ...entry,
  keywords: [entry.story.title, entry.story.genre, entry.story.language]
    .join(" ")
    .toLowerCase(),
  price: startingPlan(entry.story)?.pricePaise,
}));
// Build each fixture ordering once. A database adapter can use the same filters and page contract.
function priceOrder(direction: 1 | -1) {
  return [...index].sort((a, b) => {
    if (a.price === undefined || b.price === undefined)
      return Number(a.price === undefined) - Number(b.price === undefined);
    return (a.price - b.price) * direction;
  });
}
const ordered = {
  low: priceOrder(1),
  high: priceOrder(-1),
  recent: [...index].sort((a, b) => a.recency - b.recency),
  popular: [...index].sort((a, b) => a.popularity - b.popularity),
};
function parse(params: Params): StoryFilters {
  const read = (key: string) => {
    const value = params[key];
    return typeof value === "string" ? value.trim() : "";
  };
  const amount = (key: string) =>
    /^\d{1,9}(\.\d{1,2})?$/.test(read(key)) ? Number(read(key)) : undefined;
  return {
    q: typeof params.q === "string" ? params.q.slice(0, 100) : "",
    sort:
      Object.keys(sorts).find(
        (s): s is keyof typeof sorts => s === read("sort"),
      ) ?? "popular",
    genre: genres.find((g) => g === read("genre")),
    status: statuses.find((s) => s === read("status")),
    language: languages.find((l) => l === read("language")),
    collection: collections.find((c) => c === read("collection")),
    min: amount("min"),
    max: amount("max"),
    page: Math.max(1, Math.floor(Number(read("page"))) || 1),
  };
}
export function search(params: Params): SearchResult {
  const filters = parse(params);
  const { q, genre, status, language, min, max, sort } = filters;
  const shelf = shelves.find((s) => s.id === filters.collection);
  const terms = q.trim().toLowerCase().split(/\s+/);
  const matches = ordered[sort].filter(
    ({ story, price, keywords }) =>
      (!shelf || shelf.items.includes(story)) &&
      (!genre || story.genre === genre) &&
      (!status || story.status === status) &&
      (!language || story.language === language) &&
      (min === undefined ||
        (price !== undefined && price >= Math.round(min * 100))) &&
      (max === undefined ||
        (price !== undefined && price <= Math.round(max * 100))) &&
      terms.every((term) => keywords.includes(term)),
  );
  const pages = Math.max(1, Math.ceil(matches.length / pageSize));
  filters.page = Math.min(filters.page, pages);
  const offset = (filters.page - 1) * pageSize;
  return {
    filters,
    total: matches.length,
    pages,
    items: matches.slice(offset, offset + pageSize).map((m) => m.story),
    collectionTitle: shelf?.title,
  };
}
function groupBy<K>(key: (story: Story) => K) {
  const groups = new Map<K, Story[]>();
  for (const { story } of published) {
    const value = key(story);
    if (!groups.has(value)) groups.set(value, []);
    groups.get(value)?.push(story);
  }
  return groups;
}
const byGenre = groupBy((s) => s.genre);
const byCategory = groupBy((s) => s.category);
export function related(story: Story) {
  const result = new Set<Story>();
  for (const group of [
    byGenre.get(story.genre),
    byCategory.get(story.category),
    featured,
  ]) {
    for (const candidate of group ?? []) {
      if (candidate.id !== story.id) result.add(candidate);
      if (result.size >= 6) return [...result];
    }
  }
  return [...result];
}
