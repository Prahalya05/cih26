// "I did a paid job": the student logs a job, then sends the buyer a one-time link (WhatsApp or share)
// with three tap questions. A confirmed, well-rated job is the strongest evidence and the only way to level 4.

import { useState } from "react";
import type { Go } from "../App";
import { Button, Chip, Pill, Screen, useLive } from "../components/ui";
import { db } from "../lib/db";
import { recordEvent } from "../lib/events";
import { useT } from "../lib/i18n";
import { kb } from "../lib/kb";
import { isOnline, syncNow } from "../lib/sync";
import { apiFetch } from "../lib/api";
import { Icon } from "../components/Icon";


async function makeLink(orderId: string): Promise<{ url: string } | { error: string }> {
  if (!isOnline()) return { error: "No internet connection" };
  await syncNow();
  try {
    const res = await apiFetch(`/v2/orders/${orderId}/link`, { method: "POST" });
    if (!res.ok) {
      let msg = `Error ${res.status}`;
      try {
        const d = (await res.json()).detail;
        if (typeof d === "string") msg = d;
        else if (d?.message) msg = d.message;
      } catch { /* ignore */ }
      return { error: msg };
    }
    const { token } = (await res.json()) as { token: string };
    return { url: `${location.origin}/#confirm=${encodeURIComponent(token)}` };
  } catch {
    return { error: "Could not reach server" };
  }
}

const LINKS_KEY = (studentId: string) => `disha.order_links.${studentId}`;

function loadLinks(studentId: string): Record<string, string> {
  try {
    return JSON.parse(localStorage.getItem(LINKS_KEY(studentId)) ?? "{}") as Record<string, string>;
  } catch {
    return {};
  }
}

export default function Order({ go, id }: { go: Go; id: string }) {
  const { t, pick } = useT();
  const events = useLive(() => db.events.where("student_id").equals(id).toArray(), [id], []);
  const [skill, setSkill] = useState<string | null>(null);
  const [what, setWhat] = useState("");
  const [amount, setAmount] = useState("");
  const [links, setLinks] = useState<Record<string, string>>(() => loadLinks(id));
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState("");
  const back = () => go({ name: "results", id, tab: "strengths" });

  const claimed = [...new Set(events.filter((e) => e.kind === "self_report" && e.skill_id).map((e) => e.skill_id!))];
  const choices = [...claimed, ...Object.keys(kb.skills).filter((s) => !claimed.includes(s))].slice(0, 12);
  const orders = events.filter((e) => e.kind === "order").sort((a, b) => (a.id < b.id ? 1 : -1));
  const confirmed = new Set(events.filter((e) => e.kind === "rating" && e.refers_to && e.payload.unverified !== true).map((e) => e.refers_to));

  const requestLink = async (orderId: string) => {
    setBusyId(orderId);
    setError("");
    const out = await makeLink(orderId);
    setBusyId(null);
    if ("error" in out) setError(out.error);
    else {
      setLinks((prev) => {
        const next = { ...prev, [orderId]: out.url };
        try { localStorage.setItem(LINKS_KEY(id), JSON.stringify(next)); } catch { /* ignore */ }
        return next;
      });
    }
  };

  const save = async () => {
    if (!skill) return;
    const ev = await recordEvent({ student_id: id, kind: "order", skill_id: skill,
      payload: { amount_inr: Number(amount) || 0, what: what.trim() } });
    setSkill(null); setWhat(""); setAmount("");
    if (ev) await requestLink(ev.id);
  };

  const share = async (url: string) => {
    const text = `${t("buyerMessage")} ${url}`;
    if (navigator.share) {
      try { await navigator.share({ text }); return; } catch { /* fall back to WhatsApp */ }
    }
    window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, "_blank");
  };

  return (
    <Screen title={t("paidJob")} onBack={back}>
      <p className="text-muted">{t("paidJobHint")}</p>
      <section className="flex flex-col gap-3 rounded-2xl bg-surface p-4 border border-line">
        <p className="font-semibold">{t("whichSkill")}</p>
        <div className="grid grid-cols-2 gap-2">
          {choices.map((s) => (
            <Chip key={s} selected={skill === s} onClick={() => setSkill(s)}><span>{pick(kb.skills[s].name)}</span></Chip>
          ))}
        </div>
        <input value={what} onChange={(e) => setWhat(e.target.value)} placeholder={t("whatDidYouMake")}
          className="min-h-14 rounded-xl border border-line px-4 text-lg" />
        <input inputMode="numeric" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder={t("amountPaid")}
          className="min-h-14 rounded-xl border border-line px-4 text-lg" />
        <Button disabled={!skill || !amount} onClick={() => void save()}>{t("saveJob")}</Button>
      </section>

      {orders.map((o) => {
        const url = links[o.id];
        return (
          <article key={o.id} className="flex flex-col gap-2 rounded-2xl bg-surface p-4 border border-line">
            <div className="flex items-center gap-2">
              <p className="flex-1 font-semibold">{pick(kb.skills[o.skill_id!]?.name ?? { en: o.skill_id! })} · ₹{String(o.payload.amount_inr)}</p>
              {confirmed.has(o.id) ? <Pill tone="good"><Icon name="check" className="size-3.5" />{t("buyerConfirmed")}</Pill> : <Pill tone="sun">{t("waitingBuyer")}</Pill>}
            </div>
            {o.payload.what ? <p className="text-muted">{String(o.payload.what)}</p> : null}
            {!confirmed.has(o.id) && (url
              ? (
                <div className="flex flex-col gap-1.5">
                  <Button kind="soft" onClick={() => void share(url)}><Icon name="share" className="size-5" />{t("sendToBuyer")}</Button>
                  <p className="break-all rounded-lg bg-paper px-2.5 py-1.5 font-mono text-xs text-muted select-all">{url}</p>
                </div>
              )
              : <Button kind="ghost" className="text-base" disabled={busyId === o.id} onClick={() => void requestLink(o.id)}>
                  <Icon name="link" className="size-5" />{busyId === o.id ? "…" : isOnline() ? t("makeLink") : t("linkWhenOnline")}
                </Button>)}
          </article>
        );
      })}
      {error && <p role="alert" className="rounded-xl bg-bad-soft p-3 text-sm font-semibold text-bad">{error}</p>}
    </Screen>
  );
}
