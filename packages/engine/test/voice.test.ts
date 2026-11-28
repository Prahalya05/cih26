import assert from "node:assert/strict";
import { test } from "node:test";
import { lookupManifestAudio, resolveSpeakSource, summarizeVoiceCapabilities } from "../src/index.ts";

test("manifest lookup returns /audio/<file> when present and null otherwise", () => {
  const manifest = { "ta/welcome": "ta/welcome.wav", "hi/welcome": "hi/welcome.wav", "en/welcome": "en/welcome.wav" };
  assert.equal(lookupManifestAudio(manifest, "ta", "welcome"), "/audio/ta/welcome.wav");
  assert.equal(lookupManifestAudio(manifest, "hi", "welcome"), "/audio/hi/welcome.wav");
  assert.equal(lookupManifestAudio(manifest, "ta", "missing"), null);
  assert.equal(lookupManifestAudio(manifest, "ta", undefined), null);
  assert.equal(lookupManifestAudio(null, "ta", "welcome"), null);
});

test("voice fallback order: recorded -> local_tts -> server_tts -> text_fallback", () => {
  const manifest = { "ta/welcome": "ta/welcome.wav" };
  // 1. Recorded prompt wins even when offline and no local voice
  assert.equal(resolveSpeakSource({ manifest, lang: "ta", key: "welcome", hasLocalVoice: false, online: false }), "recorded");
  // 2. Local TTS when no recorded prompt and local voice is installed
  assert.equal(resolveSpeakSource({ manifest, lang: "ta", key: "other", hasLocalVoice: true, online: false }), "local_tts");
  // 3. Server TTS when no recorded prompt, no local voice, and online
  assert.equal(resolveSpeakSource({ manifest, lang: "ta", key: "other", hasLocalVoice: false, online: true }), "server_tts");
  // 4. Text fallback when none work
  assert.equal(resolveSpeakSource({ manifest, lang: "ta", key: "other", hasLocalVoice: false, online: false }), "text_fallback");
});

test("voice capabilities summary detects when no speech output works", () => {
  assert.equal(summarizeVoiceCapabilities({
    tamilVoice: false, localVoice: false, liveDictation: false, serverSpeech: false, microphone: false,
  }).anySpeechOut, false);
  assert.equal(summarizeVoiceCapabilities({
    tamilVoice: true, localVoice: true, liveDictation: true, serverSpeech: false, microphone: true,
  }).anySpeechOut, true);
});
