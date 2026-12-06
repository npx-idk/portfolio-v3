import { describe, expect, it } from "vitest"
import { analyzeCode, CODE_TOO_LONG, MAX_REVIEW_CODE, saveCodeReview } from "./code-review"
import { createTestDb } from "./db/client"
import { codeReview, exercise, user } from "./db/schema"

describe("analyzeCode", () => {
  it("counts .clone() in code", () => {
    expect(analyzeCode("let y = x.clone();\nlet z = y.clone();").clones).toBe(2)
  })

  it("ignores .clone() in a line comment", () => {
    expect(analyzeCode("// x.clone()\nlet y = 1;").clones).toBe(0)
    expect(analyzeCode("let y = x; // no x.clone() here\nlet z = y.clone();").clones).toBe(1)
  })

  it("ignores .clone() in a block comment", () => {
    expect(analyzeCode("/* x.clone()\n y.unwrap() */ let a = 1;")).toMatchObject({ clones: 0, unwraps: 0 })
  })

  it("ignores .clone() inside a string literal, with escaped quotes", () => {
    expect(analyzeCode('let s = ".clone()";').clones).toBe(0)
    expect(analyzeCode('let s = "say \\".clone()\\" twice"; x.clone();').clones).toBe(1)
  })

  it("does not treat a lifetime as a char literal", () => {
    expect(analyzeCode("fn f<'a>(x: &'a String) -> String { x.clone() }").clones).toBe(1)
    expect(analyzeCode("let q = '\"'; x.clone();").clones).toBe(1)
  })

  it("counts unwraps, allowing whitespace around the dot and parens", () => {
    expect(analyzeCode("let n = s.parse::<i32>().unwrap();\nlet m = v\n  . unwrap ();").unwraps).toBe(2)
    expect(analyzeCode("x. clone ()").clones).toBe(1)
  })

  it("does not count lookalikes", () => {
    expect(analyzeCode("x.unwrap_or(0); x.cloned(); x.clone_from(&y); unwrap();")).toMatchObject({
      clones: 0,
      unwraps: 0,
    })
  })

  it("lines counts non-empty lines", () => {
    expect(analyzeCode("fn main() {\n\n    let x = 1;\n   \n}\n").lines).toBe(3)
    expect(analyzeCode("").lines).toBe(0)
  })
})

async function setup() {
  const db = await createTestDb()
  await db.insert(user).values([
    { id: "u1", name: "U", email: "u@example.com" },
    { id: "u2", name: "V", email: "v@example.com" },
  ])
  await db.insert(exercise).values({
    id: "e2",
    userId: "u2",
    moduleId: "ownership-borrowing",
    slug: "moves",
    title: "Moves",
    kind: "fix",
    number: 1,
    files: {},
    solution: "s",
    hints: [],
    verification: "verified",
  })
  return db
}

describe("saveCodeReview", () => {
  it("stores the counts but not the code", async () => {
    const db = await setup()
    const code = "fn secret_name() { let y = x.clone(); y.unwrap(); }"
    const out = await saveCodeReview(db, "u1", { code })
    expect(out).toMatchObject({ clones: 1, unwraps: 1, lines: 1 })
    const rows = await db.select().from(codeReview)
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({ id: out.id, userId: "u1", exerciseId: null, clones: 1, unwraps: 1, lines: 1 })
    expect(JSON.stringify(rows)).not.toContain("secret_name")
  })

  it("refuses another user's exercise", async () => {
    const db = await setup()
    await expect(saveCodeReview(db, "u1", { exerciseId: "e2", code: "fn f() {}" })).rejects.toThrow("Exercise not found.")
    expect(await db.select().from(codeReview)).toHaveLength(0)
    await expect(saveCodeReview(db, "u2", { exerciseId: "e2", code: "fn f() {}" })).resolves.toMatchObject({ clones: 0 })
  })

  it("refuses more than 20,000 characters", async () => {
    const db = await setup()
    await expect(saveCodeReview(db, "u1", { code: "a".repeat(MAX_REVIEW_CODE + 1) })).rejects.toThrow(CODE_TOO_LONG)
    expect(CODE_TOO_LONG).toBe("Paste at most 20,000 characters for a review.")
    await expect(saveCodeReview(db, "u1", { code: "a".repeat(MAX_REVIEW_CODE) })).resolves.toMatchObject({ lines: 1 })
  })
})
