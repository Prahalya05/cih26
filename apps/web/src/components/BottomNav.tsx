// The tab bar at the bottom: different tabs for each role, like any standard app.

import type { Go, Route } from "../App";
import type { Account } from "../lib/auth";
import { useT } from "../lib/i18n";
import { tabsFor } from "../lib/routing";
import { Icon } from "./Icon";

export function BottomNav({ account, route, go, xray = false }: { account: Account; route: Route; go: Go; xray?: boolean }) {
  const { t } = useT();
  const tabs = tabsFor(account);
  return (
    <nav className={`fixed inset-x-0 bottom-0 z-30 border-t border-line/70 bg-surface/90 pb-[env(safe-area-inset-bottom)] shadow-[0_-4px_16px_-8px_rgb(11_31_58/0.14)] backdrop-blur-md ${xray ? "lg:pr-[440px]" : ""}`} aria-label="Main">
      <ul className="mx-auto flex max-w-md">
        {tabs.map((tab) => {
          const active = tab.match.includes(route.name);
          // A student's resume tab needs a profile: open the resume of the profile on screen, or her own.
          const target: Route = tab.label === "tabResume"
            ? ("id" in route && typeof route.id === "string" ? { name: "resume", id: route.id } : account.student_id ? { name: "resume", id: account.student_id } : { name: "home" })
            : tab.to;
          return (
            <li key={tab.label} className="flex-1">
              <button onClick={() => go(target)} aria-current={active ? "page" : undefined}
                className={`press flex h-16 w-full flex-col items-center justify-center gap-0.5 text-[11px] font-bold ${active ? "text-brand" : "text-muted hover:text-ink"}`}>
                <span className={`flex h-7 w-12 items-center justify-center rounded-full transition-colors duration-200 ${active ? "bg-brand text-white shadow-button" : ""}`}><Icon name={tab.icon} className="size-5" /></span>
                {t(tab.label)}
              </button>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
