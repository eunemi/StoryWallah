import { AuthPage, type AuthProps } from "@/frontend/auth/AuthPage";
export const metadata = {
  title: "Verify email | StoryWallah",
  robots: { index: false, follow: false },
};
export default function Page(props: AuthProps) {
  return <AuthPage mode="verify-email" {...props} />;
}
