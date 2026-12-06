export const QUICK_REPLIES = ["I'm stuck", "explain differently", "quiz me"] as const

/**
 * The design's quick replies above the composer. Each sends its own text;
 * all are off while the tutor replies or a card waits for an answer.
 */
export default function QuickReplies({ disabled, onSend }: { disabled: boolean; onSend: (text: string) => void }) {
  return (
    <div className="r-quick" role="group" aria-label="Quick replies">
      {QUICK_REPLIES.map((text) => (
        <button key={text} type="button" className="r-quick-btn" disabled={disabled} onClick={() => onSend(text)}>
          {text}
        </button>
      ))}
    </div>
  )
}
