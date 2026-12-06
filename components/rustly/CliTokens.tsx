"use client"

import { useState, useTransition } from "react"

export type CliTokenRow = { id: string; name: string; createdAt: string; lastUsedAt: string | null; revoked: boolean }

type CreateResult = { ok: true; id: string; token: string } | { ok: false; error: string }

const NAME_MAX = 40
const dateFormat = new Intl.DateTimeFormat("en", { dateStyle: "medium", timeZone: "UTC" })
const day = (iso: string) => dateFormat.format(new Date(iso))

/** Create (the token is shown once), list and revoke CLI tokens. */
export default function CliTokens({
  tokens,
  max,
  create,
  revoke,
}: {
  tokens: CliTokenRow[]
  max: number
  create: (name: string) => Promise<CreateResult>
  revoke: (id: string) => Promise<void>
}) {
  const [name, setName] = useState("")
  const [error, setError] = useState<string | null>(null)
  const [fresh, setFresh] = useState<{ name: string; token: string } | null>(null)
  const [copied, setCopied] = useState<"idle" | "copied" | "error">("idle")
  const [pending, start] = useTransition()
  const active = tokens.filter((t) => !t.revoked).length
  const full = active >= max
  const trimmed = name.trim()

  function submit(e: React.FormEvent) {
    e.preventDefault()
    if (!trimmed || trimmed.length > NAME_MAX) {
      setError(`Use a name of 1 to ${NAME_MAX} characters.`)
      return
    }
    start(async () => {
      const result = await create(trimmed)
      if (result.ok) {
        setFresh({ name: trimmed, token: result.token })
        setCopied("idle")
        setName("")
        setError(null)
      } else {
        setError(result.error)
      }
    })
  }

  async function copy(token: string) {
    try {
      await navigator.clipboard.writeText(token)
      setCopied("copied")
    } catch {
      setCopied("error")
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <form onSubmit={submit} className="r-card flex flex-col gap-3 p-4">
        <label htmlFor="cli-token-name" className="font-semibold">
          Create a token
        </label>
        <div className="flex flex-col gap-2 sm:flex-row">
          <input
            id="cli-token-name"
            className="r-input"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g. laptop"
            minLength={1}
            maxLength={NAME_MAX}
            required
            disabled={pending || full}
            aria-describedby="cli-token-limit"
          />
          <button type="submit" className="r-btn shrink-0" disabled={pending || full || !trimmed}>
            {pending ? "Creating…" : "Create token"}
          </button>
        </div>
        <p id="cli-token-limit" className="r-muted text-sm">
          {full
            ? `You have ${max} active tokens, the most allowed. Revoke one to create another.`
            : `Up to ${max} active tokens · ${active} in use.`}
        </p>
        {error && (
          <p className="r-error-text text-sm" role="alert">
            {error}
          </p>
        )}
      </form>

      {fresh && (
        <div className="r-card flex flex-col gap-3 p-4" role="status">
          <p className="font-semibold">Token &ldquo;{fresh.name}&rdquo; created</p>
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <code className="r-mono r-input break-all select-all">{fresh.token}</code>
            <button type="button" className="r-btn r-btn-ghost shrink-0" onClick={() => copy(fresh.token)}>
              {copied === "copied" ? "Copied" : copied === "error" ? "Couldn't copy · try again" : "Copy"}
            </button>
          </div>
          <p className="r-muted text-sm">Copy it now. You won&apos;t see it again.</p>
        </div>
      )}

      {tokens.length === 0 ? (
        <p className="r-muted">No tokens yet.</p>
      ) : (
        <ul className="flex flex-col border-t border-[var(--r-rule)]">
          {tokens.map((t) => (
            <li
              key={t.id}
              className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b border-[var(--r-rule)] py-4"
            >
              <div className="flex min-w-0 flex-col gap-1">
                <span className={`font-semibold break-words ${t.revoked ? "r-muted line-through" : ""}`}>{t.name}</span>
                <span className="r-mono r-muted text-sm">
                  Created {day(t.createdAt)} · {t.lastUsedAt ? `Last used ${day(t.lastUsedAt)}` : "Never used"}
                </span>
              </div>
              {t.revoked ? (
                <span className="r-label">Revoked</span>
              ) : (
                <button
                  type="button"
                  className="r-btn r-btn-ghost"
                  disabled={pending}
                  onClick={() => start(() => revoke(t.id))}
                  aria-label={`Revoke ${t.name}`}
                >
                  Revoke
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
