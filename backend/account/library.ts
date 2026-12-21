import "server-only";
import { storiesById } from "@/backend/catalog";
import { catalogId } from "@/backend/database";
export async function GET(request: Request) {
  const ids = new URL(request.url).searchParams
    .getAll("id")
    .slice(0, 24)
    .filter((x) => catalogId.safeParse(x).success);
  try {
    return Response.json(await storiesById(ids));
  } catch {
    return Response.json({ error: "Catalog unavailable" }, { status: 503 });
  }
}
