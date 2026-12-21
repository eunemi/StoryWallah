import "server-only";
import { cache } from "react";
import { unstable_cache } from "next/cache";
import { z } from "zod";
import { demoMode } from "@/backend/auth/config";
import {
  catalogId,
  minor,
  currency,
  publicRpc,
  publishedId,
  checked,
} from "./database";
import {
  collections,
  genres,
  languages,
  type Story,
  type Catalog,
  type SearchResult,
} from "@/shared/domain/catalog";
import { embed } from "@/shared/media/types";
import { parse, type Params } from "@/shared/domain/filters";
export type { Params } from "@/shared/domain/filters";

const unit = z.enum(["hour", "day", "month", "lifetime"]);
const text = z
  .string()
  .nullish()
  .transform((v) => v ?? undefined);
const path = z
  .string()
  .regex(
    /^\/(art|previews|storage\/v1\/object\/public\/catalog)\/[A-Za-z0-9/_-]+\.(webp|png|jpg|jpeg|avif|mp3|ogg|m4a|wav)$/,
  )
  .transform((v) =>
    v.startsWith("/storage/") ? process.env.SUPABASE_URL + v : v,
  );
const plan = z.object({
  id: catalogId,
  name: z.string(),
  description: z.string(),
  currency,
  priceMinor: minor,
  originalMinor: minor.nullish().transform((v) => v ?? undefined),
  badge: text,
  durationUnit: unit,
  durationCount: z.int().positive().nullable(),
  range: z.object({ from: z.int().positive(), to: z.int().positive() }),
});
export const record = z
  .object({
    id: catalogId,
    slug: catalogId,
    title: z.string(),
    description: z.string(),
    status: z.enum(["Ongoing", "Completed"]),
    episodes: z.int().positive(),
    language: z.string(),
    genres: z.array(z.string()),
    seoTitle: text,
    seoDescription: text,
    shortDescription: text,
    rating: text,
    trailerTitle: text,
    trailerDescription: text,
    placement: text,
    thumbnail: path.nullish().transform((x) => x ?? undefined),
    trailer: text
      .refine(
        (v) =>
          !v ||
          !!embed(v) ||
          /^\/(?:art|previews|storage\/v1\/object\/public\/catalog)\/[a-zA-Z0-9_/-]+\.(?:mp4|webm)$/.test(
            v,
          ),
      )
      .transform((v) =>
        v?.startsWith("/storage/") ? process.env.SUPABASE_URL + v : v,
      ),
    author: text,
    narrator: text,
    cover: path.nullable(),
    banner: path.nullable(),
    alt: text,
    previews: z.array(
      z.object({
        title: z.string(),
        language: z.string(),
        url: path,
        narrator: text,
        description: text,
        episode: z
          .number()
          .nullish()
          .transform((x) => x ?? undefined),
        seconds: z
          .number()
          .nullish()
          .transform((x) => x ?? undefined),
        freeEpisode: z.boolean().optional(),
        transcript: text,
      }),
    ),
    plans: z.array(plan),
  })
  .transform(({ cover, banner, alt, previews, plans, ...s }): Story => ({
    ...s,
    genre: s.genres[0] ?? "Uncategorized",
    category: s.genres[0] ?? "Uncategorized",
    media: {
      cover: cover ?? "/icon.svg",
      banner: banner ?? undefined,
      alt: alt || s.title,
      previews,
    },
    plans: plans.map((p) => ({ ...p, available: true })),
  }));
const facetsSchema = z.object({
  genres: z.array(z.string()),
  languages: z.array(z.string()),
  sections: z.array(
    z.object({
      id: z.enum(collections),
      title: z.string(),
      size: z.int().min(1).max(12),
    }),
  ),
});
const pageSchema = z.object({
  ids: z.array(catalogId),
  total: z.int().nonnegative(),
  pages: z.int().positive(),
  page: z.int().positive(),
});
const bundles = z.array(
  z.object({
    id: catalogId,
    title: z.string(),
    price: minor,
    offer_type: z.enum(["bundle", "membership"]),
    regular: minor,
    currency,
    ids: z.array(catalogId),
    unit: unit.nullable(),
    duration: z.int().nullable(),
  }),
);

