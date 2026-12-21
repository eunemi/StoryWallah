import { AuthPage, type AuthProps } from "@/frontend/auth/AuthPage";
export const metadata = {
  title: "Reset password | StoryWallah",
  robots: { index: false, follow: false },
};
export default function Page(props: AuthProps) {
  return <AuthPage mode="reset-password" {...props} />;
}
