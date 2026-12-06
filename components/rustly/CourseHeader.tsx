import Link from "next/link"

/** The dashboard's course header: the track, and links to the map, plan history and settings. Wraps at phone width. */
export default function CourseHeader({ track, version }: { track: string; version: number }) {
  return (
    <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
      <h2 className="r-label">Course · {track}</h2>
      <span className="flex flex-wrap gap-x-4 gap-y-1">
        <Link href="/rustly/map" className="r-label hover:underline">
          Skill map
        </Link>
        <Link href="/rustly/plan" className="r-label hover:underline">
          Plan v{version} · Plan history
        </Link>
        <Link href="/rustly/settings" className="r-label hover:underline">
          Settings
        </Link>
      </span>
    </div>
  )
}
