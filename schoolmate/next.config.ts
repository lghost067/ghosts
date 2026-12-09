import type { NextConfig } from "next";

// Optional sub-path when hosting the static export somewhere like GitHub Pages
// (e.g. NEXT_PUBLIC_BASE_PATH=/ghosts/schoolmate npm run build).
const basePath = process.env.NEXT_PUBLIC_BASE_PATH || "";

const nextConfig: NextConfig = {
  // Everything lives in the browser (localStorage), so the app exports to plain static files.
  output: "export",
  trailingSlash: true,
  basePath,
  images: { unoptimized: true },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
