import { pageNumber } from "@/account/data";
import { requireAccount } from "@/auth/server";
import { Saved } from "@/account/Sections";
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
