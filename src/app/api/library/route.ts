import { published } from "@/data/catalog";
const lookup = new Map(published.map(({ story }) => [story.id, story]));
export function GET(request: Request) {
  const ids = new URL(request.url).searchParams.getAll("id").slice(0, 24);
  return Response.json(ids.flatMap((id) => lookup.get(id) ?? []));
}
