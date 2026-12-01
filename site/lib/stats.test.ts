import { afterEach, describe, expect, it, vi } from "vitest";
import { fetchStats, releaseTotals, snapshot, type StatsRelease, totalInstalls } from "./stats";

afterEach(() => vi.unstubAllGlobals());

const asset = (name: string, download_count: number) => ({ name, download_count });

const release = (tag: string, published_at: string, counts: [number, number, number, number], prerelease = false): StatsRelease => ({
  tag_name: tag,
  published_at,
  prerelease,
  assets: [
    asset(`oh-my-dj-${tag}-macos-universal.pkg`, counts[0]),
    asset(`oh-my-dj-${tag}-windows-x64.zip`, counts[1]),
    asset(`oh-my-dj-${tag}-x86_64-linux-gnu.deb`, counts[2]),
    asset(`oh-my-dj-${tag}-x86_64-linux-gnu-dbgsym.ddeb`, counts[3]),
  ],
});

describe("releaseTotals", () => {
  it("counts the installer of each system and leaves the Linux debug symbols out, since nobody needs them to use the plugin", () => {
    expect(releaseTotals(release("0.7.0", "2026-08-08T12:00:00Z", [7, 9, 2, 1]))).toEqual({ mac: 7, windows: 9, linux: 2 });
  });
});

describe("snapshot", () => {
  const releases = [release("0.1.0", "2026-06-01T00:00:00Z", [10, 4, 0, 3]), release("0.2.0", "2026-06-11T00:00:00Z", [6, 2, 2, 0])];
  const stats = snapshot(releases);

  it("totals today's exact downloads of every release, the same sum the download section shows", () => {
    expect(stats.totals).toEqual({ mac: 16, windows: 6, linux: 2 });
    expect(totalInstalls(stats)).toBe(24);
  });

  it("dates the count from the first release and keeps no daily history, since GitHub only gives today's totals and anything per day would be an estimate", () => {
    expect(stats.since).toBe("2026-06-01");
    expect(stats).not.toHaveProperty("days");
  });

  it("lists the versions newest first and keeps prereleases out, so a test build never reads as a release", () => {
    const withBeta = snapshot([...releases, release("0.3.0-beta", "2026-06-15T00:00:00Z", [5, 5, 5, 0], true)]);
    expect(withBeta.versions.map((v) => v.version)).toEqual(["0.2.0", "0.1.0"]);
    expect(withBeta.versions[0]).toEqual({ version: "0.2.0", mac: 6, windows: 2, linux: 2 });
  });
});

describe("fetchStats", () => {
  it("builds the stats from the GitHub releases of the plugin", async () => {
    vi.stubGlobal("fetch", async () => Response.json([release("0.1.0", "2026-06-01T00:00:00Z", [3, 1, 0, 0])]));
    const stats = await fetchStats();
    expect(stats && totalInstalls(stats)).toBe(4);
  });

  it("gives nothing when GitHub fails or has no releases, so the page hides the figures instead of showing zero", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.stubGlobal("fetch", async () => new Response("rate limited", { status: 403 }));
    expect(await fetchStats()).toBeNull();
    vi.stubGlobal("fetch", async () => Response.json([]));
    expect(await fetchStats()).toBeNull();
    vi.stubGlobal("fetch", async () => {
      throw new Error("offline");
    });
    expect(await fetchStats()).toBeNull();
  });
});
