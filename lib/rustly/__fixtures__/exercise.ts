import type { ExerciseInput } from "../exercises"

/** The hidden solution in fixtures: tests assert it never leaves the server. */
export const SECRET_SOLUTION = "pub fn add(a: i32, b: i32) -> i32 {\n    a + b // SECRET-SOLUTION-7f3a\n}\n"

export function exerciseInput(extra: Partial<ExerciseInput> = {}): ExerciseInput {
  return {
    lessonId: "ownership-1",
    slug: "ownership-moves",
    title: "Moves",
    kind: "implement",
    readme: "# Moves\n\nMake the tests pass.",
    starter: "pub fn add(a: i32, b: i32) -> i32 {\n    todo!()\n}\n",
    tests: "use exercise::*;\n\n#[test]\nfn adds() {\n    assert_eq!(add(2, 2), 4);\n}\n",
    hints: ["Think about +", "Return the sum of both", "a + b"],
    solution: SECRET_SOLUTION,
    ...extra,
  }
}
