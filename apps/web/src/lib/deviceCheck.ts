// Zero-PII device diagnostics for real-phone testing (Settings -> Device check).
// Reports only browser family, RAM (if exposed), storage estimate, connection type, and feature pass/fail.

export interface DeviceCheckReport {
  browser: string;
  standalone: boolean;
  ramGb: string;
  storageMb: string;
  online: boolean;
  connection: string;
  checks: { key: string; label: string; ok: boolean; detail?: string }[];
}

export function shortBrowserName(ua: string): string {
  if (/Android/i.test(ua)) {
    if (/EdgA/i.test(ua)) return "Android Edge";
    if (/Chrome/i.test(ua)) return "Android Chrome";
    if (/Firefox/i.test(ua)) return "Android Firefox";
    return "Android Browser";
  }
  if (/iPhone|iPad/i.test(ua)) return "iOS Safari/WebKit";
  if (/Edg\//i.test(ua)) return "Desktop Edge";
  if (/Chrome\//i.test(ua)) return "Desktop Chrome";
  if (/Firefox\//i.test(ua)) return "Desktop Firefox";
  return "Browser";
}

export function buildDeviceReportText(r: DeviceCheckReport): string {
  const lines = [
    "Disha Device Check (no personal data)",
    `Browser: ${r.browser}`,
    `PWA standalone: ${r.standalone ? "yes" : "no"}`,
    `RAM: ${r.ramGb}`,
    `Storage: ${r.storageMb}`,
    `Connection: ${r.online ? "online" : "offline"} (${r.connection})`,
    "Features:",
    ...r.checks.map((c) => `- ${c.label}: ${c.ok ? "PASS" : "FAIL"}${c.detail ? ` (${c.detail})` : ""}`),
  ];
  return lines.join("\n");
}
