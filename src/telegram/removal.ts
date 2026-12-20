import type { Api } from "grammy";
// A successful ban response alone does not prove that access has ended.
export async function verifiedRemoval(
  api: Pick<Api, "banChatMember" | "getChatMember">,
  chat: number,
  tid: number,
  allowed: () => Promise<boolean>,
  onConflict?: () => Promise<void>,
) {
  if (!(await allowed())) return;
  try {
    if (!(await api.banChatMember(chat, tid))) throw Error("Removal rejected");
    const { status } = await api.getChatMember(chat, tid);
    if (status !== "kicked" && status !== "left")
      throw Error("Unconfirmed removal");
    return status;
  } finally {
    if (onConflict && !(await allowed())) await onConflict();
  }
}
