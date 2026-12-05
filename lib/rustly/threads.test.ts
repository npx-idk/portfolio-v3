import { describe, expect, it } from "vitest"
import type { UIMessage } from "ai"
import { createTestDb } from "./db/client"
import { user } from "./db/schema"
import { getOrCreateThread, loadMessages, saveMessages, saveReply } from "./store"

async function setup() {
  const db = await createTestDb()
  await db.insert(user).values([
    { id: "a", name: "A", email: "a@example.com" },
    { id: "b", name: "B", email: "b@example.com" },
  ])
  return db
}

const text = (id: string, role: "user" | "assistant", t: string): UIMessage => ({
  id,
  role,
  parts: [{ type: "text", text: t }],
})

function toolMsg(state: string): UIMessage {
  return {
    id: "m3",
    role: "assistant",
    parts: [
      { type: "tool-proposePlan", toolCallId: "c1", state, input: { x: 1 } },
    ],
  } as unknown as UIMessage
}

describe("chat threads", () => {
  it("returns the same thread for the same user and module, even concurrently", async () => {
    const db = await setup()
    const [x, y] = await Promise.all([
      getOrCreateThread(db, "a", "m1"),
      getOrCreateThread(db, "a", "m1"),
    ])
    expect(x.id).toBe(y.id)
    expect((await getOrCreateThread(db, "a", "m1")).id).toBe(x.id)
    expect((await getOrCreateThread(db, "a", "m2")).id).not.toBe(x.id)
  })

  it("gives another user a different thread for the same module", async () => {
    const db = await setup()
    const a = await getOrCreateThread(db, "a", "m1")
    const b = await getOrCreateThread(db, "b", "m1")
    expect(a.id).not.toBe(b.id)
  })

  it("saves and loads messages in order", async () => {
    const db = await setup()
    const t = await getOrCreateThread(db, "a", "m1")
    const msgs = [text("m1", "user", "hi"), text("m2", "assistant", "hello"), toolMsg("approval-requested")]
    await saveMessages(db, "a", t.id, msgs)
    const loaded = await loadMessages(db, "a", t.id)
    expect(loaded.map((m) => m.id)).toEqual(["m1", "m2", "m3"])
    expect(loaded).toEqual(msgs)
  })

  it("updates a changed message in place and keeps the count", async () => {
    const db = await setup()
    const t = await getOrCreateThread(db, "a", "m1")
    const base = [text("m1", "user", "hi"), text("m2", "assistant", "hello")]
    await saveMessages(db, "a", t.id, [...base, toolMsg("approval-requested")])
    await saveMessages(db, "a", t.id, [...base, toolMsg("output-available")])
    const loaded = await loadMessages(db, "a", t.id)
    expect(loaded).toHaveLength(3)
    expect(loaded.map((m) => m.id)).toEqual(["m1", "m2", "m3"])
    expect((loaded[2].parts[0] as { state: string }).state).toBe("output-available")
  })

  it("drops messages missing from a later save and keeps order", async () => {
    const db = await setup()
    const t = await getOrCreateThread(db, "a", "m1")
    await saveMessages(db, "a", t.id, [
      text("m1", "user", "hi"),
      text("m2", "assistant", "yo"),
      text("m3", "assistant", "old"),
    ])
    await saveMessages(db, "a", t.id, [text("m1", "user", "hi"), text("m3", "assistant", "new")])
    const loaded = await loadMessages(db, "a", t.id)
    expect(loaded.map((m) => m.id)).toEqual(["m1", "m3"])
    expect(loaded[1].parts[0]).toMatchObject({ text: "new" })
  })

  it("allows the same message id in different threads", async () => {
    const db = await setup()
    const t1 = await getOrCreateThread(db, "a", "m1")
    const t2 = await getOrCreateThread(db, "b", "m1")
    await saveMessages(db, "a", t1.id, [text("m1", "user", "from a")])
    await saveMessages(db, "b", t2.id, [text("m1", "user", "from b")])
    expect((await loadMessages(db, "a", t1.id))[0].parts[0]).toMatchObject({ text: "from a" })
    expect((await loadMessages(db, "b", t2.id))[0].parts[0]).toMatchObject({ text: "from b" })
  })

  it("does not let another user read or write a thread", async () => {
    const db = await setup()
    const t = await getOrCreateThread(db, "a", "m1")
    await saveMessages(db, "a", t.id, [text("m1", "user", "secret")])
    expect(await loadMessages(db, "b", t.id)).toEqual([])
    await expect(saveMessages(db, "b", t.id, [text("x", "user", "evil")])).rejects.toThrow()
    expect(await loadMessages(db, "a", t.id)).toHaveLength(1)
  })

  it("handles an empty save and duplicate ids in one save", async () => {
    const db = await setup()
    const t = await getOrCreateThread(db, "a", "m1")
    await saveMessages(db, "a", t.id, [text("z", "user", "z")])
    await saveMessages(db, "a", t.id, [])
    expect(await loadMessages(db, "a", t.id)).toEqual([])
    await saveMessages(db, "a", t.id, [text("m1", "user", "one"), text("m1", "user", "two")])
    const loaded = await loadMessages(db, "a", t.id)
    expect(loaded).toHaveLength(1)
    expect(loaded[0].parts[0]).toMatchObject({ text: "two" })
  })
})

describe("saveReply (the end-of-reply save)", () => {
  const ids = (ms: UIMessage[]) => ms.map((m) => m.id)

  it("keeps every message when a stopped reply finishes after the next message was sent", async () => {
    const db = await setup()
    const t = await getOrCreateThread(db, "a", "m1")
    const h = text("h", "assistant", "earlier")
    const u1 = text("u1", "user", "first")
    const u2 = text("u2", "user", "second")
    const a1 = text("a1", "assistant", "reply to first")
    const a2 = text("a2", "assistant", "reply to second")

    await saveMessages(db, "a", t.id, [h, u1]) // run 1 pre-save
    await saveMessages(db, "a", t.id, [h, u1, u2]) // learner stopped, sent u2: run 2 pre-save
    await saveReply(db, "a", t.id, [h, u1, a1]) // run 1 finishes on the server
    expect(ids(await loadMessages(db, "a", t.id))).toEqual(["h", "u1", "a1", "u2"])
    await saveReply(db, "a", t.id, [h, u1, u2, a2]) // run 2 finishes
    expect(ids(await loadMessages(db, "a", t.id))).toEqual(["h", "u1", "a1", "u2", "a2"])
  })

  it("updates a message it knows in place and appends a new reply", async () => {
    const db = await setup()
    const t = await getOrCreateThread(db, "a", "m1")
    await saveMessages(db, "a", t.id, [text("u1", "user", "hi"), text("a1", "assistant", "draft")])
    await saveReply(db, "a", t.id, [text("u1", "user", "hi"), text("a1", "assistant", "final"), text("a2", "assistant", "more")])
    const loaded = await loadMessages(db, "a", t.id)
    expect(ids(loaded)).toEqual(["u1", "a1", "a2"])
    expect(loaded[1].parts[0]).toMatchObject({ text: "final" })
  })

  it("does not let another user write a thread", async () => {
    const db = await setup()
    const t = await getOrCreateThread(db, "a", "m1")
    await expect(saveReply(db, "b", t.id, [text("x", "assistant", "evil")])).rejects.toThrow()
  })
})
