import { pageNumber } from "@/backend/account/data";
import Link from "next/link";
import { requireAccount } from "@/backend/auth/server";
import { subscriptions } from "@/backend/account/data";
import { LibraryRows, Pager } from "@/frontend/account/Sections";

export default async function Library({
  searchParams,
}: {
  searchParams: Promise<{ view?: string; page?: string }>;
}) {
  await requireAccount("/account/library");
  const { view, page: raw } = await searchParams;
  const current = view === "active" || view === "expired" ? view : "all";
  const page = pageNumber(raw);
  const { rows: selected, pages } = await subscriptions(page, current);
  return (
    <>
      <h1>My Library</h1>
      <div className="access-filters">
        {["all", "active", "expired"].map((v) => (
          <Link
            key={v}
            aria-current={current === v ? "page" : undefined}
            href={"/account/library?view=" + v}
          >
            {v}
          </Link>
        ))}
      </div>
      {current !== "all" && !selected.length ? (
        <p className="account-box">No {current} subscriptions.</p>
      ) : (
        <LibraryRows rows={selected} />
      )}
      <Pager
        page={page}
        pages={pages}
        href={"/account/library?view=" + current}
      />
    </>
  );
}
