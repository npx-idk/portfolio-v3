/** @type {import('next').NextConfig} */
const nextConfig = {
  // PGlite's Emscripten build has a bare require("ws") that the bundler can't
  // resolve; load it from node_modules at runtime instead of bundling it.
  serverExternalPackages: ["@electric-sql/pglite"],
  // Rustly reads these from process.cwd() at runtime (backbone, error index,
  // book chunks, PGlite migrations), so ship them with its functions.
  outputFileTracingIncludes: {
    "/api/rustly/**": ["./rustly/**", "./drizzle/**"],
    "/rustly/**": ["./rustly/**", "./drizzle/**"],
  },
}

export default nextConfig
