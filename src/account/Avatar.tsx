import Image from "next/image";
import type { Profile } from "./model";
export function Avatar({
  avatar,
  display_name,
}: Pick<Profile, "avatar" | "display_name">) {
  return (
    <span className="avatar">
      {avatar === "initials" ? (
        Array.from(display_name)[0]?.toUpperCase()
      ) : (
        <Image src={"/art/" + avatar + ".webp"} alt="" width={72} height={72} />
      )}
    </span>
  );
}
