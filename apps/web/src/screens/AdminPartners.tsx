// Admin partner verification page at /admin: review pending employer/funder accounts.
// The ADMIN_TOKEN is entered at runtime in memory only and never stored in browser storage.

import { useState } from "react";
import { Button, Card, Pill, Screen } from "../components/ui";
import { API } from "../lib/api";

interface Partner {
  id: string;
  role: "employer" | "funder";
  name: string;
  org?: string | null;
  org_status: "pending" | "approved" | "rejected";
  login: string;
  login_kind: "phone" | "email";
  created_at: string;
}

interface AuditRow {
  id: number;
  account_id: string;
  status: "pending" | "approved" | "rejected";
  actor: string;
  reason: string;
  created_at: string;
}

export default function AdminPartners({ onClose }: { onClose: () => void }) {
  const [token, setToken] = useState("");
  const [actor, setActor] = useState("admin");
  const [partners, setPartners] = useState<Partner[] | null>(null);
  const [audit, setAudit] = useState<AuditRow[]>([]);
  const [reasons, setReasons] = useState<Record<string, string>>({});
  const [emails, setEmails] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const load = async () => {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const res = await fetch(`${API}/v2/admin/partners`, { headers: { "X-Admin-Token": token } });
      if (!res.ok) {
        setError(res.status === 401 || res.status === 403 ? "Invalid admin token" : `Error ${res.status}`);
        setPartners(null);
      } else {
        const data = (await res.json()) as { partners: Partner[]; audit: AuditRow[] };
        setPartners(data.partners);
        setAudit(data.audit ?? []);
      }
    } catch {
      setError("Network error");
    } finally {
      setBusy(false);
    }
  };

  const decide = async (id: string, status: "approved" | "rejected") => {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const res = await fetch(`${API}/v2/admin/partners/${encodeURIComponent(id)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json", "X-Admin-Token": token },
        body: JSON.stringify({
          status,
          actor: actor.trim() || "admin",
          reason: (reasons[id] ?? "").trim(),
          notify_email: status === "approved" && (emails[id] ?? "").trim() ? emails[id].trim() : null,
        }),
      });
      if (!res.ok) {
        setError(`Error ${res.status}`);
      } else {
        const out = (await res.json()) as { email_sent?: boolean };
        setNotice(status === "approved"
          ? `Approved${out.email_sent ? " (email sent)" : ""}`
          : "Rejected");
        await load();
      }
    } catch {
      setError("Network error");
    } finally {
      setBusy(false);
    }
  };

  const pending = (partners ?? []).filter((p) => p.org_status === "pending");
  const others = (partners ?? []).filter((p) => p.org_status !== "pending");

  return (
    <Screen title="Partner verification" onBack={onClose}>
      <Card className="flex flex-col gap-3">
        <p className="text-sm text-muted">Enter the server <code>ADMIN_TOKEN</code>. It stays in memory only and is never saved.</p>
        <label className="flex flex-col gap-1">
          <span className="text-sm font-semibold">Admin token</span>
          <input type="password" value={token} onChange={(e) => setToken(e.target.value)}
            placeholder="X-Admin-Token" className="min-h-12 rounded-xl border border-line bg-surface px-3 text-base" />
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-sm font-semibold">Reviewer name (for audit log)</span>
          <input value={actor} onChange={(e) => setActor(e.target.value)}
            placeholder="admin" className="min-h-12 rounded-xl border border-line bg-surface px-3 text-base" />
        </label>
        <Button disabled={!token.trim() || busy} onClick={() => void load()}>
          {busy ? "Loading…" : "Load partners"}
        </Button>
      </Card>

      {error && <p role="alert" className="rounded-xl bg-bad-soft p-3 text-sm font-semibold text-bad">{error}</p>}
      {notice && <p role="status" className="rounded-xl bg-good-soft p-3 text-sm font-semibold text-good">{notice}</p>}

      {partners && (
        <>
          <h2 className="text-lg font-extrabold">Pending ({pending.length})</h2>
          {pending.length === 0 && <p className="text-sm text-muted">No pending partner accounts.</p>}
          {pending.map((p) => (
            <Card key={p.id} className="flex flex-col gap-2">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="font-extrabold">{p.org || p.name}</p>
                  <p className="text-xs text-muted">{p.name} · {p.role} · {p.login}</p>
                </div>
                <Pill tone="sun">pending</Pill>
              </div>
              <input value={reasons[p.id] ?? ""} onChange={(e) => setReasons({ ...reasons, [p.id]: e.target.value })}
                placeholder="Reason / verification note" className="min-h-10 rounded-xl border border-line bg-paper px-3 text-sm" />
              <input type="email" value={emails[p.id] ?? ""} onChange={(e) => setEmails({ ...emails, [p.id]: e.target.value })}
                placeholder="Approval email (optional, sent via Brevo)" className="min-h-10 rounded-xl border border-line bg-paper px-3 text-sm" />
              <div className="flex gap-2">
                <Button disabled={busy} className="flex-1" onClick={() => void decide(p.id, "approved")}>Approve</Button>
                <Button disabled={busy} kind="ghost" className="flex-1 text-bad" onClick={() => void decide(p.id, "rejected")}>Reject</Button>
              </div>
            </Card>
          ))}

          {others.length > 0 && (
            <>
              <h2 className="mt-2 text-lg font-extrabold">Reviewed ({others.length})</h2>
              {others.map((p) => (
                <Card key={p.id} className="flex items-center justify-between gap-2">
                  <div>
                    <p className="font-bold">{p.org || p.name}</p>
                    <p className="text-xs text-muted">{p.name} · {p.role} · {p.login}</p>
                  </div>
                  <Pill tone={p.org_status === "approved" ? "good" : "neutral"}>{p.org_status}</Pill>
                </Card>
              ))}
            </>
          )}

          {audit.length > 0 && (
            <Card className="flex flex-col gap-2">
              <p className="font-bold">Recent audit log</p>
              <ul className="flex flex-col gap-1.5 text-xs">
                {audit.slice(0, 20).map((a) => (
                  <li key={a.id} className="border-b border-line/60 pb-1 last:border-0">
                    <span className="font-semibold">{a.status}</span> · {a.account_id} · by {a.actor} · {a.created_at.slice(0, 16).replace("T", " ")}
                    {a.reason ? ` — ${a.reason}` : ""}
                  </li>
                ))}
              </ul>
            </Card>
          )}
        </>
      )}
    </Screen>
  );
}
