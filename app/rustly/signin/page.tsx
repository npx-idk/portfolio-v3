import { redirect } from "next/navigation"
import SignIn from "@/components/rustly/SignIn"
import { getUser } from "@/lib/rustly/auth"

export default async function SignInPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string | string[] }>
}) {
  // Already signed in: straight to the course.
  if (await getUser().catch(() => null)) redirect("/rustly")
  const params = await searchParams
  const code = Array.isArray(params.error) ? params.error[0] : params.error
  return <SignIn code={code} />
}
