import { isValidElement, type ReactElement, type ReactNode } from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, it } from "vitest"
import QuickReplies, { QUICK_REPLIES } from "./QuickReplies"

type Props = { children?: ReactNode; onClick?: () => void; disabled?: boolean }

/** The buttons in a hook-free element tree. */
function buttons(node: ReactNode): ReactElement<Props>[] {
  if (Array.isArray(node)) return node.flatMap(buttons)
  if (!isValidElement<Props>(node)) return []
  if (node.type === "button") return [node]
  return buttons(node.props.children)
}

describe("QuickReplies", () => {
  it("offers the design's three replies", () => {
    expect(QUICK_REPLIES).toEqual(["I'm stuck", "explain differently", "quiz me"])
    const html = renderToStaticMarkup(<QuickReplies disabled={false} onSend={() => {}} />)
    expect(html).toContain("I&#x27;m stuck")
    expect(html).toContain("explain differently")
    expect(html).toContain("quiz me")
    expect(html).not.toContain("disabled")
  })

  it("sends exactly each reply's text", () => {
    const sent: string[] = []
    for (const b of buttons(QuickReplies({ disabled: false, onSend: (t) => sent.push(t) }))) b.props.onClick?.()
    expect(sent).toEqual(["I'm stuck", "explain differently", "quiz me"])
  })

  it("disables every reply while busy or while a card is pending", () => {
    const html = renderToStaticMarkup(<QuickReplies disabled onSend={() => {}} />)
    expect(html.match(/<button[^>]*disabled=""/g)).toHaveLength(3)
  })
})
