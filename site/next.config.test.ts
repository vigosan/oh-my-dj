import { describe, expect, it } from "vitest";
import nextConfig from "./next.config";
import { STATS_PATH } from "@/lib/i18n";

describe("stats routes", () => {
  it("names the Spanish stats page in Spanish, like the sibling sites and the rest of the Spanish site", () => {
    expect(STATS_PATH).toEqual({ en: "/en/stats", es: "/es/estadisticas" });
  });

  it("serves /es/estadisticas from the stats page, so the Spanish slug works without duplicating the page", async () => {
    expect(await nextConfig.rewrites!()).toEqual(expect.arrayContaining([{ source: "/es/estadisticas", destination: "/es/stats" }]));
  });

  it("sends the old /es/stats address to /es/estadisticas for good, so links shared before the rename keep working", async () => {
    expect(await nextConfig.redirects!()).toEqual(expect.arrayContaining([{ source: "/es/stats", destination: "/es/estadisticas", permanent: true }]));
  });
});
