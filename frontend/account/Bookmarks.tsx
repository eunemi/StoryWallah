import type { ReactNode } from "react";
import type { Story } from "@/shared/domain/catalog";
import { bookmarkState } from "@/backend/account/data";
import { ViewerProvider } from "./Viewer";

export async function Bookmarks({
  items,
  children,
}: {
  items: Story[];
  children: ReactNode;
}) {
  const account = await bookmarkState(items.map((s) => s.id));
  return <ViewerProvider account={account}>{children}</ViewerProvider>;
}
