import { dict, type Lang, STATS_PATH } from "@/lib/i18n";
import { type Stats, totalInstalls } from "@/lib/stats";
import { link } from "./Page";
import { formatter } from "./Stats";

export function HeroStats({ lang, stats }: { lang: Lang; stats: Stats }) {
  const t = dict[lang];
  const format = formatter(lang);
  const total = totalInstalls(stats);
  const label = new Intl.PluralRules(lang).select(total) === "one" ? t.stats.downloads.one : t.stats.downloads.other;

  return (
    <p
      data-testid="hero-stats"
      className="inline-flex flex-wrap items-center justify-center gap-x-2.5 gap-y-1 rounded-full border border-gray-200 px-3.5 py-1.5 text-[0.8125rem] text-gray-500 dark:border-gray-800 dark:text-gray-400"
    >
      <span>
        <b data-testid="hero-stats-total" className="font-semibold tabular-nums text-gray-900 dark:text-gray-50">
          {format.number(total)}
        </b>{" "}
        {label}
      </span>
      <a data-testid="hero-stats-link" href={STATS_PATH[lang]} className={`${link} -my-1.5 inline-block py-1.5`}>
        {t.footer.stats} →
      </a>
    </p>
  );
}
