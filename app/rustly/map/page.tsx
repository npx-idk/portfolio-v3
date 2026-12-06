import type { Metadata } from "next"
import Link from "next/link"
import { redirect } from "next/navigation"
import SkillMap, { regionStatuses, type MapRegion } from "@/components/rustly/SkillMap"
import { loadBackbone } from "@/lib/rustly/backbone"
import { getDb } from "@/lib/rustly/db/client"
import { beatenBosses, conceptMastery, masteryOf, moduleMastery, unlockedModules } from "@/lib/rustly/mastery"
import { currentPosition, getCurrentPlan } from "@/lib/rustly/plan"
import { getViewer } from "@/lib/rustly/viewer"

export const metadata: Metadata = { title: "Skill map · Rustly" }

export default async function SkillMapPage() {
  const viewer = await getViewer()
  // Signed-in learners only: a guest has no progress to map.
  if (viewer?.kind !== "user") redirect("/rustly/signin")

  const db = await getDb()
  const backbone = loadBackbone()
  const now = new Date()
  const current = await getCurrentPlan(db, viewer.user.id)
  const [mastery, unlocked, beaten, position] = await Promise.all([
    conceptMastery(db, viewer.user.id, now, backbone, current?.plan ?? null),
    unlockedModules(db, viewer.user.id, backbone),
    beatenBosses(db, viewer.user.id),
    currentPosition(db, viewer.user.id, current),
  ])
  const byModule = moduleMastery(mastery, backbone)
  const planned = new Map((current?.plan.modules ?? []).map((m) => [m.moduleId, m]))
  // The same sources as the dashboard: unlocks and beaten bosses from boss xp_events, "you are here" from the position.
  const statuses = regionStatuses(
    backbone.modules.map((m) => m.id),
    unlocked,
    beaten,
    position?.moduleId ?? null,
  )
  const lessonConcepts = new Set(position?.lesson.concepts ?? [])

  const regions: MapRegion[] = backbone.modules.map((m, i) => ({
    id: m.id,
    number: m.number,
    title: m.title,
    boss: m.boss.title,
    mastery: Math.round(byModule.get(m.id) ?? 0),
    ...statuses[i],
    concepts: m.concepts.map((c) => {
      const cm = masteryOf(mastery, c.id)
      return {
        id: c.id,
        title: c.title,
        mastery: cm.mastery,
        state: cm.state,
        current: position?.moduleId === m.id && lessonConcepts.has(c.id),
      }
    }),
    side: (planned.get(m.id)?.lessons ?? []).flatMap((l) =>
      l.kind === "core" ? [] : [{ id: l.id, title: l.title, kind: l.kind }],
    ),
  }))

  return (
    <main className="r-map-page">
      <SkillMap track={backbone.track} regions={regions} />
      <Link href="/rustly" className="r-kicker self-start hover:underline">
        ← Course
      </Link>
    </main>
  )
}
