// In-app Device Check screen (Account -> Device check) for testing on real low-end Android phones.
// Reports browser, RAM, storage, connection, and feature pass/fail without collecting any personal data.

import { useEffect, useState } from "react";
import type { Go } from "../App";
import { Icon } from "../components/Icon";
import { Button, Card, Pill, Screen } from "../components/ui";
import { buildDeviceReportText, shortBrowserName, type DeviceCheckReport } from "../lib/deviceCheck";
import { useT } from "../lib/i18n";
import { getRecordedLanguages, hasVoiceFor, Recorder } from "../lib/speech";

async function runDeviceChecks(): Promise<DeviceCheckReport> {
  const nav = navigator as Navigator & {
    deviceMemory?: number;
    connection?: { effectiveType?: string; downlink?: number };
  };
  const standalone =
    window.matchMedia?.("(display-mode: standalone)").matches ||
    Boolean((nav as unknown as { standalone?: boolean }).standalone);
  const ramGb = typeof nav.deviceMemory === "number" ? `${nav.deviceMemory} GB` : "not reported";

  let storageMb = "not reported";
  if (nav.storage?.estimate) {
    try {
      const est = await nav.storage.estimate();
      const used = est.usage !== undefined ? Math.round(est.usage / (1024 * 1024)) : null;
      const quota = est.quota !== undefined ? Math.round(est.quota / (1024 * 1024)) : null;
      if (used !== null && quota !== null) storageMb = `${used} MB used / ${quota} MB quota`;
    } catch { /* ignore */ }
  }

  const conn = nav.connection?.effectiveType
    ? `${nav.connection.effectiveType}${nav.connection.downlink ? ` ~${nav.connection.downlink} Mbps` : ""}`
    : "not reported";

  let swOk = false;
  if ("serviceWorker" in nav) {
    try {
      const reg = await nav.serviceWorker.getRegistration();
      swOk = Boolean(reg);
    } catch {
      swOk = false;
    }
  }

  const recorded = await getRecordedLanguages().catch(() => []);
  const sr = (window as unknown as { SpeechRecognition?: unknown; webkitSpeechRecognition?: unknown });
  const hasDictation = Boolean(sr.SpeechRecognition || sr.webkitSpeechRecognition);
  const hasCameraMic = Boolean(nav.mediaDevices?.getUserMedia) && Recorder.supported();
  const hasGallery = typeof HTMLInputElement !== "undefined" && "files" in document.createElement("input");
  const hasWasm = typeof WebAssembly === "object";

  return {
    browser: shortBrowserName(nav.userAgent || ""),
    standalone,
    ramGb,
    storageMb,
    online: nav.onLine,
    connection: conn,
    checks: [
      { key: "sw", label: "Service worker (offline shell)", ok: swOk },
      { key: "idb", label: "IndexedDB (offline storage)", ok: "indexedDB" in window },
      { key: "ta_tts", label: "Tamil phone voice", ok: hasVoiceFor("ta") },
      { key: "rec_voice", label: "Recorded voice prompts", ok: recorded.length > 0, detail: recorded.length ? recorded.join(", ") : "none" },
      { key: "dictation", label: "Live dictation", ok: hasDictation },
      { key: "cam_mic", label: "Camera & microphone", ok: hasCameraMic },
      { key: "gallery", label: "Gallery / file picker", ok: hasGallery },
      { key: "wasm", label: "WebAssembly (ZK & face check)", ok: hasWasm },
    ],
  };
}

export default function DeviceCheck({ go }: { go: Go }) {
  const { t } = useT();
  const [report, setReport] = useState<DeviceCheckReport | null>(null);
  const [copied, setCopied] = useState(false);

  const refresh = () => {
    setCopied(false);
    void runDeviceChecks().then(setReport);
  };

  useEffect(() => {
    refresh();
  }, []);

  const shareText = async () => {
    if (!report) return;
    const text = buildDeviceReportText(report);
    if (navigator.share) {
      try {
        await navigator.share({ title: "Disha Device Check", text });
        return;
      } catch { /* fall through to clipboard */ }
    }
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
    } catch { /* ignore */ }
  };

  return (
    <Screen title={t("deviceCheck")} onBack={() => go({ name: "account" })}>
      {report && (
        <>
          <Card className="flex flex-col gap-1.5 text-sm">
            <p className="font-bold">{t("deviceSummary")}</p>
            <p><span className="text-muted">Browser:</span> {report.browser} ({report.standalone ? "PWA" : "browser tab"})</p>
            <p><span className="text-muted">RAM:</span> {report.ramGb}</p>
            <p><span className="text-muted">Storage:</span> {report.storageMb}</p>
            <p><span className="text-muted">Connection:</span> {report.online ? "online" : "offline"} ({report.connection})</p>
          </Card>

          <Card className="flex flex-col gap-2">
            <p className="font-bold">{t("deviceFeatures")}</p>
            {report.checks.map((c) => (
              <div key={c.key} className="flex items-center justify-between gap-2 border-b border-line/60 py-1.5 text-sm last:border-0">
                <span>{c.label}{c.detail ? ` (${c.detail})` : ""}</span>
                <Pill tone={c.ok ? "good" : "neutral"}>{c.ok ? "✓ PASS" : "✗ FAIL"}</Pill>
              </div>
            ))}
          </Card>

          <div className="flex gap-2">
            <Button className="flex-1" onClick={() => void shareText()}>
              <Icon name="share" className="size-5" />{copied ? t("copied") : t("shareDeviceResult")}
            </Button>
            <Button kind="ghost" onClick={refresh}>{t("recheckDevice")}</Button>
          </div>
          <p className="text-center text-xs text-muted">{t("deviceNoPiiNote")}</p>
        </>
      )}
    </Screen>
  );
}
