export const RELEASES_API = "https://api.github.com/repos/vigosan/oh-my-dj/releases?per_page=100";

export type StatsAsset = { name: string; download_count: number };

export type StatsRelease = {
  tag_name: string;
  published_at: string | null;
  prerelease?: boolean;
  assets?: StatsAsset[];
};

export type Totals = { mac: number; windows: number; linux: number };

export type Version = Totals & { version: string };

export type Stats = { since: string; totals: Totals; versions: Version[] };

const zero = (): Totals => ({ mac: 0, windows: 0, linux: 0 });

export function releaseTotals(release: StatsRelease): Totals {
  const assets = release.assets ?? [];
  const sum = (test: (name: string) => boolean) => assets.filter((a) => test(a.name)).reduce((total, a) => total + a.download_count, 0);
  return {
    mac: sum((n) => n.endsWith(".pkg")),
    windows: sum((n) => n.toLowerCase().includes("windows") && n.endsWith(".zip")),
    linux: sum((n) => n.endsWith(".deb")),
  };
}

const published = (releases: StatsRelease[]) =>
  releases
    .filter((r): r is StatsRelease & { published_at: string } => r.published_at !== null)
    .sort((a, b) => a.published_at.localeCompare(b.published_at));

export function versions(releases: StatsRelease[], limit: number): Version[] {
  return published(releases)
    .filter((r) => !r.prerelease)
    .map((r) => ({ version: r.tag_name, ...releaseTotals(r) }))
    .reverse()
    .slice(0, limit);
}

export function snapshot(releases: StatsRelease[]): Stats {
  const list = published(releases);
  const totals = list.map(releaseTotals).reduce((sum, t) => ({ mac: sum.mac + t.mac, windows: sum.windows + t.windows, linux: sum.linux + t.linux }), zero());
  return { since: list[0].published_at.slice(0, 10), totals, versions: versions(releases, 8) };
}

export function totalInstalls(stats: Stats): number {
  return stats.totals.mac + stats.totals.windows + stats.totals.linux;
}

export async function fetchStats(): Promise<Stats | null> {
  try {
    const response = await fetch(RELEASES_API, { headers: { Accept: "application/vnd.github+json" }, next: { revalidate: 3600 } });
    if (!response.ok) {
      console.error(`Stats request failed: ${response.status} ${await response.text()}`);
      return null;
    }
    const releases = (await response.json()) as StatsRelease[];
    if (!Array.isArray(releases) || published(releases).length === 0) {
      console.error("Stats request returned no releases");
      return null;
    }
    return snapshot(releases);
  } catch (error) {
    console.error(`Stats request failed: ${error}`);
    return null;
  }
}
