"use client";
import Link from "next/link";
import { useFormStatus } from "react-dom";
import { useActionState, useState } from "react";
import {
  ArrowRight,
  Eye,
  EyeOff,
  LoaderCircle,
  LockKeyhole,
  Mail,
} from "lucide-react";
import {
  authenticate,
  startGoogleLogin,
  type Mode,
  type Feedback,
} from "@/backend/auth/actions";

const verbs: Record<Mode, string> = {
  login: "Sign In",
  register: "Create account",
  "forgot-password": "Send reset link",
  "reset-password": "Update password",
  "verify-email": "Resend verification",
};
function GoogleButton() {
  const { pending } = useFormStatus();
  return (
    <button className="btn google-signin" type="submit" disabled={pending}>
      {pending ? (
        <LoaderCircle className="animate-spin" size={20} aria-hidden="true" />
      ) : (
        <span aria-hidden="true" />
      )}
      {pending ? "Opening Google…" : "Continue with Google"}
    </button>
  );
}

function Password({
  confirm = false,
  fresh = false,
}: {
  confirm?: boolean;
  fresh?: boolean;
}) {
  const [visible, set] = useState(false);
  const name = confirm ? "confirm" : "password";
  const label = confirm
    ? "Confirm password"
    : fresh
      ? "New password"
      : "Password";
  return (
    <div className="field">
      <label htmlFor={name}>{label}</label>
      <div className="input-shell">
        <LockKeyhole size={18} />
        <input
          id={name}
          name={name}
          required
          type={visible ? "text" : "password"}
          autoComplete={fresh ? "new-password" : "current-password"}
          minLength={fresh ? 10 : 1}
          maxLength={fresh ? 128 : 256}
          placeholder={confirm ? "Repeat your password" : "Enter your password"}
          aria-describedby={fresh ? "requirements" : undefined}
        />
        <button
          type="button"
          className="icon-btn"
          aria-label={(visible ? "Hide " : "Show ") + label.toLowerCase()}
          onClick={() => set(!visible)}
        >
          {visible ? <EyeOff size={18} /> : <Eye size={18} />}
        </button>
      </div>
      {fresh && !confirm && (
        <p id="requirements">
          Use 10–128 characters with a letter and a number.
        </p>
      )}
    </div>
  );
}

export function AuthForm({
  mode,
  next,
  ready,
  google,
  recover,
  notice,
  staff = false,
}: {
  mode: Mode;
  next: string;
  ready: boolean;
  google: boolean;
  recover: boolean;
  notice?: string;
  staff?: boolean;
}) {
  const [feedback, submit, pending] = useActionState(
    authenticate.bind(null, mode, next),
    {} as Feedback,
  );
  const suffix = "?next=" + encodeURIComponent(next);
  const login = mode === "login",
    register = mode === "register",
    reset = mode === "reset-password";
  const [email, setEmail] = useState("");
  return (
    <>
      {notice && (
        <p className="form-notice" role="status">
          {notice}
        </p>
      )}
      {!ready && (
        <p className="form-notice" role="status">
          Sign-in is unavailable in this environment. Please try again when
          account access is enabled.
        </p>
      )}
      {google && (login || register) && (
        <>
          <form
            action={startGoogleLogin.bind(null, next)}
            className="google-form"
          >
            <GoogleButton />
          </form>
          <div className="auth-divider">or use email</div>
        </>
      )}
      {reset && !recover ? (
        <div className="form-notice">
          Open a valid recovery link in the browser where you requested it.{" "}
          <Link href={"/forgot-password" + suffix}>Request a new link</Link>
        </div>
      ) : (
        <form action={submit} className="auth-form">
          {!reset && (
            <div className="field">
              <label htmlFor="email">Email address</label>
              <div className="input-shell">
                <Mail size={18} />
                <input
                  type="email"
                  id="email"
                  autoComplete="email"
                  name="email"
                  required
                  maxLength={254}
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                />
              </div>
            </div>
          )}
          {(login || register || reset) && <Password fresh={!login} />}
          {(register || reset) && <Password confirm fresh />}
          {login && (
            <Link className="forgot" href={"/forgot-password" + suffix}>
              Forgot password?
            </Link>
          )}
          {feedback.error && (
            <p className="form-error" role="alert">
              {feedback.error}
            </p>
          )}
          {feedback.success && (
            <p className="form-success" role="status">
              {feedback.success}
            </p>
          )}
          <button
            className="btn primary"
            type="submit"
            disabled={!ready || pending}
          >
            {pending ? (
              <>
                <LoaderCircle className="animate-spin" size={18} />
                Please wait…
              </>
            ) : (
              <>
                {staff && login ? "Sign in to dashboard" : verbs[mode]}
                <ArrowRight size={18} />
              </>
            )}
          </button>
        </form>
      )}
      {!(staff && login) && (
        <p className="auth-other">
          {login ? (
            <>
              New to StoryWallah?{" "}
              <Link href={"/register" + suffix}>Create account</Link>
            </>
          ) : (
            <>
              {register ? "Already have an account? " : ""}
              <Link href={(staff ? "/admin/login" : "/login") + suffix}>
                Back to sign in
              </Link>
            </>
          )}
        </p>
      )}
      {login && !staff && (
        <Link className="verification-link" href={"/verify-email" + suffix}>
          Resend verification email
        </Link>
      )}
    </>
  );
}
