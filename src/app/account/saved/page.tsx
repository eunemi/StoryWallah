import { pageNumber } from "@/backend/account/data";
import { requireAccount } from "@/backend/auth/server";
import { Saved } from "@/frontend/account/Sections";
export default async function SavedPage({
  searchParams,
}: {
  searchParams: Promise<{ page?: string }>;
}) {
  await requireAccount("/account/saved");
  const page = pageNumber((await searchParams).page);
  return (
    <>
      <h1>Saved stories</h1>
      <Saved page={page} />
    </>
  );
}
