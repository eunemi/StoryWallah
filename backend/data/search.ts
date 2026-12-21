import "server-only";
import {
  startingPlan,
  type SearchResult,
  type Story,
} from "@/shared/domain/catalog";
import { parse, type Params } from "@/shared/domain/filters";
import { published, featured, shelves } from "./catalog";
const pageSize = 8;
const index = published.map((entry) => ({
  ...entry,
  keywords: [entry.story.title, entry.story.genre, entry.story.language]
    .join(" ")
    .toLowerCase(),
  price: startingPlan(entry.story)?.priceMinor,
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