const revision = cache(() => publicRpc("catalog_version", {}, z.string()));
// Key shared values by project and DB revision. User data, arbitrary searches and account lists bypass this cache.
async function published<T>(name: string, read: () => Promise<T>) {
  const version = await revision();
  return unstable_cache(
    read,
    ["stories-v4", process.env.SUPABASE_URL!, version, name],
    { revalidate: 300, tags: ["public-catalog"] },
  )();
}
export const categories = cache(async () =>
  demoMode
    ? {
        genres: [...genres],
        languages: [...languages],
        sections: (await import("@/backend/data/catalog")).shelves.map((s) => ({
          id: s.id,
          title: s.title,
          size: s.items.length,
        })),
      }
    : published("categories", () =>
        publicRpc("catalog_facets", {}, facetsSchema),
      ),
);

export async function storiesById(input: string[]): Promise<Story[]> {
  const ids = checked(z.array(catalogId).max(30), input, "story IDs");
  if (!ids.length) return [];
  if (demoMode) {
    const samples = await import("@/backend/data/catalog");
    return ids.flatMap(
      (id) => samples.published.find((x) => x.story.id === id)?.story ?? [],
    );
  }
  return publicRpc("catalog_stories", { p_ids: ids }, z.array(record));
}
export const getStory = cache(
  async (slug: string): Promise<Story | undefined> => {
    if (!catalogId.safeParse(slug).success) return;
    if (demoMode)
      return (await import("@/backend/data/catalog")).getStory(slug);
    const [s] = await publishedId(slug);
    if (!s) return;
    const list = await published("story-" + s.id, () => storiesById([s.id]));
    return list[0]?.slug === slug ? list[0] : undefined;
  },
);
export async function getActivePlan(slug: string, id: string) {
  return (await getStory(slug))?.plans.find((p) => p.available && p.id === id);
}
export async function related(story: Story) {
  if (demoMode) return (await import("@/backend/data/search")).related(story);
  return published("related-" + story.id, async () =>
    storiesById(
      await publicRpc(
        "related_stories",
        { p_id: story.id },
        z.array(catalogId),
      ),
    ),
  );
}
export async function parseFilters(params: Params) {
  return parse(params, await categories());
}
export async function search(params: Params): Promise<SearchResult> {
  if (demoMode) return (await import("@/backend/data/search")).search(params);
  const facets = await categories();
  const filters = parse(params, facets);
  const { min, max, ...args } = filters;
  const result = await publicRpc(
    "catalog_page",
    {
      p_query: {
        ...args,
        minMinor: min === undefined ? undefined : Math.round(min * 100),
        maxMinor: max === undefined ? undefined : Math.round(max * 100),
      },
    },
    pageSchema,
  );
  return {
    items: await storiesById(result.ids),
    pages: result.pages,
    total: result.total,
    filters: { ...filters, page: result.page },
    facets: { genres: facets.genres, languages: facets.languages },
    collectionTitle: facets.sections.find((s) => s.id === filters.collection)
      ?.title,
  };
}
export async function getBundles() {
  const rows = await publicRpc("catalog_bundles", {}, bundles);
  return Promise.all(
    rows.map(async (b) => ({
      title: b.title,
      items: await storiesById(b.ids),
      membership: b.offer_type === "membership",
      regularMinor: b.regular,
      plan: {
        id: b.id,
        currency: b.currency,
        priceMinor: b.price,
        durationUnit: b.unit,
        durationCount: b.duration,
      },
    })),
  );
}
export async function getCatalog(): Promise<Catalog> {
  if (demoMode) return (await import("@/backend/data/catalog")).getCatalog();
  const facets = await categories();
  return published("home", async () => {
    const [featured, sections, offers] = await Promise.all([
      publicRpc(
        "catalog_page",
        { p_query: { collection: "featured", size: 6 } },
        pageSchema,
      ).then((p) => storiesById(p.ids)),
      Promise.all(
        facets.sections.map(async ({ id, title, size }) => {
          const result = await publicRpc(
            "catalog_page",
            {
              p_query: {
                collection: id,
                sort: id === "recent" ? "recent" : "popular",
                size,
              },
            },
            pageSchema,
          );
          return { id, title, items: await storiesById(result.ids) };
        }),
      ),
      getBundles(),
    ]);
    return {
      genres: facets.genres,
      featured: featured.length
        ? featured
        : sections.flatMap((s) => s.items).slice(0, 1),
      collections: sections.filter((s) => s.items.length),
      offers: offers.filter((o) => o.items.length > 1),
    };
  });
}
