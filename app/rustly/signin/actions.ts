"use server"

import { cookies } from "next/headers"
import { redirect } from "next/navigation"
import { GUEST_COOKIE } from "@/lib/rustly/viewer"

/** "Skip — just read the course": marks this browser as a guest and opens the course. */
export async function startGuest(): Promise<never> {
  const store = await cookies()
  store.set(GUEST_COOKIE, "1", {
    httpOnly: true,
    sameSite: "lax",
    path: "/rustly",
    maxAge: 2592000,
    secure: process.env.NODE_ENV === "production",
  })
  redirect("/rustly")
}

/** Forgets the guest choice (used before signing in). */
export async function clearGuest(): Promise<void> {
  const store = await cookies()
  store.delete({ name: GUEST_COOKIE, path: "/rustly" })
}
