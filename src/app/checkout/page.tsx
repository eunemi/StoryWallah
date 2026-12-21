import { paymentStatus, settings } from "@/backend/payments/config";
import { Basket } from "@/frontend/cart/Basket";
import { cart } from "@/backend/cart/service";
import { requireAccount } from "@/backend/auth/server";
export const metadata = {
  title: "Checkout | StoryWallah",
  robots: { index: false, follow: false },
};
export default async function Page() {
  const user = await requireAccount("/checkout");
  const initial = await cart({ op: "read" });
  return (
    <Basket
      key={initial.quote?.revision}
      initial={initial}
      email={user?.email}
      checkout
      payment={paymentStatus()}
      enabled={!!settings()}
    />
  );
}
