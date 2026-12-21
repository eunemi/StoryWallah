import Image from "next/image";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowLeft, ShieldCheck } from "lucide-react";
import { logoutStaff } from "@/backend/auth/actions";
import { configured, googleAvailable } from "@/backend/auth/config";
import { adminDestination } from "@/backend/auth/destination";
import { membership } from "@/backend/auth/server";
import { AuthForm } from "@/frontend/auth/AuthForm";
import { authNotice, type AuthProps } from "@/frontend/auth/AuthPage";
import { permissions, route } from "@/shared/admin/schema";
import "@/frontend/styles/portal.css";

export const metadata = {
  title: "Admin portal | StoryWallah",
  robots: { index: false, follow: false },
};

const columns = [
  ["monsoon", "assassin", "garud", "bombay"],
  ["blood", "emperor", "frost", "haveli"],
  ["pass", "fury", "tigress", "orbit"],
  ["bombay", "roses", "haveli", "assassin"],
];

export default async function StaffLogin({ searchParams }: AuthProps) {
  const [params, member] = await Promise.all([searchParams, membership()]);
  const next = adminDestination(params.next);
  if (member) {
    const allowed = permissions[member.role].map(route);
    if (allowed.length) redirect(allowed.includes(next) ? next : allowed[0]);
  }

  return (
    <main id="main" className="staff-portal">
      <div className="portal-art" aria-hidden="true">
        <div className="poster-wall">
          {columns.map((column) => (
            <div key={column[0]}>
              {column.map((id) => (
                <Image
                  key={id}
                  src={"/art/" + id + ".webp"}
                  alt=""
                  width={320}
                  height={464}
                  sizes="(max-width: 800px) 32vw, 18vw"
                />
              ))}
            </div>
          ))}
        </div>
      </div>
      <div className="portal-nav">
        <Link href="/" className="portal-logo">
          <Image src="/icon.svg" alt="" width={40} height={37} unoptimized />
          Story<span>Wallah</span>
        </Link>
        <Link href="/" className="portal-return">
          <ArrowLeft size={16} /> Storefront
        </Link>
      </div>
      <section className="portal-panel">
        <div className="portal-label">
          <ShieldCheck size={18} /> Staff access
        </div>
        {member ? (
          <>
            <h1>Staff access required</h1>
            <p>
              You’re signed in as <strong>{member.email}</strong>. This account
              doesn’t have a staff role.
            </p>
            <form action={logoutStaff.bind(null, next)}>
              <button className="btn primary">
                Sign out and switch account
              </button>
            </form>
            <Link className="auth-other" href="/account">
              Go to my account
            </Link>
          </>
        ) : (
          <>
            <h1>Admin portal</h1>
            <p>Sign in with your StoryWallah staff account.</p>
            <AuthForm
              staff
              mode="login"
              next={next}
              ready={configured}
              google={await googleAvailable()}
              recover={false}
              notice={authNotice(params)}
            />
          </>
        )}
      </section>
    </main>
  );
}
