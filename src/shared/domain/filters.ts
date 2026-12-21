import {
  collections,
  genres,
  languages,
  sorts,
  statuses,
  type StoryFilters,
} from "./catalog";
export type Params = Record<string, string | string[] | undefined>;
export function parse(
  params: Params,
  facets: { genres: readonly string[]; languages: readonly string[] } = {
    genres,
    languages,
  },
): StoryFilters {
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
    genre: facets.genres.find((g) => g === read("genre")),
    status: statuses.find((s) => s === read("status")),
    language: facets.languages.find((l) => l === read("language")),
    collection: collections.find((c) => c === read("collection")),
    min: amount("min"),
    max: amount("max"),
    page: Math.min(1000000, Math.max(1, Math.floor(Number(read("page"))) || 1)),
  };
}
