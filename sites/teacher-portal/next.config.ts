import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  outputFileTracingIncludes: { "/mcp": ["./mcp-ui/paper-review.html"] },
};

export default nextConfig;
