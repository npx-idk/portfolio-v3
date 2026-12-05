import Link from "next/link"
import Mascot from "@/components/mascot/Mascot"
import { loadBackbone } from "@/lib/rustly/backbone"
import ErrorLookup from "./ErrorLookup"
import TutorSignInCard from "./TutorSignInCard"

export default function GuestCourse({ code }: { code?: string }) {
  const backbone = loadBackbone()
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-col gap-12 px-6 py-12">
      <section className="flex items-start gap-6">
        <div className="flex flex-1 flex-col gap-4">
          <span className="r-label">Reading as a guest</span>
          <h1 className="r-display text-4xl sm:text-5xl">{backbone.track}</h1>
          <p className="r-muted max-w-xl">
            Read every module, then look up any compiler error below.
          </p>
        </div>
        <Mascot state="idle" size={72} className="hidden sm:block" />
      </section>

      <section className="flex flex-col gap-3">
        <h2 className="r-label">Course · {backbone.track}</h2>
        <ol className="border-t border-[var(--r-rule)]">
          {backbone.modules.map((m) => (
            <li key={m.id} className="border-b border-[var(--r-rule)]">
              <Link
                href={`/rustly/learn/${m.id}`}
                className="flex items-baseline gap-4 py-3 no-underline hover:bg-[var(--r-tint)]"
              >
                <span className="r-mono r-muted w-6 shrink-0 text-right text-sm">
                  {String(m.number).padStart(2, "0")}
                </span>
                <span className="flex flex-1 flex-col gap-1">
                  <span>{m.title}</span>
                  <span className="r-muted text-sm">
                    {m.concepts.map((c) => c.title).join(" · ")}
                  </span>
                  <span className="r-mono r-muted text-sm">Boss: {m.boss.title}</span>
                </span>
              </Link>
            </li>
          ))}
        </ol>
      </section>

      <ErrorLookup code={code} />
      <TutorSignInCard />
    </main>
  )
}
