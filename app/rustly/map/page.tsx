import type { Metadata } from "next"
import Link from "next/link"
import { redirect } from "next/navigation"
import SkillMap, { type MapRegion } from "@/components/rustly/SkillMap"
import { loadBackbone } from "@/lib/rustly/backbone"
import { getDb } from "@/lib/rustly/db/client"
import { conceptMastery, masteryOf, moduleMastery, unlockedModules } from "@/lib/rustly/mastery"
import { getCurrentPlan } from "@/lib/rustly/plan"
import { getViewer } from "@/lib/rustly/viewer"

export const metadata: Metadata = { title: "Skill map · Rustly" }

export default async function SkillMapPage() {
  const viewer = await getViewer()
  // Signed-in learners only: a guest has no progress to map.
  if (viewer?.kind !== "user") redirect("/rustly/signin")

  const db = await getDb()
  const backbone = loadBackbone()
  const [mastery, unlocked, current] = await Promise.all([
    conceptMastery(db, viewer.user.id),
    unlockedModules(db, viewer.user.id, backbone),
    getCurrentPlan(db, viewer.user.id),
  ])
  const byModule = moduleMastery(mastery, backbone)
  const open = new Set(unlocked)
  const planned = new Map((current?.plan.modules ?? []).map((m) => [m.moduleId, m]))

  const regions: MapRegion[] = backbone.modules.map((m) => ({
    id: m.id,
    number: m.number,
    title: m.title,
    boss: m.boss.title,
    mastery: Math.round(byModule.get(m.id) ?? 0),
    locked: !open.has(m.id),
    concepts: m.concepts.map((c) => {
      const cm = masteryOf(mastery, c.id)
      return { id: c.id, title: c.title, mastery: cm.mastery, state: cm.state }
    }),
    side: (planned.get(m.id)?.lessons ?? []).flatMap((l) =>
      l.kind === "core" ? [] : [{ id: l.id, title: l.title, kind: l.kind }],
    ),
  }))

  return (
    <main className="mx-auto flex w-full max-w-3xl flex-col gap-8 px-6 py-12">
      <div className="flex flex-col gap-3">
        <Link href="/rustly" className="r-label hover:underline">
          ← Course
        </Link>
        <h1 className="r-display text-4xl sm:text-5xl">Skill map</h1>
        <p className="r-muted max-w-xl">
          Each module is a region. The fuller a node, the stronger the concept; fading ones need a
          review. Beat a module&apos;s boss to open the next region.
        </p>
      </div>
      <SkillMap regions={regions} />
    </main>
  )
}
