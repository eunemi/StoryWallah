import { AuthPage, type AuthProps } from "@/frontend/auth/AuthPage";
export const metadata = {
  title: "Sign in | StoryWallah",
  robots: { index: false, follow: false },
};
export default function Page(props: AuthProps) {
  return <AuthPage mode="login" {...props} />;
}
