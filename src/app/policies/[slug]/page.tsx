import Link from "next/link";
import { notFound } from "next/navigation";
import { isPolicy, policies, policyKeys } from "@/shared/domain/policies";
import { publishedPolicy } from "@/backend/admin/policy";
import { design } from "@/backend/admin/design";
type Props = { params: Promise<{ slug: string }> };
export async function generateMetadata({ params }: Props) {
  const { slug } = await params;
  if (!isPolicy(slug)) notFound();
  const published = await publishedPolicy(slug);
  return {
    title: policies[slug][0] + " | StoryWallah",
    description: policies[slug][1],
    alternates: { canonical: "/policies/" + slug },
    robots: published ? undefined : { index: false, follow: false },
  };
}
export default async function PolicyPage({ params }: Props) {
  const { slug } = await params;
  if (!isPolicy(slug)) notFound();
  const body = await publishedPolicy(slug);
  const contact = slug === "contact" ? (await design()).contact : null;
  return (
    <main id="main" className="wrap max-w-3xl py-12">
      <Link href="/" className="text-amber-300">
        ← StoryWallah
      </Link>
      <h1 className="mt-6 mb-6 text-3xl sm:text-4xl font-semibold">
        {policies[slug][0]}
      </h1>
      {!body && (
        <p className="text-amber-200 mb-5">
          Awaiting owner review. This summary explains how the service works.
          The final policy has yet to be published.
        </p>
      )}
      <div className="whitespace-pre-line leading-8 text-zinc-200 [overflow-wrap:anywhere]">
        {body ?? policies[slug][1]}
      </div>
      {contact && <p className="my-5 wrap-anywhere">{contact}</p>}
      <Link
        href="/account/support"
        className="inline-block text-amber-300 my-6 underline"
      >
        Open a support request
      </Link>
      <nav
        aria-label="Related policies"
        className="border-t border-zinc-700 pt-5 flex flex-wrap gap-4"
      >
        {policyKeys
          .filter((k) => k !== slug)
          .map((k) => (
            <Link key={k} className="underline" href={"/policies/" + k}>
              {policies[k][0]}
            </Link>
          ))}
      </nav>
    </main>
  );
}
