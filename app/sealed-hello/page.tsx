import type { Metadata } from "next"
import SealedHello from "@/components/sealed-hello/SealedHello"

export const metadata: Metadata = {
  title: "Sealed Hello",
  description: "Write a letter, put it in an envelope, seal it and send the link.",
}

export default async function SealedHelloPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  const { l } = await searchParams
  const letterId = typeof l === "string" && /^[0-9A-Za-z]{22}$/.test(l) ? l : undefined
  return <SealedHello letterId={letterId} standalone key={letterId ?? "new"} />
}
