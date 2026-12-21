"use server";
import { guard } from "./server";
import { revalidatePath } from "next/cache";
export async function control(op: string, d: Record<string, unknown>) {
  const { client } = await guard("automation");
  if (
    ![
      "test",
      "broadcast",
      "template",
      "reminders",
      "retry",
      "reconcile",
    ].includes(op)
  )
    return false;
  const { error } = await client.rpc("lifecycle_admin", { op, d });
  if (error) return false;
  revalidatePath("/admin/notifications");
  revalidatePath("/admin/automation");
  return true;
}
