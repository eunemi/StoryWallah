import { deliver } from "@/backend/media/storage";
export async function GET(request: Request) {
  const p = new URL(request.url).searchParams;
  return deliver(p.get("path") || "", true, p.has("thumb"));
}
