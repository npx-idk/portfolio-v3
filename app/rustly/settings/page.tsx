import type { Metadata } from "next"
import Link from "next/link"
import { redirect } from "next/navigation"
import CliTokens from "@/components/rustly/CliTokens"
import { listTokens, MAX_ACTIVE_TOKENS } from "@/lib/rustly/cli-token"
import { getDb } from "@/lib/rustly/db/client"
import { getViewer } from "@/lib/rustly/viewer"
import { createTokenAction, revokeTokenAction } from "./actions"

export const metadata: Metadata = { title: "Settings · Rustly" }

export default async function SettingsPage() {
  const viewer = await getViewer()
  // Signed-in learners only: guests have no tokens.
  if (viewer?.kind !== "user") redirect("/rustly/signin")

  const tokens = await listTokens(await getDb(), viewer.user.id)

  return (
    <main className="mx-auto flex w-full max-w-3xl flex-col gap-10 px-6 py-12">
      <div className="flex flex-col gap-3">
        <Link href="/rustly" className="r-label hover:underline">
          ← Course
        </Link>
        <h1 className="r-display text-4xl sm:text-5xl">Settings</h1>
      </div>
      <section className="flex flex-col gap-3">
        <h2 className="r-label">CLI tokens</h2>
        <p className="r-muted max-w-xl">
          A token lets the <span className="r-mono">rf</span> command line tool fetch your exercises and send
          your <span className="r-mono">cargo</span> output, without signing in.
        </p>
        <CliTokens
          tokens={tokens.map((t) => ({
            id: t.id,
            name: t.name,
            createdAt: t.createdAt.toISOString(),
            lastUsedAt: t.lastUsedAt?.toISOString() ?? null,
            revoked: t.revoked,
          }))}
          max={MAX_ACTIVE_TOKENS}
          create={createTokenAction}
          revoke={revokeTokenAction}
        />
      </section>
    </main>
  )
}
