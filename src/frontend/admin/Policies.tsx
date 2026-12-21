"use client";
import Link from "next/link";
import { useActionState, useState } from "react";
import { policies, policyKeys, type Policy } from "@/shared/domain/policies";
import { publishPolicy } from "@/backend/admin/publish";

export function Policies({
  slug,
  body,
}: {
  slug: Policy;
  body: string | null;
}) {
  const [message, save, busy] = useActionState(publishPolicy, "");
  const [content, edit] = useState(body ?? policies[slug][1]);
  return (
    <section id="policies" className="report mt-6">
      <h2>Legal and business pages</h2>
      <p>
        Publish each page separately after owner review. Only enter public
        information. Changes take effect immediately.
      </p>
      <nav aria-label="Edit a policy" className="actions my-4">
        {policyKeys.map((k) => (
          <Link
            className="underline"
            aria-current={k === slug ? "page" : undefined}
            key={k}
            href={"/admin/settings?policy=" + k + "#policies"}
          >
            {policies[k][0]}
          </Link>
        ))}
      </nav>
      <form action={save} className="grid gap-4">
        <input type="hidden" name="slug" value={slug} />
        <label>
          {policies[slug][0]} · {body ? "Published" : "Draft for review"}
          <textarea
            className="block w-full mt-2"
            name="content"
            minLength={20}
            maxLength={12000}
            required
            rows={8}
            value={content}
            onChange={(e) => edit(e.target.value)}
          />
        </label>
        <label>
          <input type="checkbox" name="review" required /> I have verified this
          text and approve publication.
        </label>
        <div className="actions">
          <button disabled={busy}>
            {busy ? "Publishing…" : "Publish page"}
          </button>
          <Link className="underline" href={"/policies/" + slug}>
            View public page
          </Link>
        </div>
        <p role="status">{message}</p>
      </form>
    </section>
  );
}
