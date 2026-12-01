import { Fragment } from "react";
import { dict, type Lang } from "@/lib/i18n";
import { fetchStats, type Stats as StatsData, totalInstalls } from "@/lib/stats";
import { Page } from "./Page";

const heading = "text-2xl font-semibold tracking-tight text-balance text-gray-900 dark:text-gray-50";
const PLATFORMS = ["mac", "windows", "linux"] as const;

export function formatter(lang: Lang) {
  const number = new Intl.NumberFormat(lang, { useGrouping: "always" } as unknown as Intl.NumberFormatOptions);
  return {
    number: (n: number) => number.format(n),
    day: (date: string) => new Date(date).toLocaleDateString(lang, { day: "numeric", month: "long", timeZone: "UTC" }),
  };
}

export function StatsView({ lang, stats }: { lang: Lang; stats: StatsData }) {
  const t = dict[lang].stats;
  const format = formatter(lang);
  return (
    <>
      <section className="flex flex-col gap-3">
        <p data-testid="stats-total-label" className="text-pretty">
          {t.total.replace("{date}", format.day(stats.since))}
        </p>
        <p data-testid="stats-total" className="text-6xl font-semibold tracking-tight tabular-nums text-gray-900 sm:text-7xl dark:text-gray-50">
          {format.number(totalInstalls(stats))}
        </p>
        <p className="text-sm text-gray-500">
          {PLATFORMS.map((key, i) => (
            <Fragment key={key}>
              {i > 0 && (
                <span aria-hidden className="mx-1.5 text-gray-300 dark:text-gray-700">
                  ·
                </span>
              )}
              <span data-testid={`stats-${key}`} className="tabular-nums text-gray-900 dark:text-gray-50">
                {format.number(stats.totals[key])}
              </span>{" "}
              {t[key]}
            </Fragment>
          ))}
        </p>
      </section>

      <article data-testid="stats-versions" className="flex flex-col gap-6">
        <h2 className={heading}>{t.versionsTitle}</h2>
        <p className="max-w-2xl text-pretty">{t.versionsText}</p>
        <table className="w-full text-sm tabular-nums">
          <thead>
            <tr className="text-xs text-gray-500">
              <td />
              {PLATFORMS.map((key) => (
                <th key={key} className="pb-2 pl-3 text-right font-medium">
                  {t[key]}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {stats.versions.map((v) => (
              <tr key={v.version} className="border-t border-gray-200 dark:border-gray-800">
                <th className="py-2 text-left font-mono text-xs font-normal text-gray-800 dark:text-gray-100">{v.version}</th>
                {PLATFORMS.map((key) => (
                  <td key={key} data-testid={`stats-version-${key}-${v.version}`} className="py-2 pl-3 text-right font-mono">
                    {format.number(v[key])}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </article>

      <article className="flex flex-col gap-6">
        <h2 className={heading}>{t.howTitle}</h2>
        <ul className="flex flex-col gap-3 leading-relaxed">
          {t.how.map((item, index) => (
            <li key={item} className="sm:grid sm:grid-cols-[2.5rem_1fr]">
              <span className="hidden font-mono text-xs leading-7 tabular-nums text-gray-400 sm:inline dark:text-gray-600">{String(index + 1).padStart(2, "0")}</span>
              <span>{item}</span>
            </li>
          ))}
        </ul>
      </article>
    </>
  );
}

export async function Stats({ lang }: { lang: Lang }) {
  const t = dict[lang].stats;
  const stats = await fetchStats();

  return (
    <Page lang={lang} current="stats">
      <section className="flex flex-col gap-5">
        <h1 className="max-w-2xl text-4xl font-semibold tracking-tight text-balance text-gray-900 sm:text-5xl dark:text-gray-50">{t.title}</h1>
        <p className="max-w-xl text-lg text-pretty">{t.lede}</p>
      </section>
      {stats ? <StatsView lang={lang} stats={stats} /> : <p data-testid="stats-error">{t.error}</p>}
    </Page>
  );
}
