import { AuthForm } from "@/features/identity/auth-form";
export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ password?: string }>;
}) {
  const params = await searchParams;
  return <AuthForm mode="login" updated={params.password === "updated"} />;
}
