import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { test } from "node:test";
import { recordedLanguagesFromManifest } from "../../../packages/engine/src/voice.ts";
import { STRINGS, type LangCode } from "../src/lib/i18n.ts";

const AUDIO_DIR = resolve(import.meta.dirname, "../public/audio");

test("every listed prompt in audio/manifest.json has a corresponding audio file on disk", () => {
  const manifest = JSON.parse(readFileSync(resolve(AUDIO_DIR, "manifest.json"), "utf8")) as {
    files?: Record<string, string>;
  };
  const files = manifest.files ?? {};
  for (const [key, rel] of Object.entries(files)) {
    const target = resolve(AUDIO_DIR, rel);
    assert.ok(existsSync(target), `Missing audio file for ${key}: ${target}`);
  }
});

test("recordedLanguagesFromManifest reports covered languages and VoiceSettings strings exist", () => {
  assert.deepEqual(recordedLanguagesFromManifest({}), []);
  assert.deepEqual(
    recordedLanguagesFromManifest({ "ta/welcome": "ta/welcome.wav", "hi/welcome": "hi/welcome.wav", "en/welcome": "en/welcome.wav" }),
    ["en", "hi", "ta"],
  );
  for (const lang of ["en", "ta", "hi"] as LangCode[]) {
    assert.ok(STRINGS[lang].voiceCapRecorded, `${lang}.voiceCapRecorded missing`);
    assert.ok(STRINGS[lang].voiceRecordedNone, `${lang}.voiceRecordedNone missing`);
  }
});
