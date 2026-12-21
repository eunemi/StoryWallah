import "server-only";
import extra from "./second-preview.json";
import type { Category, Catalog, Genre, Story } from "@/shared/domain/catalog";
import transcripts from "./transcripts.json";

const artwork: Record<keyof typeof transcripts, string> = {
  emperor: "A crowned prince overlooking his kingdom at sunset",
  garud: "A warrior in a golden eagle helmet with wings of fire",
  assassin: "A hooded assassin under a blue moon",
  roses: "A royal couple surrounded by rose petals",
  haveli: "A girl approaching a moonlit mansion",
  frost: "An ice queen casting a spell",
  fury: "A driver under red city lights in the rain",
  orbit: "An astronaut facing a ringed planet",
  tigress: "A queen and a tiger in an emerald forest",
  bombay: "A detective on a rain-soaked Bombay street",
  pass: "A traveler looking toward a golden mountain temple",
  monsoon: "A couple embracing beside a train in the rain",
  blood: "A crimson apparition above a dark forest",
};
const categories: Record<Genre, Category> = {
  Fantasy: "Legends",
  Romance: "Heartstrings",
  Adventure: "Expeditions",
  "Science Fiction": "Expeditions",
  Horror: "Suspense",
  Mystery: "Suspense",
  Thriller: "Suspense",
  Action: "Suspense",
};
// Development fixtures only. All amounts returned by the catalog are integer paise.
function fixture(
  id: keyof typeof transcripts,
  title: string,
  genre: Genre,
  episodes: number,
  price: number,
  description: string,
  ongoing = false,
): Story {
  return {
    id,
    slug: title.toLowerCase().replaceAll(" ", "-"),
    language: [
      "emperor",
      "garud",
      "roses",
      "haveli",
      "tigress",
      "monsoon",
      "bombay",
    ].includes(id)
      ? "Hindi"
      : "English",
    category: categories[genre],
    title,
    genre,
    episodes,
    description,
    status: ongoing ? "Ongoing" : "Completed",
    media: {
      alt: artwork[id],
      cover: `/art/${id}.webp`,
      banner:
        id === "emperor"
          ? "/art/empire.webp"
          : ["garud", "frost", "orbit"].includes(id)
            ? `/art/${id}-wide.webp`
            : undefined,
      previews: [
        {
          title: id === "emperor" ? "The crown" : "Opening scene",
          language: "English",
          narrator: "Synthetic voice",
          url: `/previews/${id}.mp3`,
          transcript: transcripts[id],
        },
        ...(id === "emperor"
          ? [
              {
                title: "The oath",
                language: "English" as const,
                narrator: "Synthetic voice",
                url: "/previews/emperor-oath.mp3",
                transcript: extra["emperor-oath"],
              },
            ]
          : []),
      ],
    },
    plans: [
      {
        id: id + "-month",
        name: "Monthly pass",
        description: "Listen to the full collection at your own pace.",
        range: { from: 1, to: episodes },
        available: true,
        currency: "INR",
        durationUnit: "day",
        durationCount: 30,
        priceMinor: price * 100,
        ...(id === "emperor"
          ? { originalMinor: 17900, badge: "Special offer" }
          : {}),
      },
      {
        id: id + "-quarter",
        name: "Extended pass",
        description: "Extra time for long listening sessions and replays.",
        range: { from: 1, to: episodes },
        available: true,
        currency: "INR",
        durationUnit: "day",
        durationCount: 90,
        priceMinor: (price * 2 + 29) * 100,
        originalMinor: price * 300,
      },
    ],
  };
}
const emperor = fixture(
  "emperor",
  "God King Emperor",
  "Fantasy",
  1600,
  130,
  "Betrayed by his bloodline, a fallen prince rises from the ashes to reclaim his throne and challenge the gods.",
  true,
);
const garud = fixture(
  "garud",
  "Garud Warrior",
  "Adventure",
  842,
  99,
  "A soldier chosen by the last golden eagle must unite the mountain clans before an empire takes flight.",
  true,
);
const assassin = fixture(
  "assassin",
  "Shadow Assassin",
  "Thriller",
  326,
  89,
  "A sealed letter sends the city's deadliest assassin on a midnight hunt for his own identity.",
);
const roses = fixture(
  "roses",
  "A Royal Promise",
  "Romance",
  215,
  79,
  "A princess and a palace gardener find a trail of love letters written centuries before they met.",
);
const haveli = fixture(
  "haveli",
  "The Haunted Haveli",
  "Horror",
  168,
  69,
  "A single light in an abandoned mansion brings a grieving brother face to face with his family's secret.",
);
const frost = fixture(
  "frost",
  "Queen of Frost",
  "Fantasy",
  412,
  119,
  "A summer frost brings an army of silver riders to the gates of a kingdom without a king.",
  true,
);
const fury = fixture(
  "fury",
  "Rage Protocol",
  "Action",
  304,
  89,
  "A getaway driver has one night to bring down the network that controls every street in the city.",
);
const orbit = fixture(
  "orbit",
  "Beyond Saturn",
  "Science Fiction",
  92,
  59,
  "A signal from a distant moon sends a rescue crew racing toward the source of a familiar voice.",
);
const tigress = fixture(
  "tigress",
  "The Tiger Queen",
  "Fantasy",
  602,
  119,
  "A queen breaks a sacred hunting tradition and uncovers a second kingdom beneath the forest.",
  true,
);
const bombay = fixture(
  "bombay",
  "Bombay After Dark",
  "Mystery",
  129,
  79,
  "A curious phone call gives Inspector Roy one day to solve a murder that hasn't happened yet.",
);
const pass = fixture(
  "pass",
  "The Golden Pass",
  "Adventure",
  185,
  69,
  "A trail of bells leads a young cartographer to a city missing from every map.",
);
const monsoon = fixture(
  "monsoon",
  "One More Monsoon",
  "Romance",
  206,
  79,
  "Two strangers return to platform nine to keep a promise they made ten years ago.",
);
const blood = fixture(
  "blood",
  "Blood Moon",
  "Horror",
  98,
  59,
  "A father follows a voice into a forbidden forest on the night of a lunar eclipse.",
  true,
);

