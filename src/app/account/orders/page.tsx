import { pageNumber } from "@/account/data";
import { requireAccount } from "@/auth/server";
import { orders } from "@/account/data";
import { OrderList, Pager } from "@/account/Sections";
export default async function History({
  searchParams,
}: {
  searchParams: Promise<{ page?: string }>;
}) {
  await requireAccount("/account/orders");
  const page = pageNumber((await searchParams).page);
  const { rows, pages } = await orders(page);
  return (
    <>
      <h1>Purchase history</h1>
      <OrderList items={rows} />
      <Pager page={page} pages={pages} href="/account/orders" />
    </>
  );
}
