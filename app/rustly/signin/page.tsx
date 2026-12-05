"use client"

import { use, useState } from "react"
import Mascot from "@/components/mascot/Mascot"
import { authClient } from "@/lib/rustly/auth-client"

const INVITE_ONLY = "invite-only"

function errorMessage(code: string): string {
  if (code === INVITE_ONLY) return "This tutor is invite-only for now."
  if (code === "email_not_found") {
    return "GitHub didn't share an email address for your account. Add a verified email on GitHub, then try again."
  }
  return "Sign-in didn't finish. Try again."
}

export default function SignInPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string | string[] }>
}) {
  const params = use(searchParams)
  const code = Array.isArray(params.error) ? params.error[0] : params.error
  const [pending, setPending] = useState(false)
  const [failed, setFailed] = useState<string | null>(null)

  async function signIn() {
    setPending(true)
    setFailed(null)
    // No errorCallbackURL: the server sends sign-in errors back to /rustly/signin.
    const { error } = await authClient.signIn.social({ provider: "github", callbackURL: "/rustly" })
    if (error) {
      setFailed("Couldn't reach GitHub. Check your connection and try again.")
      setPending(false)
    }
  }

  const message = failed ?? (code ? errorMessage(code) : null)
  const refused = code === INVITE_ONLY && !failed

  return (
    <main className="flex flex-1 items-center justify-center px-6 py-16">
      <div className="flex w-full max-w-sm flex-col items-start gap-8">
        <Mascot state={message && !refused ? "puzzled" : "idle"} size={72} />
        <div className="flex flex-col gap-3">
          <h1 className="r-display text-5xl">Learn Rust with a patient tutor.</h1>
          <p className="r-muted">
            Rustly plans a course around you, teaches in small steps and reads your compiler
            errors with you.
          </p>
        </div>
        {message && (
          <p role="alert" className={refused ? "" : "r-error-text"}>
            {message}
          </p>
        )}
        <button type="button" className="r-btn" onClick={signIn} disabled={pending}>
          {pending ? "Opening GitHub…" : "Sign in with GitHub"}
        </button>
      </div>
    </main>
  )
}
