import Image from "next/image";
import { AudioLines } from "lucide-react";
import { AuthForm } from "./AuthForm";
import { configured, googleAvailable } from "@/backend/auth/config";
import { afterLogin, destination, loginPath } from "@/backend/auth/destination";
import type { Mode } from "@/backend/auth/actions";
import { session, canRecover } from "@/backend/auth/server";
import { getStory } from "@/backend/catalog";
import { duration, money } from "@/shared/domain/catalog";
import { redirect } from "next/navigation";

const copy = {
  login: ["Welcome back", "Sign in to manage your library and saved stories."],
  register: [
    "Create your account",
    "Keep your favourite stories together across devices.",
  ],
  "forgot-password": [
    "Forgot your password?",
    "Enter your account email to request a reset link.",
  ],
  "reset-password": [
    "Set a new password",
    "Choose a unique password for your StoryWallah account.",
  ],
  "verify-email": [
    "Check your inbox",
    "Open the verification link in this browser. If you need another link, enter your email below.",
  ],
};
export type AuthProps = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};
export function authNotice(params: Awaited<AuthProps["searchParams"]>) {
  return params.error === "cancelled"
    ? "Sign-in was cancelled. You can try again or use email."
    : params.error === "google"
      ? "Google sign-in is unavailable right now. Try again or use email."
      : params.error === "callback"
        ? "This link is invalid or has expired. Start again in the same browser."
        : params.updated === "1"
          ? "Password updated. Sign in with your new password."
          : undefined;
}

export async function AuthPage({
  mode,
  searchParams,
}: AuthProps & { mode: Mode }) {
  const params = await searchParams;
  const next = await destination(params.next);
  if (mode === "login" && loginPath(next) === "/admin/login") {
    const query = new URLSearchParams({ next });
    if (
      typeof params.error === "string" &&
      ["cancelled", "google", "callback"].includes(params.error)
    )
      query.set("error", params.error);
    if (params.updated === "1") query.set("updated", "1");
    redirect("/admin/login?" + query);
  }
  const [path, query] = next.split("?");
  const story = await getStory(path.split("/")[2] ?? "");
  const plan = story?.plans.find(
    (p) => p.id === new URLSearchParams(query).get("plan"),
  );
  const [current, google] = await Promise.all([
    session(),
    mode === "login" || mode === "register" ? googleAvailable() : false,
  ]);
  const recover = !!current && (await canRecover(current.id));
  if (current && (mode === "login" || mode === "register") && !params.error)
    redirect(afterLogin(next));
  const [title, subtitle] = copy[mode];
  return (
    <main id="main" className="auth-page wrap">
      <div className="auth-art">
        <Image
          alt=""
          src="/art/empire.webp"
          sizes="(max-width:760px) 100vw, 1600px"
          quality={90}
          fill
          preload
        />
        <div>
          <span>
            <AudioLines size={21} />
            Featured story
          </span>
          <strong>God King Emperor</strong>
        </div>
      </div>
      <section className="auth-panel">
        <h1>{title}</h1>
        <p>{subtitle}</p>
        {plan && story && (
          <div className="intent">
            <b>{story.title}</b>
            <span>
              {plan.name} · {duration(plan)} ·{" "}
              {money(plan.priceMinor, plan.currency)}
            </span>
          </div>
        )}
        <AuthForm
          mode={mode}
          next={next}
          ready={configured}
          google={google}
          recover={recover}
          notice={authNotice(params)}
          staff={loginPath(next) === "/admin/login"}
        />
      </section>
    </main>
  );
}
