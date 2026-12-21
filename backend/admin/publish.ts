"use server";
import { revalidatePath } from "next/cache";
import { guard } from "./server";
import { isPolicy } from "@/shared/domain/policies";
export async function publishPolicy(_prev: string, form: FormData) {
  const { client } = await guard("settings");
  const slug = form.get("slug"),
    content = String(form.get("content") || "").trim();
  if (
    !isPolicy(slug) ||
    content.length < 20 ||
    content.length > 12000 ||
    form.get("review") !== "on"
  )
    return "Review the page and enter 20 to 12,000 characters.";
  const { error } = await client.rpc("publish_policy", { slug, content });
  if (error)
    return "Could not publish this page. Check your permissions and try again.";
  revalidatePath("/policies/" + slug);
  revalidatePath("/admin/settings");
  return "Page published.";
}
