import type { NextConfig } from "next";

const API_URL = process.env.API_URL ?? "http://127.0.0.1:8890";

const securityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), interest-cohort=()" },
  {
    key: "Content-Security-Policy",
    value: [
      "default-src 'self'",
      "img-src 'self' data: blob:",
      "frame-src 'self' blob:",
      "object-src 'none'",
      "font-src 'self'",
      // Next.js benötigt Inline-Skripte für die Hydration
      "script-src 'self' 'unsafe-inline'" + (process.env.NODE_ENV === "development" ? " 'unsafe-eval'" : ""),
      "style-src 'self' 'unsafe-inline'",
      "connect-src 'self'",
      "frame-ancestors 'none'",
      "base-uri 'self'",
      "form-action 'self'",
    ].join("; "),
  },
];

const nextConfig: NextConfig = {
  output: "standalone",
  poweredByHeader: false,
  devIndicators: false,
  // Keine serverseitige Bildoptimierung nötig (kleinere Angriffsfläche)
  images: { unoptimized: true },
  async rewrites() {
    // Lokal leitet Next.js /api an die API weiter; in Produktion übernimmt das der Reverse-Proxy.
    return [{ source: "/api/:path*", destination: `${API_URL}/api/:path*` }];
  },
  async headers() {
    // Der Website-Chat (/widget/…) darf eingebettet werden; die API prüft die erlaubten Websites je Widget.
    const embeddable = securityHeaders
      .filter((h) => h.key !== "X-Frame-Options")
      .map((h) =>
        h.key === "Content-Security-Policy"
          ? { ...h, value: h.value.replace("frame-ancestors 'none'", "frame-ancestors *") }
          : h,
      );
    return [
      { source: "/((?!widget/).*)", headers: securityHeaders },
      { source: "/widget/:path*", headers: embeddable },
    ];
  },
};

export default nextConfig;
