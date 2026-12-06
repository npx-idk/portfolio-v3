import Link from "next/link"
import { plural } from "./format"

type Props =
  | { done?: false; minutes: number; title: string; exercise: string; href: string; reviewCount: number }
  | { done: true; href: string; reviewCount: number }

function ReviewLink({ href, count }: { href: string; count: number }) {
  if (count <= 0) return null
  return (
    <Link href={`${href}?review=1`} className="r-nextup-review">
      or review {count} fading {plural(count, "concept")}
    </Link>
  )
}

/** The dark "Next up" card: the current lesson, its route, and the way back to the tutor. */
export default function NextUpCard(props: Props) {
  if (props.done) {
    return (
      <section className="r-nextup" aria-label="Next up">
        <p className="r-kicker">Next up</p>
        <h2 className="r-display r-nextup-title">Every planned lesson is done</h2>
        <p className="r-nextup-body">Nice work. Ask the tutor to plan what comes next.</p>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
          <Link href={props.href} className="r-btn-inverse">
            Talk to the tutor →
          </Link>
          <ReviewLink href={props.href} count={props.reviewCount} />
        </div>
      </section>
    )
  }
  return (
    <section className="r-nextup" aria-label="Next up">
      <p className="r-kicker">Next up · ~{props.minutes} min</p>
      <h2 className="r-display r-nextup-title">{props.title}</h2>
      <p className="r-nextup-body">Teach → check question → exercise: {props.exercise}</p>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
        <Link href={props.href} className="r-btn-inverse">
          Resume with the tutor →
        </Link>
        <ReviewLink href={props.href} count={props.reviewCount} />
      </div>
    </section>
  )
}
