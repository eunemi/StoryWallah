import { requestTime } from "@/account/data";
import Link from "next/link";
import { requireAccount } from "@/auth/server";
import { subscriptions } from "@/account/data";
import { LibraryRows } from "@/account/Sections";
import { status } from "@/account/model";
export default async function Library({
  searchParams,
}: {
  searchParams: Promise<{ view?: string }>;
}) {
  await requireAccount("/account/library");
  const { view } = await searchParams;
  const current = view === "active" || view === "expired" ? view : "all";
  const rows = await subscriptions();
  const now = requestTime();
  const selected = rows.filter(
    (r) => current === "all" || status(r, now) === current,
  );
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
    </>
  );
}
