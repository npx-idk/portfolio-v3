"use client"

import { useState, useTransition } from "react"

type SaveResult = { ok: true } | { ok: false; error: string }

/** A number input (1 to 7) for how many sessions a week the learner aims for. */
export default function WeeklyGoal({
  goal,
  save,
}: {
  goal: number
  save: (goal: number) => Promise<SaveResult>
}) {
  const [value, setValue] = useState(String(goal))
  const [error, setError] = useState<string | null>(null)
  const [saved, setSaved] = useState(false)
  const [pending, start] = useTransition()

  function submit(e: React.FormEvent) {
    e.preventDefault()
    const n = Number(value)
    if (value.trim() === "" || !Number.isInteger(n) || n < 1 || n > 7) {
      setError("Pick 1 to 7 sessions a week.")
      setSaved(false)
      return
    }
    start(async () => {
      const result = await save(n)
      setSaved(result.ok)
      setError(result.ok ? null : result.error)
    })
  }

  return (
    <form onSubmit={submit} className="r-card flex flex-col gap-3 p-4">
      <label htmlFor="weekly-goal" className="font-semibold">
        Sessions a week
      </label>
      <div className="flex flex-col gap-2 sm:flex-row">
        <input
          id="weekly-goal"
          type="number"
          inputMode="numeric"
          min={1}
          max={7}
          step={1}
          className="r-input sm:w-28"
          value={value}
          onChange={(e) => {
            setValue(e.target.value)
            setSaved(false)
          }}
          disabled={pending}
          required
        />
        <button type="submit" className="r-btn shrink-0" disabled={pending}>
          {pending ? "Saving…" : "Save goal"}
        </button>
      </div>
      {saved && (
        <p className="r-muted text-sm" role="status">
          Saved.
        </p>
      )}
      {error && (
        <p className="r-error-text text-sm" role="alert">
          {error}
        </p>
      )}
    </form>
  )
}
