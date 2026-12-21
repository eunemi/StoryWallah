import { privateSrc } from "@/shared/media/types";
import Image from "next/image";
import type { Profile } from "@/shared/account/model";
export function Avatar({
  avatar,
  photo,
  display_name,
}: Pick<Profile, "photo" | "avatar" | "display_name">) {
  return (
    <span className="avatar">
      {photo ? (
        <Image
          src={privateSrc(photo)}
          alt=""
          unoptimized
          width={72}
          height={72}
        />
      ) : avatar === "initials" ? (
        Array.from(display_name)[0]?.toUpperCase()
      ) : (
        <Image src={"/art/" + avatar + ".webp"} alt="" width={72} height={72} />
      )}
    </span>
  );
}
