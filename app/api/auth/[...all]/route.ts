import { toNextJsHandler } from "better-auth/next-js"
import { getAuth } from "@/lib/rustly/auth"

export const runtime = "nodejs"

export const { GET, POST } = toNextJsHandler(async (request: Request) =>
  (await getAuth()).handler(request)
)
