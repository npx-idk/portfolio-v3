/** What a server action shows for any error that isn't a known, user-facing one. */
export const GENERIC_SAVE_ERROR = "Couldn't save that. Try again."

/** An error whose message is written for the learner and safe to show them. */
export class UserFacingError extends Error {
  override name = "UserFacingError"
}

/**
 * The message to return from a server action: a UserFacingError's own
 * message, otherwise the generic one, with the real error logged on the server.
 */
export function actionError(e: unknown, where: string): string {
  if (e instanceof UserFacingError) return e.message
  console.error(`rustly: ${where} failed`, e)
  return GENERIC_SAVE_ERROR
}
