import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { dict, LANGS, STATS_PATH } from "@/lib/i18n";
import type { Stats as StatsData } from "@/lib/stats";
import { Page } from "./Page";
import { Stats, StatsView } from "./Stats";

afterEach(() => vi.unstubAllGlobals());

const stats: StatsData = {
  since: "2026-11-01",
  totals: { mac: 22, windows: 11, linux: 1 },
  versions: [
    { version: "0.7.0", mac: 7, windows: 9, linux: 2 },
    { version: "0.6.2", mac: 2, windows: 1, linux: 0 },
  ],
};

const text = (html: string, testid: string) => html.match(new RegExp(`data-testid="${testid}"[^>]*>([^<]*)<`))?.[1];

const view = (s: StatsData, lang: "en" | "es" = "es") => renderToStaticMarkup(<StatsView lang={lang} stats={s} />);

describe("stats page", () => {
  it("heads with today's downloads of every system", () => {
    expect(text(view(stats), "stats-total")).toBe("34");
  });

  it("shows each system apart, so a visitor sees where the plugin is used", () => {
    const html = view(stats);
    expect(text(html, "stats-mac")).toBe("22");
    expect(text(html, "stats-windows")).toBe("11");
    expect(text(html, "stats-linux")).toBe("1");
  });

  it("names what the big number counts above it, so nobody reads downloads as people or new installs", () => {
    for (const lang of LANGS) {
      const html = view(stats, lang);
      const label = text(html, "stats-total-label") ?? "";
      expect(html.indexOf('data-testid="stats-total-label"'), lang).toBeLessThan(html.indexOf('data-testid="stats-total"'));
      expect(label, lang).toMatch(lang === "es" ? /^Descargas/ : /^Downloads/);
      for (const copy of [label, dict[lang].stats.title, dict[lang].stats.lede]) expect(copy, lang).not.toMatch(/people|users|\bnew\b|install|gente|personas|usuari|nuev|instala/i);
    }
  });

  it("puts the split by system on one quiet line under the total, so the hero stays one figure", () => {
    const html = view(stats);
    const line = html.slice(html.indexOf('data-testid="stats-total"'), html.indexOf('data-testid="stats-versions"'));
    expect(line.indexOf('data-testid="stats-mac"')).toBeGreaterThan(0);
    expect(line.indexOf('data-testid="stats-windows"')).toBeGreaterThan(line.indexOf('data-testid="stats-mac"'));
    expect(line.indexOf('data-testid="stats-linux"')).toBeGreaterThan(line.indexOf('data-testid="stats-windows"'));
    expect(line.match(/<span aria-hidden="true"[^>]*>·<\/span>/g)).toHaveLength(2);
  });

  it("groups thousands, since Spanish leaves four-digit numbers ungrouped and they read as a year", () => {
    const big = { ...stats, totals: { mac: 1200, windows: 0, linux: 0 } };
    expect(text(view(big), "stats-total")).toBe("1.200");
  });

  it("lists each version newest first with its downloads per system", () => {
    const html = view(stats);
    expect(html.indexOf("0.7.0")).toBeLessThan(html.indexOf("0.6.2"));
    expect(text(html, "stats-version-windows-0.7.0")).toBe("9");
    expect(text(html, "stats-version-linux-0.7.0")).toBe("2");
  });

  it("heads each version with its total downloads and folds the systems into one column, so the table reads like the hero figure", () => {
    for (const lang of LANGS) {
      const t = dict[lang].stats;
      const html = view(stats, lang);
      const head = html.slice(html.indexOf("<thead>"), html.indexOf("</thead>"));
      expect(head.match(/<tr/g), lang).toHaveLength(1);
      expect([...head.matchAll(/<th[^>]*>([^<]*)<\/th>/g)].map((m) => m[1]), lang).toEqual([t.versionsVersion, t.versionsDownloads, t.versionsBySystem]);
    }
    expect(text(view(stats), "stats-version-downloads-0.7.0")).toBe("18");
    expect(text(view(stats), "stats-version-mac-0.7.0")).toBe("7");
  });

  it("keeps each system's number next to its name and the split readable in dark mode, so the quiet lines never break apart or vanish", () => {
    const html = view(stats);
    const pair = html.match(/<span data-testid="stats-version-windows-pair-0\.7\.0"[^>]*>(.*?)<\/span>([^<]*)<\/span>/);
    expect(pair?.[0]).toContain("whitespace-nowrap");
    expect(pair?.[1]).toMatch(/>9$/);
    expect(pair?.[2]).toBe(" Windows");
    expect(html).toMatch(/data-testid="stats-split"[^>]*dark:text-gray-400/);
  });

  it("shows no weekly figures, weekly chart or reconstruction note, since GitHub keeps no daily history and the owner shows nothing it would have to estimate", () => {
    const html = view(stats);
    for (const testid of ["stats-week", "stats-month", "stats-weekly", "stats-measured-since"]) expect(html).not.toContain(`data-testid="${testid}"`);
    expect(html).not.toContain("<svg");
  });

  it("dates the total from the first release in each language", () => {
    expect(view(stats)).toContain("1 de noviembre");
    expect(view(stats, "en")).toContain("November 1");
  });

  it("explains in each language why the version rows add up to less than the total, so the gap never reads as a mistake", () => {
    expect(view(stats, "en")).toMatch(/prereleases and versions older than the 8 listed/);
    expect(view(stats)).toMatch(/versiones de prueba y las anteriores a las 8 de la tabla/);
  });

  it("explains that the figures could not be loaded instead of showing an empty page when GitHub fails", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.stubGlobal("fetch", async () => new Response("", { status: 500 }));
    for (const lang of LANGS) {
      const html = renderToStaticMarkup(await Stats({ lang }));
      expect(html).toContain('data-testid="stats-error"');
      expect(html).toContain(dict[lang].stats.error);
    }
  });

  it("links the stats page from the footer of every page in both languages", () => {
    for (const lang of LANGS) {
      const html = renderToStaticMarkup(
        <Page lang={lang} current="home">
          {null}
        </Page>,
      );
      const footer = html.slice(html.indexOf("<footer"));
      expect(footer, lang).toContain(`href="${STATS_PATH[lang]}"`);
      expect(footer, lang).toContain(dict[lang].footer.stats);
    }
  });
});
