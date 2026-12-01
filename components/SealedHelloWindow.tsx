export default function SealedHelloWindow() {
  return (
    <div className="h-full w-full">
      <iframe
        src="/sealed-hello.html"
        title="Sealed Hello: write a letter, seal it, open it"
        allow="autoplay; fullscreen; clipboard-write; web-share"
        className="h-full w-full"
        style={{ border: "none", display: "block" }}
      />
    </div>
  )
}
