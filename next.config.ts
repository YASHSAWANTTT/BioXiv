import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // pdf-parse is a CommonJS package with a lazy debug harness that reads a
  // test file at module load; keep it external to the server bundle so it
  // resolves normally at runtime instead of being traced by the bundler.
  serverExternalPackages: ["pdf-parse"],
};

export default nextConfig;
