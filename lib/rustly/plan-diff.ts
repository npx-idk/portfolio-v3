// Pure plan diffing, safe to import from client components (no db, no node).
import type { Lesson, Plan, PlanModule } from "./plan"

export type PlanDiffItem =
  | { kind: "added"; moduleId: string; lesson: Lesson }
  | { kind: "removed"; moduleId: string; lesson: Lesson }
  /** Lesson ids, in order, before and after. */
  | { kind: "reordered"; moduleId: string; before: string[]; after: string[] }
  /** A lesson kept its id but its title, goal, concepts, exercise, minutes or kind changed. */
  | { kind: "changed"; moduleId: string; before: Lesson; after: Lesson }
  /** An outline module planned into lessons. */
  | { kind: "expanded"; moduleId: string; lessons: Lesson[] }

function sameLesson(a: Lesson, b: Lesson): boolean {
  const fields = (l: Lesson) => [l.id, l.title, l.goal, l.concepts, l.exercise, l.minutes, l.kind]
  return JSON.stringify(fields(a)) === JSON.stringify(fields(b))
}

const lessonsOf = (m: PlanModule | undefined) => (m?.detail === "lessons" ? m.lessons : [])

/**
 * What changed from `before` to `after`, module by module in `after`'s order
 * (modules only in `before` last). Outline text edits are not diff items.
 */
export function diffPlans(before: Plan, after: Plan): PlanDiffItem[] {
  const items: PlanDiffItem[] = []
  const beforeById = new Map(before.modules.map((m) => [m.moduleId, m]))
  const afterIds = new Set(after.modules.map((m) => m.moduleId))

  for (const am of after.modules) {
    const bm = beforeById.get(am.moduleId)
    const moduleId = am.moduleId
    const was = lessonsOf(bm)
    const now = lessonsOf(am)
    if (bm?.detail !== "lessons" && am.detail === "lessons") {
      if (now.length > 0) items.push({ kind: "expanded", moduleId, lessons: now })
      continue
    }
    const nowById = new Map(now.map((l) => [l.id, l]))
    const wasById = new Map(was.map((l) => [l.id, l]))
    for (const l of was) if (!nowById.has(l.id)) items.push({ kind: "removed", moduleId, lesson: l })
    for (const l of now) {
      const old = wasById.get(l.id)
      if (!old) items.push({ kind: "added", moduleId, lesson: l })
      else if (!sameLesson(old, l)) items.push({ kind: "changed", moduleId, before: old, after: l })
    }
    const keptBefore = was.filter((l) => nowById.has(l.id)).map((l) => l.id)
    const keptAfter = now.filter((l) => wasById.has(l.id)).map((l) => l.id)
    if (keptBefore.join("\n") !== keptAfter.join("\n")) {
      items.push({ kind: "reordered", moduleId, before: was.map((l) => l.id), after: now.map((l) => l.id) })
    }
  }
  for (const bm of before.modules) {
    if (afterIds.has(bm.moduleId)) continue
    for (const l of lessonsOf(bm)) items.push({ kind: "removed", moduleId: bm.moduleId, lesson: l })
  }
  return items
}

function itemKey(item: PlanDiffItem): string {
  switch (item.kind) {
    case "added":
    case "removed":
      return `${item.kind}:${item.moduleId}:${item.lesson.id}`
    case "changed":
      return `changed:${item.moduleId}:${item.after.id}`
    case "reordered":
      return `reordered:${item.moduleId}:${item.after.join(">")}`
    case "expanded":
      return `expanded:${item.moduleId}`
  }
}

/** A stable key for "the same change": the sorted kind:moduleId:lessonId list. */
export function changeKey(diff: PlanDiffItem[]): string {
  return diff.map(itemKey).sort().join("|")
}
