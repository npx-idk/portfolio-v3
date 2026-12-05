import Link from "next/link"
import { Markdown } from "@/components/rustly/MessageView"
import type { Module } from "@/lib/rustly/backbone"
import { moduleReadings } from "@/lib/rustly/guest"
import TutorSignInCard from "./TutorSignInCard"

export default function GuestModule({ mod }: { mod: Module }) {
  const readings = moduleReadings(mod)
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-col gap-12 px-6 py-12">
      <section className="flex flex-col gap-4">
        <Link href="/rustly" className="r-label no-underline">
          ← Course
        </Link>
        <span className="r-label">Module {mod.number}</span>
        <h1 className="r-display text-4xl sm:text-5xl">{mod.title}</h1>
      </section>

      <section className="flex flex-col gap-3">
        <h2 className="r-label">Concepts</h2>
        <ul className="border-t border-[var(--r-rule)]">
          {mod.concepts.map((c) => (
            <li key={c.id} className="border-b border-[var(--r-rule)] py-3">
              {c.title}
            </li>
          ))}
        </ul>
      </section>

      <section className="flex flex-col gap-3">
        <h2 className="r-label">Boss project</h2>
        <h3 className="r-display text-2xl">{mod.boss.title}</h3>
        <p className="max-w-xl">{mod.boss.brief}</p>
      </section>

      {readings.length > 0 && (
        <section className="flex flex-col gap-3">
          <h2 className="r-label">From the Rust Book</h2>
          <ol className="border-t border-[var(--r-rule)]">
            {readings.map((r) => (
              <li key={r.url} className="flex flex-col gap-2 border-b border-[var(--r-rule)] py-4">
                <h3 className="font-semibold">{r.title}</h3>
                <Markdown text={r.excerpt} />
                <a
                  href={r.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="r-link r-mono self-start text-sm"
                >
                  Read more
                </a>
              </li>
            ))}
          </ol>
        </section>
      )}

      <TutorSignInCard />
    </main>
  )
}
