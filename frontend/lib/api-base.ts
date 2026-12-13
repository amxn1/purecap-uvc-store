function withApiSuffix(baseUrl: string) {
  const clean = baseUrl.replace(/\/$/, "");
  return clean.endsWith("/api") ? clean : `${clean}/api`;
}

export function apiBaseUrl() {
  const publicBase = process.env.NEXT_PUBLIC_API_BASE_URL;
  if (typeof window !== "undefined") return publicBase?.replace(/\/$/, "") || "/api";
  if (process.env.BACKEND_API_URL) return withApiSuffix(process.env.BACKEND_API_URL);
  if (publicBase && /^https?:\/\//i.test(publicBase)) return publicBase.replace(/\/$/, "");
  const internal = process.env.NEXT_PUBLIC_SITE_URL;
  if (internal) return withApiSuffix(internal);
  return "http://localhost:5000/api";
}
