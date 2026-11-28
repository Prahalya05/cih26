// Teacher view of allow-listed profiles published at 'school' visibility or broader (GET /v2/school/profiles).

import { useEffect, useState } from "react";
import type { Go } from "../App";
import { Card, Pill, Screen } from "../components/ui";
import { Icon } from "../components/Icon";
import { useT } from "../lib/i18n";
import { apiFetch } from "../lib/api";
import type { PublishedSnapshot } from "./PublicProfile";

export default function SchoolProfiles({ go }: { go: Go }) {
  const { t } = useT();
  const [profiles, setProfiles] = useState<PublishedSnapshot[]>([]);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    apiFetch("/v2/school/profiles")
      .then(async (r) => {
        if (!r.ok) {
          const out = await r.json().catch(() => ({}));
          setError(typeof out.detail === "string" ? out.detail : t("linkInvalid"));
        } else {
          const out = await r.json();
          setProfiles(out.profiles ?? []);
        }
      })
      .catch(() => setError(t("offline")))
      .finally(() => setLoading(false));
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <Screen title={t("schoolProfiles")} onBack={() => go({ name: "teacher" })}>
      {loading && <p className="text-sm text-muted">…</p>}
      {error && <p className="rounded-xl bg-sun-soft p-4 text-sm text-warn">{error}</p>}
      {!loading && !error && profiles.length === 0 && (
        <p className="rounded-xl bg-surface p-4 text-sm text-muted border border-line">{t("noPublishedProfiles")}</p>
      )}
      {profiles.map((snap) => (
        <Card key={snap.handle} className="flex flex-col gap-2">
          <div className="flex items-center gap-3">
            <span className="flex size-12 items-center justify-center rounded-full bg-brand-soft text-2xl">{snap.avatar}</span>
            <div className="min-w-0 flex-1">
              <p className="font-mono font-extrabold">{snap.handle}</p>
              <p className="text-xs text-muted">{[snap.district, snap.age_band].filter(Boolean).join(" · ")}</p>
            </div>
          </div>
          {snap.interest_tags.length > 0 && (
            <div className="flex flex-wrap gap-1">{snap.interest_tags.map((tag) => <Pill key={tag} tone="good">{tag}</Pill>)}</div>
          )}
          {snap.verified_skills.length > 0 && (
            <ul className="flex flex-col gap-1">
              {snap.verified_skills.map((s) => (
                <li key={s.id} className="flex items-center gap-2 text-xs">
                  <Icon name="check" className="size-3.5 text-good" />
                  <span className="flex-1">{s.name}</span>
                  <Pill tone={s.strong ? "good" : "brand"}>L{s.level}</Pill>
                </li>
              ))}
            </ul>
          )}
        </Card>
      ))}
    </Screen>
  );
}
