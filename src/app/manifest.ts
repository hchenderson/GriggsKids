import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Griggs Kids Ministry Operations",
    short_name: "Griggs Kids",
    description: "Secure children's ministry operations for families, classrooms, and volunteers.",
    start_url: "/dashboard",
    display: "standalone",
    background_color: "#F4F7F9",
    theme_color: "#15263B",
    orientation: "portrait-primary",
    categories: ["productivity", "utilities"],
    icons: [
      {
        src: "/icon.svg",
        sizes: "any",
        type: "image/svg+xml",
        purpose: "maskable"
      }
    ]
  };
}