// Publication and ordering stay on the server. Ranks are editorial fixture order.
const titles = [
  emperor,
  garud,
  assassin,
  roses,
  haveli,
  frost,
  fury,
  orbit,
  tigress,
  bombay,
  pass,
  monsoon,
  blood,
];
const recent = [
  bombay,
  pass,
  blood,
  frost,
  monsoon,
  assassin,
  garud,
  roses,
  orbit,
  haveli,
  fury,
  tigress,
  emperor,
];
const popular = [
  tigress,
  fury,
  emperor,
  monsoon,
  orbit,
  roses,
  garud,
  assassin,
  haveli,
  frost,
  bombay,
  pass,
  blood,
];
const popularity = new Map(popular.map((story, i) => [story, i]));
const recency = new Map(recent.map((story, i) => [story, i]));
const records = titles.map((story) => ({
  story,
  visibility: "published" as "published" | "draft" | "hidden",
  popularity: popularity.get(story) ?? titles.length,
  recency: recency.get(story) ?? titles.length,
}));
export const published = records.filter((r) => r.visibility === "published");
const bySlug = new Map(published.map(({ story }) => [story.slug, story]));
export function getStory(slug: string) {
  return bySlug.get(slug);
}
function visible(items: Story[]) {
  return items.filter((s) => bySlug.has(s.slug));
}
export const featured = visible([emperor, garud, frost, orbit]);
export const shelves: Catalog["collections"] = [
  {
    id: "trending",
    title: "Trending Stories",
    items: visible([garud, assassin, roses, haveli, frost, fury, emperor]),
  },
  {
    id: "popular",
    title: "Popular Stories",
    items: visible(popular).slice(0, 7),
  },
  { id: "recent", title: "Recently Added", items: visible(recent).slice(0, 6) },
];

export async function getCatalog(): Promise<Catalog> {
  const offers: Catalog["offers"] = [
    {
      title: "Legends of the Sky",
      items: [garud, emperor],
      plan: {
        id: "legends",
        currency: "INR",
        durationUnit: "day",
        durationCount: 30,
        priceMinor: 16900,
      },
      regularMinor: garud.plans[0].priceMinor + emperor.plans[0].priceMinor,
    },
    {
      title: "God King Emperor",
      items: [emperor],
      plan: emperor.plans[0],
      regularMinor: emperor.plans[0].originalMinor,
    },
  ];
  return {
    featured,
    collections: shelves,
    offers: offers.filter((o) => o.items.every((s) => bySlug.has(s.slug))),
  };
}
