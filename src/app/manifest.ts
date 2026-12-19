import type { MetadataRoute } from "next";

/**
 * Web app manifest (served at /manifest.webmanifest). Lets phones offer
 * "Install app". Icons live in public/icons. start_url "/" is sent to the
 * visitor's language by src/proxy.ts.
 */
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "Masla-e-Karachi",
    short_name: "Masla-e-Karachi",
    description: "Anonymously report Karachi's civic problems and hold the responsible authority accountable.",
    start_url: "/",
    scope: "/",
    display: "standalone",
    orientation: "portrait",
    background_color: "#0C1010",
    theme_color: "#0C1010",
    lang: "en",
    categories: ["utilities", "news"],
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    shortcuts: [
      { name: "Report a Problem", short_name: "Report", url: "/report", icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }] },
      { name: "Track a Complaint", short_name: "Track", url: "/track", icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }] },
      { name: "Live Map", short_name: "Map", url: "/map", icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }] },
    ],
  };
}
