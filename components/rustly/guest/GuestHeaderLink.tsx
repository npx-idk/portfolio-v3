"use client"

import Link from "next/link"
import { usePathname } from "next/navigation"

/** "Guest · Sign in" for the header; the sign-in page itself needs no link to itself. */
export default function GuestHeaderLink() {
  if (usePathname() === "/rustly/signin") return null
  return (
    <span className="r-label">
      Guest ·{" "}
      <Link href="/rustly/signin" className="hover:underline">
        Sign in
      </Link>
    </span>
  )
}
