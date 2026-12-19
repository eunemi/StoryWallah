import { requireAccount } from "@/auth/server";
import { Saved } from "@/account/Sections";
export default async function SavedPage() {
  await requireAccount("/account/saved");
  return (
    <>
      <h1>Saved stories</h1>
      <Saved />
    </>
  );
}
