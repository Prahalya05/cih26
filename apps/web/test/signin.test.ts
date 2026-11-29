import assert from "node:assert/strict";
import { test } from "node:test";
import type { AccountRole } from "../src/lib/auth.ts";
import { ROLE_LABEL_KEY, roleMismatchFromOtp, type OtpSent } from "../src/lib/signin.ts";
import { STRINGS, type LangCode, type StringKey } from "../src/lib/i18n.ts";

const ROLES: AccountRole[] = ["student", "teacher", "funder", "employer"];

function format(lang: LangCode, key: StringKey, vars?: Record<string, string | number>): string {
  let s = STRINGS[lang][key] ?? STRINGS.en[key] ?? key;
  if (vars) for (const [k, v] of Object.entries(vars)) s = s.replaceAll(`{${k}}`, String(v));
  return s;
}

test("roleMismatchFromOtp stops before code entry for every role mismatch pair", () => {
  for (const known of ROLES) {
    for (const picked of ROLES) {
      const otp: OtpSent = {
        sent_to: "98•••••210",
        kind: "phone",
        new_account: false,
        known_role: known,
        delivery: "demo",
        minutes: 10,
        demo_code: "123456",
      };
      const mismatch = roleMismatchFromOtp(otp, picked);
      if (known === picked) {
        assert.equal(mismatch, null, `${known} matching ${picked} should proceed`);
      } else {
        assert.equal(mismatch, known, `${known} vs ${picked} should stop and report ${known}`);
      }
    }
  }

  // New accounts have no known_role and proceed normally
  const fresh: OtpSent = { sent_to: "98•••••210", kind: "phone", new_account: true, delivery: "demo", minutes: 10 };
  for (const picked of ROLES) assert.equal(roleMismatchFromOtp(fresh, picked), null);
});

test("mismatch message and both action buttons render cleanly in English, Tamil and Hindi", () => {
  for (const lang of ["en", "ta", "hi"] as LangCode[]) {
    for (const known of ROLES) {
      for (const picked of ROLES) {
        if (known === picked) continue;
        for (const kind of ["kindNumber", "kindEmail"] as const) {
          const msg = format(lang, "roleMismatchMsg", {
            kind: format(lang, kind),
            known: format(lang, ROLE_LABEL_KEY[known]),
            picked: format(lang, ROLE_LABEL_KEY[picked]),
          });
          const btnDiff = format(lang, "useDifferentLogin", { role: format(lang, ROLE_LABEL_KEY[picked]) });
          const btnKnown = format(lang, "signInAsRole", { role: format(lang, ROLE_LABEL_KEY[known]) });
          assert.ok(msg.length > 10 && !msg.includes("{"), `${lang} ${known}->${picked} msg: ${msg}`);
          assert.ok(btnDiff.length > 5 && !btnDiff.includes("{"), `${lang} btnDiff: ${btnDiff}`);
          assert.ok(btnKnown.length > 5 && !btnKnown.includes("{"), `${lang} btnKnown: ${btnKnown}`);
        }
      }
    }
  }
});
