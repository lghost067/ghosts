import type { MetadataRoute } from "next";

export const dynamic = "force-static";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Schoolmate",
    short_name: "Schoolmate",
    description: "Semester planner, deadlines and the 80% attendance skip calculator.",
    start_url: ".",
    display: "standalone",
    background_color: "#09090b",
    theme_color: "#09090b",
    icons: [{ src: "icon.svg", sizes: "any", type: "image/svg+xml" }],
  };
}
