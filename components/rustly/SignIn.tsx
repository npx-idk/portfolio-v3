"use client"

import { useState } from "react"
import Mascot from "@/components/mascot/Mascot"
import { authClient } from "@/lib/rustly/auth-client"
import { clearGuest, startGuest } from "@/app/rustly/signin/actions"

const INVITE_ONLY = "invite-only"

function errorMessage(code: string): string {
  if (code === INVITE_ONLY) return "This tutor is invite-only for now."
  if (code === "email_not_found") {
    return "GitHub didn't share an email address for your account. Add a verified email on GitHub, then try again."
  }
  return "Sign-in didn't finish. Try again."
}

/** The sign-in screen. `code` is the `?error=` the server sent back, if any. */
export default function SignIn({ code }: { code?: string }) {
  const [pending, setPending] = useState(false)
  const [failed, setFailed] = useState<string | null>(null)

  async function signIn() {
    setPending(true)
    setFailed(null)
    let ok = false
    try {
      await clearGuest().catch(() => {})
      // No errorCallbackURL: the server sends sign-in errors back to /rustly/signin.
      const { error } = await authClient.signIn.social({ provider: "github", callbackURL: "/rustly" })
      ok = !error
    } catch {
      // A network failure throws instead of returning an error.
    } finally {
      // On success the browser is on its way to GitHub; keep the button busy.
      if (!ok) {
        setFailed("Couldn't reach GitHub. Check your connection and try again.")
        setPending(false)
      }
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
        <form action={startGuest} className="flex flex-col items-start gap-2">
          <button type="submit" className="r-label cursor-pointer underline hover:no-underline">
            Skip — just read the course
          </button>
          <p className="r-muted text-sm">
            You can read the course without an account. The tutor needs sign-in.
          </p>
        </form>
      </div>
    </main>
  )
}
