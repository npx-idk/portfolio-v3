import { createHmac } from "node:crypto"
import { unzipSync, strFromU8 } from "fflate"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { createTestDb } from "./db/client"
import { user } from "./db/schema"
import {
  buildFiles,
  EXERCISE_FILES,
  getExercise,
  recentExercises,
  saveExercise,
  shellCommand,
  signDownload,
  verifyDownload,
  zipExercise,
} from "./exercises"
import { exerciseInput } from "./__fixtures__/exercise"

describe("buildFiles", () => {
  it("builds the four files with an exact Cargo.toml", () => {
    const files = buildFiles(exerciseInput())
    expect(Object.keys(files).sort()).toEqual([...EXERCISE_FILES].sort())
    expect(files["Cargo.toml"]).toBe('[package]\nname = "exercise"\nversion = "0.1.0"\nedition = "2021"\n\n[dependencies]\n')
    expect(files["README.md"]).toBe(exerciseInput().readme)
    expect(files["src/lib.rs"]).toBe(exerciseInput().starter)
    expect(files["tests/check.rs"]).toBe(exerciseInput().tests)
  })
})

describe("zipExercise", () => {
  it("puts the four files under the exercise folder", () => {
    const files = buildFiles(exerciseInput())
    const unzipped = unzipSync(zipExercise("04-ownership-moves", files))
    expect(Object.keys(unzipped).sort()).toEqual(EXERCISE_FILES.map((f) => `04-ownership-moves/${f}`).sort())
    expect(strFromU8(unzipped["04-ownership-moves/src/lib.rs"])).toBe(files["src/lib.rs"])
  })
})

describe("shellCommand", () => {
  it("makes the folder, downloads, unzips and removes the zip", () => {
    expect(shellCommand("04-ownership-moves", "https://x.test/d?t=abc")).toBe(
      "mkdir -p ~/rustly/exercises/04-ownership-moves && cd ~/rustly/exercises/04-ownership-moves && curl -fsSL 'https://x.test/d?t=abc' -o ex.zip && unzip -oq ex.zip && rm ex.zip",
    )
  })
})

describe("signDownload / verifyDownload", () => {
  beforeEach(() => vi.stubEnv("BETTER_AUTH_SECRET", "test-secret-test-secret-test-secret"))
  afterEach(() => vi.unstubAllEnvs())

  const now = 1_800_000_000_000

  it("round-trips", () => {
    const token = signDownload("ex1", "u1", now)
    expect(verifyDownload("ex1", token, now + 1000)).toEqual({ userId: "u1" })
  })

  it("rejects a tampered token", () => {
    const token = signDownload("ex1", "u1", now)
    const [payload, sig] = token.split(".")
    const flipped = sig.slice(0, -1) + (sig.endsWith("A") ? "B" : "A")
    expect(verifyDownload("ex1", `${payload}.${flipped}`, now)).toBeNull()
    const otherUser = Buffer.from(JSON.stringify({ id: "ex1", u: "u2", exp: now + 3_600_000 })).toString("base64url")
    expect(verifyDownload("ex1", `${otherUser}.${sig}`, now)).toBeNull()
    expect(verifyDownload("ex1", "garbage", now)).toBeNull()
    expect(verifyDownload("ex1", "", now)).toBeNull()
  })

  it("rejects a token for another exercise", () => {
    expect(verifyDownload("ex2", signDownload("ex1", "u1", now), now)).toBeNull()
  })

  it("expires after an hour", () => {
    const token = signDownload("ex1", "u1", now)
    expect(verifyDownload("ex1", token, now + 3_600_000 - 1)).toEqual({ userId: "u1" })
    expect(verifyDownload("ex1", token, now + 3_600_001)).toBeNull()
  })

  it("signs with a key derived from the secret, not the secret itself", () => {
    const token = signDownload("ex1", "u1", now)
    const [payload, sig] = token.split(".")
    const secret = "test-secret-test-secret-test-secret"
    const key = createHmac("sha256", secret).update("rustly-exercise-download").digest()
    expect(sig).toBe(createHmac("sha256", key).update(payload).digest("base64url"))
    expect(sig).not.toBe(createHmac("sha256", secret).update(payload).digest("base64url"))
  })

  it("throws without BETTER_AUTH_SECRET", () => {
    vi.stubEnv("BETTER_AUTH_SECRET", "")
    expect(() => signDownload("ex1", "u1", now)).toThrow()
    expect(() => verifyDownload("ex1", "a.b", now)).toThrow()
  })
})

describe("saveExercise / getExercise", () => {
  it("numbers each user's exercises from 1 and builds the folder name", async () => {
    const db = await createTestDb()
    await db.insert(user).values([
      { id: "u1", name: "U", email: "u@example.com" },
      { id: "u2", name: "V", email: "v@example.com" },
    ])
    const first = await saveExercise(db, "u1", exerciseInput(), "verified")
    const second = await saveExercise(db, "u1", exerciseInput({ slug: "borrow-it" }), "unverified")
    const other = await saveExercise(db, "u2", exerciseInput(), "verified")
    expect(first).toMatchObject({ number: 1, dir: "01-ownership-moves" })
    expect(second).toMatchObject({ number: 2, dir: "02-borrow-it" })
    expect(other).toMatchObject({ number: 1 })

    const row = await getExercise(db, "u1", first.id)
    expect(row).toMatchObject({
      id: first.id,
      userId: "u1",
      lessonId: "ownership-1",
      slug: "ownership-moves",
      kind: "implement",
      number: 1,
      verification: "verified",
      solution: exerciseInput().solution,
      hints: exerciseInput().hints,
      files: buildFiles(exerciseInput()),
    })
    expect(await getExercise(db, "u2", first.id)).toBeNull()
    expect(await getExercise(db, "u1", "nope")).toBeNull()
  })
})

describe("recentExercises", () => {
  it("returns the user's newest exercises first, limited, without the solution", async () => {
    const db = await createTestDb()
    await db.insert(user).values([
      { id: "u1", name: "U", email: "u@example.com" },
      { id: "u2", name: "V", email: "v@example.com" },
    ])
    for (const slug of ["a", "b", "c"]) await saveExercise(db, "u1", exerciseInput({ slug }), "verified")
    await saveExercise(db, "u2", exerciseInput({ slug: "z" }), "verified")
    const rows = await recentExercises(db, "u1", 2)
    expect(rows.map((r) => r.number)).toEqual([3, 2])
    expect(rows[0]).toMatchObject({ title: exerciseInput().title, verification: "verified" })
    expect(Object.keys(rows[0]).sort()).toEqual(["id", "kind", "number", "title", "verification"])
  })
})
