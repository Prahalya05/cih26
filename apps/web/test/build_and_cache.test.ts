import assert from "node:assert/strict";
import { test } from "node:test";
import { formatBuildLabel } from "../src/lib/buildInfo.ts";
import { buildDeviceReportText, shortBrowserName } from "../src/lib/deviceCheck.ts";
import { STRINGS, type LangCode } from "../src/lib/i18n.ts";
import { shouldClearLocalData } from "../src/lib/signin.ts";

test("formatBuildLabel formats commit hash and UTC build time", () => {
  assert.equal(formatBuildLabel("abc1234567", "2026-11-29T10:30:45.123Z"), "abc1234 · 2026-11-29 10:30 UTC");
  assert.equal(formatBuildLabel("dev", ""), "dev");
});

test("new-version banner and build label exist in English, Tamil and Hindi", () => {
  for (const lang of ["en", "ta", "hi"] as LangCode[]) {
    const refresh = STRINGS[lang].newVersionRefresh;
    const label = STRINGS[lang].buildLabel;
    assert.ok(refresh && refresh.length > 5, `${lang} newVersionRefresh missing`);
    assert.ok(label && label.length > 1, `${lang} buildLabel missing`);
  }
});

test("shouldClearLocalData clears prior account data on switch and keeps same-account offline data", () => {
  // Same account signing back in keeps offline student data
  assert.equal(shouldClearLocalData("acc_1", { id: "acc_1", role: "student" }), false);
  // Different account (any role) wipes previous account's local data
  assert.equal(shouldClearLocalData("acc_1", { id: "acc_2", role: "student" }), true);
  assert.equal(shouldClearLocalData("acc_1", { id: "acc_2", role: "teacher" }), true);
  // No previous account id recorded: non-student still clears any leftover local student data
  assert.equal(shouldClearLocalData(undefined, { id: "acc_t", role: "teacher" }), true);
  assert.equal(shouldClearLocalData(undefined, { id: "acc_s", role: "student" }), false);
});

test("RIASEC posting picker and match labels exist in English, Tamil and Hindi", () => {
  const keys = ["whoWouldEnjoy", "matchesWhatYouLike", "riasec_R", "riasec_I", "riasec_A", "riasec_S", "riasec_E", "riasec_C"] as const;
  for (const lang of ["en", "ta", "hi"] as LangCode[]) {
    for (const k of keys) {
      assert.ok(STRINGS[lang][k] && STRINGS[lang][k]!.length > 0, `${lang}.${k} missing`);
    }
  }
});

test("deviceCheck formats zero-PII plain-text report and localizes labels in en/ta/hi", () => {
  assert.equal(shortBrowserName("Mozilla/5.0 (Linux; Android 13) Chrome/120.0 Mobile"), "Android Chrome");
  const txt = buildDeviceReportText({
    browser: "Android Chrome",
    standalone: true,
    ramGb: "2 GB",
    storageMb: "12 MB used / 512 MB quota",
    online: false,
    connection: "3g",
    checks: [
      { key: "sw", label: "Service worker", ok: true },
      { key: "ta_tts", label: "Tamil phone voice", ok: false },
    ],
  });
  assert.ok(txt.includes("Browser: Android Chrome"));
  assert.ok(txt.includes("PWA standalone: yes"));
  assert.ok(txt.includes("RAM: 2 GB"));
  assert.ok(txt.includes("- Service worker: PASS"));
  assert.ok(txt.includes("- Tamil phone voice: FAIL"));
  for (const lang of ["en", "ta", "hi"] as LangCode[]) {
    for (const k of ["deviceCheck", "shareDeviceResult", "deviceNoPiiNote", "copied"] as const) {
      assert.ok(STRINGS[lang][k] && STRINGS[lang][k]!.length > 0, `${lang}.${k} missing`);
    }
  }
});
