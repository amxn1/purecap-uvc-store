export function siteUrl() {
  return new URL(process.env.NEXT_PUBLIC_SITE_URL?.trim() || "https://purecap.cv").origin;
}

function withApiSuffix(base: string) {
  const clean = base.trim().replace(/\/+$/, "");
  return clean.endsWith("/api") ? clean : clean + "/api";
}

export function apiBaseUrl() {
  const publicBase = process.env.NEXT_PUBLIC_API_BASE_URL?.trim() || "/api";
  if (typeof window !== "undefined") return withApiSuffix(publicBase);
  const binding = process.env.BACKEND_API_URL?.trim();
  if (binding) return withApiSuffix(binding);
  if (/^https?:\/\//i.test(publicBase)) return withApiSuffix(publicBase);
  const origin = process.env.NEXT_PUBLIC_SITE_URL?.trim() ? siteUrl() : "http://localhost:5000";
  return withApiSuffix(new URL(publicBase, origin).href);
}
