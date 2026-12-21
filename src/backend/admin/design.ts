import "server-only";
import { cache } from "react";
import { z } from "zod";
import { databaseReady } from "@/backend/auth/config";
import { publicSetting } from "@/backend/database";
const str = z.string().optional();
const path = z
  .string()
  .regex(
    /^\/(art|storage\/v1\/object\/public\/catalog)\/[\w/-]+\.(png|jpeg|jpg|avif|webp)$/,
  )
  .transform((v) =>
    v.startsWith("/storage/") ? process.env.SUPABASE_URL + v : v,
  )
  .optional();
const link = z
  .string()
  .url()
  .max(2048)
  .refine((value) => {
    try {
      const url = new URL(value);
      return url.protocol === "https:" && !url.username && !url.password;
    } catch {
      return false;
    }
  })
  .optional();
const schema = z.object({
  logo: path,
  favicon: path,
  promotion: path,
  hero: path,
  footer: str,
  faq: str,
  contact: str,
  maintenance: z.boolean().optional(),
  social: link,
  telegram: link,
  announcement: str,
});
export type Design = z.infer<typeof schema>;
export const design = cache(async (): Promise<Design> => {
  if (!databaseReady) return {};
  try {
    return schema.parse((await publicSetting("design"))[0]?.value ?? {});
  } catch {
    return {};
  }
});
