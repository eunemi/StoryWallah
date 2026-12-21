import { Basket } from "@/frontend/cart/Basket";
import { cart } from "@/backend/cart/service";
import { session } from "@/backend/auth/server";
export const metadata = {
  title: "Your cart | StoryWallah",
  robots: { index: false, follow: false },
};
export default async function Page() {
  const user = await session();
  const initial = await cart({ op: "read" });
  return (
    <Basket
      key={initial.quote?.revision}
      initial={initial}
      email={user?.email}
    />
  );
}
