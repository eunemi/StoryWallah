import { requireAccount } from "@/auth/server";
import { orders } from "@/account/data";
import { OrderList } from "@/account/Sections";
export default async function History() {
  await requireAccount("/account/orders");
  return (
    <>
      <h1>Purchase history</h1>
      <OrderList items={await orders()} />
    </>
  );
}
