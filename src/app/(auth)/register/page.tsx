import { AuthPage, type AuthProps } from "@/frontend/auth/AuthPage";
export const metadata = {
  title: "Create account | StoryWallah",
  robots: { index: false, follow: false },
};
export default function Page(props: AuthProps) {
  return <AuthPage mode="register" {...props} />;
}
