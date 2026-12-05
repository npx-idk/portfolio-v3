import Link from "next/link"

export default function TutorSignInCard() {
  return (
    <section className="r-card flex flex-col items-start gap-3 p-5">
      <h2 className="r-display text-2xl">The tutor is for signed-in learners.</h2>
      <p className="r-muted text-sm">Sign-in is invite-only for now.</p>
      <Link href="/rustly/signin" className="r-btn">
        Sign in with GitHub
      </Link>
    </section>
  )
}
