import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  poweredByHeader: false,
  outputFileTracingIncludes: {
    "/api/admin/backups/schema": ["./supabase/migrations/**/*.sql"],
  },
};

export default nextConfig;
