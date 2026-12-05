"use client"

import { useRouter } from "next/navigation"
import { useState } from "react"
import { authClient } from "@/lib/rustly/auth-client"

/** "Sign out" in the /rustly top bar. Goes to the sign-in page when done. */
export default function SignOut() {
  const router = useRouter()
  const [pending, setPending] = useState(false)
  const [failed, setFailed] = useState(false)

  async function signOut() {
    setPending(true)
    setFailed(false)
    try {
      const { error } = await authClient.signOut()
      if (error) throw new Error(error.message)
      router.replace("/rustly/signin")
      router.refresh()
    } catch {
      setFailed(true)
      setPending(false)
    }
  }

  return (
    <button
      type="button"
      className="r-label cursor-pointer hover:underline disabled:cursor-default"
      onClick={signOut}
      disabled={pending}
      title={failed ? "Couldn't sign out. Check your connection and try again." : undefined}
    >
      {pending ? "Signing out…" : failed ? "Sign out failed — try again" : "Sign out"}
    </button>
  )
}
