"use server";
import { requireAccount } from "@/backend/auth/server";
import { revalidatePath } from "next/cache";
type Result = { ok: boolean; message: string; subject?: string; body?: string };
export async function createTicket(_: Result, form: FormData): Promise<Result> {
  const path = "/account/support";
  const { client, id } = await requireAccount(path);
  const subject = String(form.get("subject") ?? "").trim(),
    body = String(form.get("body") ?? "").trim();
  if (!subject || !body || subject.length > 160 || body.length > 5000)
    return {
      ok: false,
      message: "Add a subject and message within the length limits.",
    };
  const { error } = await client
    .from("support_tickets")
    .insert({ user_id: id, subject, body });
  if (error)
    return {
      ok: false,
      subject,
      body,
      message:
        error.code === "P0001"
          ? "Hourly request limit reached. Try again later."
          : "Could not submit your request. Please try again.",
    };
  revalidatePath(path);
  return { ok: true, message: "Request sent. Replies will appear here." };
}
