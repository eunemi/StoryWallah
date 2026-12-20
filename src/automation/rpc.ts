import "server-only";
import { z } from "zod";
import { trustedRpc } from "@/backend/database";
export function work<T>(op: string, d: object, schema: z.ZodType<T>) {
  return trustedRpc("lifecycle_worker", { op, d }, schema);
}
export async function finish(op: string, d: object) {
  await work(op, d, z.strictObject({}));
}
export const paused = () => work("paused", {}, z.boolean());
