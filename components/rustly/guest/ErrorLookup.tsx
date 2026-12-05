import { Markdown } from "@/components/rustly/MessageView"
import { lookupForGuest } from "@/lib/rustly/guest"

export default function ErrorLookup({ code }: { code?: string }) {
  const result = lookupForGuest(code)
  return (
    <section id="lookup" className="flex scroll-mt-6 flex-col gap-3">
      <h2 className="r-label">Look up a compiler error</h2>
      <form method="get" action="/rustly#lookup" className="flex gap-2">
        <input
          name="code"
          defaultValue={code?.slice(0, 10) ?? ""}
          placeholder="E0382"
          maxLength={10}
          autoComplete="off"
          aria-label="Error code"
          className="r-mono flex-1 border border-[var(--r-rule)] bg-transparent px-3 py-2"
        />
        <button type="submit" className="r-btn">
          Look up
        </button>
      </form>
      {result && ("explanation" in result ? (
        <div>
          <p className="r-label mb-2">{result.code}</p>
          <Markdown text={result.explanation} />
        </div>
      ) : (
        <p role="status">No explanation found for that code.</p>
      ))}
    </section>
  )
}
