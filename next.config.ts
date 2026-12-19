import type { NextConfig } from "next";
import { initOpenNextCloudflareForDev } from "@opennextjs/cloudflare";

const nextConfig: NextConfig = {};

export default nextConfig;

// Lets `next dev` see Cloudflare bindings; no-op in production builds.
initOpenNextCloudflareForDev();
