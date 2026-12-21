"use server";
import { z } from "zod";
import { requireAccount } from "@/backend/auth/server";
import { guard } from "@/backend/admin/server";
import { payments } from "./service";
import { revalidatePath } from "next/cache";
import { amount } from "./protocol";
export async function beginPayment(id: string) {
  const user = await requireAccount();
  try {
    return await payments().start(id, user.id);
  } catch {
    return null;
  }
}
export async function checkPayment(id: string, proof?: unknown) {
  const user = await requireAccount();
  try {
    return await payments().check(id, user.id, proof);
  } catch {
    return "unverified";
  }
}
const refundRequest = z.strictObject({
  request: z.uuid(),
  version: z.number().int().nonnegative(),
  amount,
  reason: z.string().trim().min(4).max(240),
  confirmed: z.literal(true),
});
export async function administerPayment(id: string, input?: unknown) {
  const user = await guard("payments");
  try {
    const result = await payments().manage(
      id,
      user.id,
      input === undefined ? undefined : refundRequest.parse(input),
    );
    revalidatePath("/admin/payments");
    return (input ? "Refund · " : "Gateway · ") + result;
  } catch {
    revalidatePath("/admin/payments");
    return "Unable to confirm. Reconcile before retrying. Check the mode, permissions and refundable balance.";
  }
}
