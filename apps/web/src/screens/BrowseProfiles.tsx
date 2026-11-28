// Approved partner (employer/funder) view of allow-listed student profiles (GET /v2/partners/profiles).

import { useEffect, useState } from "react";
import type { Go } from "../App";
import { Card, Pill, Screen } from "../components/ui";
import { Icon } from "../components/Icon";
import { useT } from "../lib/i18n";
import { apiFetch } from "../lib/api";
import { useAccount } from "../lib/auth";
import type { PublishedSnapshot } from "./PublicProfile";

export default function BrowseProfiles({ go }: { go: Go }) {
  const { t } = useT();
  const account = useAccount();
  const [profiles, setProfiles] = useState<PublishedSnapshot[]>([]);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    apiFetch("/v2/partners/profiles")
      .then(async (r) => {
        if (r.status === 403) {
          setPending(true);
        } else if (!r.ok) {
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

  const back = () => go(account?.role === "funder" ? { name: "funder" } : { name: "jobs" });

  return (
    <Screen title={t("browseProfiles")} onBack={back}>
      {loading && <p className="text-sm text-muted">…</p>}
      {pending && (
        <p className="rounded-xl bg-sun-soft p-4 text-sm text-warn">{t("partnerPending")}</p>
      )}
      {error && <p className="rounded-xl bg-sun-soft p-4 text-sm text-warn">{error}</p>}
      {!loading && !pending && !error && profiles.length === 0 && (
        <p className="rounded-xl bg-surface p-4 text-sm text-muted border border-line">{t("noPublishedProfiles")}</p>
      )}
      {profiles.map((snap) => (
        <Card key={snap.handle} className="flex flex-col gap-2">
          <div className="flex items-center gap-3">
            <span className="flex size-12 items-center justify-center rounded-full bg-brand-soft text-2xl">{snap.avatar}</span>
            <div className="min-w-0 flex-1">
              <p className="font-mono font-extrabold">{snap.handle}</p>
              <p className="text-xs text-muted">{[snap.district, snap.school, snap.age_band].filter(Boolean).join(" · ")}</p>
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
          <p className="text-xs text-muted">{snap.contact_note}</p>
        </Card>
      ))}
    </Screen>
  );
}
