"use server";
import { redirect } from "next/navigation";
import { authClient, canRecover, clearRecovery } from "./server";
import { site, configured, googleEnabled } from "./config";
import { destination } from "./destination";

export type Mode =
  "login" | "register" | "forgot-password" | "reset-password" | "verify-email";
export type Feedback = { error?: string; success?: string; email?: string };
const unavailable = "Authentication isn’t configured. Please try again later.";
const rate = "Too many requests. Wait a moment and try again.";
export async function authenticate(
  mode: Mode,
  nextInput: string,
  _previous: Feedback,
  form: FormData,
): Promise<Feedback> {
  const email = String(form.get("email") ?? "")
    .trim()
    .toLowerCase();
  const password = String(form.get("password") ?? "");
  const next = await destination(nextInput);
  const fail = (error: string) => ({ error, email });
  if (!configured) return fail(unavailable);
  const callback = new URL("/auth/callback", site);
  callback.searchParams.set("next", next);
  const client = await authClient(true);
  let target = next;
  try {
    if (form.get("provider") === "google") {
      if (!googleEnabled || !(mode === "login" || mode === "register"))
        return fail("Google sign-in is unavailable.");
      const { data, error } = await client.auth.signInWithOAuth({
        provider: "google",
        options: { redirectTo: callback.href, skipBrowserRedirect: true },
      });
      if (error || !data.url) return fail("Google sign-in couldn’t start.");
      target = data.url;
    } else {
      if (
        mode !== "reset-password" &&
        (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) || email.length > 254)
      )
        return fail("Enter a valid email address.");
      if (mode === "reset-password" || mode === "register") {
        if (
          password.length < 10 ||
          password.length > 128 ||
          !/[a-zA-Z]/.test(password) ||
          !/[0-9]/.test(password)
        )
          return fail("Use 10–128 characters with a letter and a number.");
        if (password !== form.get("confirm"))
          return fail("The passwords don’t match.");
      }
      switch (mode) {
        case "login": {
          if (!password || password.length > 256)
            return fail("Enter your password.");
          const { data, error } = await client.auth.signInWithPassword({
            email,
            password,
          });
          if (error || !data.user?.email_confirmed_at)
            return fail(
              error?.status === 429
                ? rate
                : error?.code === "email_not_confirmed"
                  ? "Verify your email before signing in."
                  : "Check your email address and password.",
            );
          await clearRecovery();
          break;
        }
        case "register": {
          const { data, error } = await client.auth.signUp({
            email,
            password,
            options: { emailRedirectTo: callback.href },
          });
          if (error)
            return fail(
              error.status === 429
                ? rate
                : "Couldn’t create an account. Check your details or try signing in.",
            );
          if (!data.session)
            target = "/verify-email?next=" + encodeURIComponent(next);
          break;
        }
        case "verify-email":
        case "forgot-password": {
          const { error } =
            mode === "verify-email"
              ? await client.auth.resend({
                  type: "signup",
                  email,
                  options: { emailRedirectTo: callback.href },
                })
              : await client.auth.resetPasswordForEmail(email, {
                  redirectTo: callback.href,
                });
          if (error?.status === 429) return fail(rate);
          if (error && error.status !== 400 && error.status !== 422)
            return fail("Email delivery is unavailable. Try again later.");
          return {
            email,
            success:
              "If this address is eligible, check your inbox. Open the link in this browser.",
          };
        }
        case "reset-password": {
          const {
            data: { user },
          } = await client.auth.getUser();
          if (!user || !(await canRecover(user.id)))
            return fail("Request a new password reset link.");
          const { error } = await client.auth.updateUser({ password });
          if (error)
            return fail(
              "Couldn’t update your password. Choose a new password or request another link.",
            );
          await clearRecovery();
          await client.auth.signOut();
          target = "/login?updated=1&next=" + encodeURIComponent(next);
          break;
        }
        default:
          return fail("Invalid request.");
      }
    }
  } catch {
    return fail("Connection failed. Try again in a moment.");
  }
  redirect(target);
}
export async function logout() {
  if (configured) {
    const client = await authClient(true);
    await clearRecovery();
    const { error } = await client.auth.signOut({ scope: "local" });
    if (error) redirect("/account/settings?error=logout");
  }
  redirect("/login");
}
