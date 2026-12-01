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
        <p data-testid="stats-split" className="text-sm text-gray-500 dark:text-gray-400">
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
        <table className="w-full max-w-lg text-sm tabular-nums">
          <thead>
            <tr className="text-xs text-gray-500">
              <th className="pb-2 text-left font-medium">{t.versionsVersion}</th>
              <th className="pb-2 pl-6 text-right font-medium">{t.versionsDownloads}</th>
              <th className="pb-2 pl-6 text-right font-medium">{t.versionsBySystem}</th>
            </tr>
          </thead>
          <tbody>
            {stats.versions.map((v) => {
              const downloads = v.mac + v.windows + v.linux;
              return (
                <tr key={v.version} className="border-t border-gray-200 dark:border-gray-800">
                  <th className="py-2.5 text-left font-mono text-xs font-normal text-gray-800 dark:text-gray-100">{v.version}</th>
                  <td
                    data-testid={`stats-version-downloads-${v.version}`}
                    className={`py-2.5 pl-6 text-right font-mono ${downloads > 0 ? "font-semibold text-gray-900 dark:text-gray-50" : "text-gray-400 dark:text-gray-600"}`}
                  >
                    {format.number(downloads)}
                  </td>
                  <td className="py-2.5 pl-6 text-right text-xs text-gray-500">
                    {PLATFORMS.map((key, i) => (
                      <Fragment key={key}>
                        {i > 0 && (
                          <span aria-hidden className="mx-1.5 text-gray-300 dark:text-gray-700">
                            ·
                          </span>
                        )}
                        <span data-testid={`stats-version-${key}-pair-${v.version}`} className="whitespace-nowrap">
                          <span data-testid={`stats-version-${key}-${v.version}`} className="font-mono text-gray-700 dark:text-gray-300">
                            {format.number(v[key])}
                          </span>{" "}
                          {t[key]}
                        </span>
                      </Fragment>
                    ))}
                  </td>
                </tr>
              );
            })}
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
