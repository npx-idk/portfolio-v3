import type { Metadata } from "next"
import Link from "next/link"
import { Geist, Geist_Mono, Instrument_Serif } from "next/font/google"
import "./rustly.css"

// The root layout sets JetBrains Mono as --font-mono and `font-mono` on <html>.
// /rustly overrides both on its own wrapper: Geist for text, Geist Mono for
// code and labels, Instrument Serif for headings.
const display = Instrument_Serif({ subsets: ["latin"], weight: "400", variable: "--font-display" })
const mono = Geist_Mono({ subsets: ["latin"], variable: "--font-mono" })
const sans = Geist({ subsets: ["latin"], variable: "--rustly-sans" })

export const metadata: Metadata = {
  title: "Rustly",
  description: "A patient Rust tutor.",
  robots: { index: false, follow: false },
}

export default function RustlyLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className={`rustly ${display.variable} ${mono.variable} ${sans.variable}`}>
      <header className="r-topbar">
        <Link href="/rustly" className="r-wordmark">
          Rustly
        </Link>
        <span className="r-label">Rust Foundations</span>
      </header>
      {children}
    </div>
  )
}
