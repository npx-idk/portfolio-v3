import { readFileSync } from "node:fs"
import path from "node:path"
import { parse } from "yaml"
import { z } from "zod"

const conceptSchema = z.object({ id: z.string().min(1), title: z.string().min(1) })

const moduleSchema = z.object({
  id: z.string().min(1),
  number: z.number().int().positive(),
  title: z.string().min(1),
  prerequisites: z.array(z.string()),
  concepts: z.array(conceptSchema).min(1),
  boss: z.object({ title: z.string().min(1), brief: z.string().min(1) }),
})

const backboneSchema = z.object({
  track: z.string().min(1),
  modules: z.array(moduleSchema).min(1),
})

export type Concept = z.infer<typeof conceptSchema>
export type Module = z.infer<typeof moduleSchema>
export type Backbone = z.infer<typeof backboneSchema>

export function parseBackbone(yamlText: string): Backbone {
  const result = backboneSchema.safeParse(parse(yamlText))
  if (!result.success) {
    const problems = result.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`)
    throw new Error(`Invalid backbone:\n${problems.join("\n")}`)
  }
  const backbone = result.data
  const problems: string[] = []
  const position = new Map<string, number>()
  backbone.modules.forEach((m, i) => {
    if (position.has(m.id)) problems.push(`duplicate module id "${m.id}"`)
    position.set(m.id, i)
  })
  const seenConcepts = new Set<string>()
  backbone.modules.forEach((m, i) => {
    if (m.number !== i + 1) problems.push(`module "${m.id}" has number ${m.number}, expected ${i + 1}`)
    for (const pre of m.prerequisites) {
      const at = position.get(pre)
      if (at === undefined) problems.push(`module "${m.id}" has unknown prerequisite "${pre}"`)
      else if (at >= i) problems.push(`module "${m.id}" lists "${pre}" as a prerequisite, but "${m.id}" must come after "${pre}"`)
    }
    for (const c of m.concepts) {
      if (seenConcepts.has(c.id)) problems.push(`duplicate concept id "${c.id}"`)
      seenConcepts.add(c.id)
    }
  })
  if (problems.length) throw new Error(`Invalid backbone:\n${problems.join("\n")}`)
  return backbone
}

let cached: Backbone | undefined

export function loadBackbone(): Backbone {
  cached ??= parseBackbone(readFileSync(path.join(process.cwd(), "rustly", "backbone.yaml"), "utf8"))
  return cached
}
