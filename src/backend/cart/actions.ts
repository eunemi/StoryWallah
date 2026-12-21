"use server";
import { wake } from "@/backend/telegram/delivery";
import { cart } from "./service";
import type { Command } from "@/shared/cart/model";
import { revalidatePath } from "next/cache";
export async function updateCart(input: Command) {
  const response = await cart(input, true);
  if (response.order) wake();
  if (response.order || input?.op !== "read") {
    revalidatePath("/account", "layout");
    revalidatePath("/cart");
    revalidatePath("/checkout");
  }
  return response;
}
