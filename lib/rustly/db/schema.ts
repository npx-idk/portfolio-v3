import {
  boolean,
  date,
  index,
  integer,
  jsonb,
  numeric,
  pgTable,
  text,
  timestamp,
  unique,
} from "drizzle-orm/pg-core"

const createdAt = () =>
  timestamp("created_at", { withTimezone: true }).notNull().defaultNow()

const userId = () =>
  text("user_id")
    .notNull()
    .references(() => user.id, { onDelete: "cascade" })

// --- Better Auth core tables (hand-written; Task 3 checked them against the
// drizzle adapter's schema check and `@better-auth/cli generate` output) ---

const updatedAt = () =>
  timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date())

export const user = pgTable("user", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  emailVerified: boolean("email_verified").notNull().default(false),
  image: text("image"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: updatedAt(),
})

export const session = pgTable(
  "session",
  {
    id: text("id").primaryKey(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    token: text("token").notNull().unique(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: updatedAt(),
    ipAddress: text("ip_address"),
    userAgent: text("user_agent"),
    userId: userId(),
  },
  (t) => [index("session_user_id_idx").on(t.userId)],
)

export const account = pgTable(
  "account",
  {
    id: text("id").primaryKey(),
    accountId: text("account_id").notNull(),
    providerId: text("provider_id").notNull(),
    userId: userId(),
    accessToken: text("access_token"),
    refreshToken: text("refresh_token"),
    idToken: text("id_token"),
    accessTokenExpiresAt: timestamp("access_token_expires_at", { withTimezone: true }),
    refreshTokenExpiresAt: timestamp("refresh_token_expires_at", { withTimezone: true }),
    scope: text("scope"),
    password: text("password"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: updatedAt(),
  },
  (t) => [index("account_user_id_idx").on(t.userId)],
)

export const verification = pgTable(
  "verification",
  {
    id: text("id").primaryKey(),
    identifier: text("identifier").notNull(),
    value: text("value").notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: updatedAt(),
  },
  (t) => [index("verification_identifier_idx").on(t.identifier)],
)

// --- Rustly tables ---

export const planVersion = pgTable(
  "plan_version",
  {
    id: text("id").primaryKey(),
    userId: userId(),
    version: integer("version").notNull(),
    plan: jsonb("plan").notNull(),
    reason: text("reason"),
    createdAt: createdAt(),
  },
  (t) => [unique("plan_version_user_version").on(t.userId, t.version)],
)

export const planProposal = pgTable(
  "plan_proposal",
  {
    id: text("id").primaryKey(),
    userId: userId(),
    kind: text("kind").notNull(),
    payload: jsonb("payload").notNull(),
    reason: text("reason"),
    trigger: text("trigger"),
    status: text("status").notNull().default("pending"),
    createdAt: createdAt(),
  },
  // recentlyDeclined looks up a user's declined proposals.
  (t) => [index("plan_proposal_user_status_idx").on(t.userId, t.status)],
)

export const lessonProgress = pgTable(
  "lesson_progress",
  {
    id: text("id").primaryKey(),
    userId: userId(),
    lessonId: text("lesson_id").notNull(),
    status: text("status", { enum: ["active", "done"] }).notNull(),
    completedAt: timestamp("completed_at", { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [unique("lesson_progress_user_lesson").on(t.userId, t.lessonId)],
)

export const attempt = pgTable("attempt", {
  id: text("id").primaryKey(),
  userId: userId(),
  lessonId: text("lesson_id"),
  source: text("source", { enum: ["paste", "cli"] }).notNull().default("paste"),
  status: text("status", { enum: ["pass", "fail", "compile_error"] }).notNull(),
  summary: jsonb("summary"),
  raw: text("raw"),
  createdAt: createdAt(),
})

export const learnerNote = pgTable("learner_note", {
  id: text("id").primaryKey(),
  userId: userId(),
  text: text("text").notNull(),
  createdAt: createdAt(),
})

export const chatThread = pgTable(
  "chat_thread",
  {
    id: text("id").primaryKey(),
    userId: userId(),
    moduleId: text("module_id").notNull(),
    createdAt: createdAt(),
  },
  (t) => [unique("chat_thread_user_module").on(t.userId, t.moduleId)],
)

export const chatMessage = pgTable(
  "chat_message",
  {
    id: text("id").primaryKey(),
    userId: userId(),
    threadId: text("thread_id")
      .notNull()
      .references(() => chatThread.id, { onDelete: "cascade" }),
    // The UIMessage's own id; unique within a thread so saves can upsert.
    messageId: text("message_id").notNull(),
    message: jsonb("message").notNull(), // UIMessage
    position: integer("position").notNull(),
    createdAt: createdAt(),
  },
  (t) => [unique("chat_message_thread_message").on(t.threadId, t.messageId)],
)

export const spendEvent = pgTable("spend_event", {
  id: text("id").primaryKey(),
  userId: userId(),
  usd: numeric("usd", { precision: 10, scale: 6 }).notNull(),
  model: text("model").notNull(),
  day: date("day").notNull(),
  createdAt: createdAt(),
})

export const settings = pgTable("settings", {
  userId: text("user_id")
    .primaryKey()
    .references(() => user.id, { onDelete: "cascade" }),
  dailyCapUsd: numeric("daily_cap_usd"),
  // Sessions per week the learner aims for; null means the default (5).
  weeklyGoal: integer("weekly_goal"),
  createdAt: createdAt(),
})

export const exercise = pgTable(
  "exercise",
  {
    id: text("id").primaryKey(),
    userId: userId(),
    lessonId: text("lesson_id"),
    // The chat thread's module it was created in; a boss pays once per module.
    moduleId: text("module_id"),
    slug: text("slug").notNull(),
    title: text("title").notNull(),
    kind: text("kind", { enum: ["fix", "implement", "predict", "refactor", "boss"] }).notNull(),
    // Per user, from 1: the folder name's prefix. Not unique (two saves can race).
    number: integer("number").notNull(),
    files: jsonb("files").$type<Record<string, string>>().notNull(),
    // Never sent to the browser or the chat history.
    solution: text("solution").notNull(),
    hints: jsonb("hints").$type<string[]>().notNull(),
    verification: text("verification", { enum: ["verified", "unverified"] }).notNull(),
    createdAt: createdAt(),
  },
  (t) => [index("exercise_user_created_idx").on(t.userId, t.createdAt)],
)

// One row per revealed hint level. The unique index makes a repeated reveal
// of the same level a no-op, so parallel calls can never skip a level.
export const hintEvent = pgTable(
  "hint_event",
  {
    id: text("id").primaryKey(),
    userId: userId(),
    exerciseId: text("exercise_id")
      .notNull()
      .references(() => exercise.id, { onDelete: "cascade" }),
    level: integer("level").notNull(),
    createdAt: createdAt(),
  },
  (t) => [unique("hint_event_exercise_level_unique").on(t.exerciseId, t.level)],
)

// XP from results. ref names what earned it ("exercise:<id>", "boss:<id>",
// "check:<lessonId>:<n>"); the unique index awards each ref once per user.
export const xpEvent = pgTable(
  "xp_event",
  {
    id: text("id").primaryKey(),
    userId: userId(),
    amount: integer("amount").notNull(),
    reason: text("reason").notNull(),
    ref: text("ref").notNull(),
    // How an exercise or boss was passed, for mastery weights: "first-try",
    // "passed", "final-hint" or "solution-shown". Null for checks and for rows
    // written before it existed (mastery then reads the amount).
    detail: text("detail", { enum: ["first-try", "passed", "final-hint", "solution-shown", "passed-after-solution"] }),
    createdAt: createdAt(),
  },
  (t) => [unique("xp_event_user_ref_unique").on(t.userId, t.ref)],
)

// One row per review answer. At most one row per concept per UTC day is
// counted (counted = true); later ones are stored but don't move mastery.
export const reviewEvent = pgTable(
  "review_event",
  {
    id: text("id").primaryKey(),
    userId: userId(),
    conceptId: text("concept_id").notNull(),
    correct: boolean("correct").notNull(),
    counted: boolean("counted").notNull(),
    createdAt: createdAt(),
  },
  (t) => [index("review_event_user_concept_idx").on(t.userId, t.conceptId)],
)

// One row per code review. Only the counts are kept: the learner's code is
// never stored. exercise_id, when set, is one of the user's own exercises.
export const codeReview = pgTable(
  "code_review",
  {
    id: text("id").primaryKey(),
    userId: userId(),
    exerciseId: text("exercise_id").references(() => exercise.id, { onDelete: "set null" }),
    clones: integer("clones").notNull(),
    unwraps: integer("unwraps").notNull(),
    lines: integer("lines").notNull(),
    createdAt: createdAt(),
  },
  (t) => [index("code_review_user_created_idx").on(t.userId, t.createdAt)],
)

// Personal tokens for the rf CLI. Only the SHA-256 hash of a token is kept:
// the token itself is shown once, when it is created.
export const cliToken = pgTable(
  "cli_token",
  {
    id: text("id").primaryKey(),
    userId: userId(),
    name: text("name").notNull(),
    tokenHash: text("token_hash").notNull().unique(),
    createdAt: createdAt(),
    lastUsedAt: timestamp("last_used_at", { withTimezone: true }),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
  },
  (t) => [index("cli_token_user_idx").on(t.userId)],
)
