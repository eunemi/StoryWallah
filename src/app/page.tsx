import { getCatalog } from "@/data/catalog";
import { Storefront } from "@/components/Storefront";

export default async function Home() {
  const catalog = await getCatalog();
  return <Storefront catalog={catalog} />;
}
