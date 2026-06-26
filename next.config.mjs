/** @type {import('next').NextConfig} */
const nextConfig = {
  // Pin the workspace root (a stray lockfile sits in the parent Desktop dir).
  outputFileTracingRoot: import.meta.dirname,
  // better-sqlite3 is a native module — keep it out of the server bundle.
  serverExternalPackages: ["better-sqlite3"],
  // We lint via the editor / a separate step, not as a build gate.
  eslint: { ignoreDuringBuilds: true },
};

export default nextConfig;
