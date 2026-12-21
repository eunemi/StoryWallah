import { deliver } from "@/backend/media/storage";
export async function GET(
  _: Request,
  { params }: { params: Promise<{ file: string }> },
) {
  return deliver("/previews/uploads/" + (await params).file);
}
