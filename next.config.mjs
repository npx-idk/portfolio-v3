/** @type {import('next').NextConfig} */
const nextConfig = {
  // Rustly reads these from process.cwd() at runtime (backbone, error index,
  // book chunks, PGlite migrations), so ship them with its functions.
  outputFileTracingIncludes: {
    "/api/rustly/**": ["./rustly/**", "./drizzle/**"],
    "/rustly/**": ["./rustly/**", "./drizzle/**"],
  },
}

export default nextConfig
