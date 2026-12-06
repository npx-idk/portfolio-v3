import { APICallError, RetryError } from "ai"
import { describe, expect, it } from "vitest"
import { describeModelError } from "./errors"

const apiError = (statusCode: number, message: string) =>
  new APICallError({ message, url: "https://x", requestBodyValues: {}, statusCode, isRetryable: statusCode === 429 })

describe("describeModelError", () => {
  it("explains quota and rate limits", () => {
    expect(describeModelError(apiError(429, "You exceeded your current quota"))).toMatch(/^The AI provider's usage limit was reached: You exceeded your current quota/)
  })
  it("explains billing and access refusals", () => {
    expect(describeModelError(apiError(403, "Free tier users do not have access to this model."))).toMatch(/^The AI provider refused the request: Free tier users/)
    expect(describeModelError(apiError(401, "invalid x-api-key"))).toMatch(/^The AI provider rejected the API key/)
  })
  it("handles gateway errors, which carry a status code but aren't APICallErrors", () => {
    const e = Object.assign(new Error("Free tier users do not have access to this model."), { name: "GatewayInternalServerError", statusCode: 403 })
    expect(describeModelError(e)).toMatch(/^The AI provider refused the request: Free tier users/)
  })
  it("unwraps retry errors", () => {
    const e = new RetryError({ message: "Failed after 2 attempts", reason: "maxRetriesExceeded", errors: [apiError(429, "quota")] })
    expect(describeModelError(e)).toMatch(/usage limit was reached: quota/)
  })
  it("keeps provider text short", () => {
    expect(describeModelError(apiError(403, "x".repeat(2000))).length).toBeLessThan(400)
  })
  it("falls back to the generic message for anything else", () => {
    expect(describeModelError(new Error("db exploded with secrets"))).toBe("An error occurred.")
  })
})
