// Pure voice manifest lookup and fallback-order helpers (shared between web app and engine tests).

export type SpeakSource = "recorded" | "local_tts" | "server_tts" | "text_fallback";

export function lookupManifestAudio(
  manifest: Record<string, string> | null | undefined,
  lang: string,
  key?: string,
): string | null {
  if (!key || !manifest) return null;
  const file = manifest[`${lang}/${key}`];
  return file ? `/audio/${file}` : null;
}

export function resolveSpeakSource(opts: {
  manifest?: Record<string, string> | null;
  lang: string;
  key?: string;
  hasLocalVoice: boolean;
  online: boolean;
}): SpeakSource {
  if (lookupManifestAudio(opts.manifest, opts.lang, opts.key)) return "recorded";
  if (opts.hasLocalVoice) return "local_tts";
  if (opts.online) return "server_tts";
  return "text_fallback";
}

export interface VoiceCapabilities {
  tamilVoice: boolean;
  localVoice: boolean;
  liveDictation: boolean;
  serverSpeech: boolean;
  microphone: boolean;
  anySpeechOut: boolean;
}

export function summarizeVoiceCapabilities(opts: {
  tamilVoice: boolean;
  localVoice: boolean;
  liveDictation: boolean;
  serverSpeech: boolean;
  microphone: boolean;
  hasRecordedPrompts?: boolean;
}): VoiceCapabilities {
  const anySpeechOut = Boolean(opts.hasRecordedPrompts || opts.localVoice || opts.serverSpeech);
  return {
    tamilVoice: opts.tamilVoice,
    localVoice: opts.localVoice,
    liveDictation: opts.liveDictation,
    serverSpeech: opts.serverSpeech,
    microphone: opts.microphone,
    anySpeechOut,
  };
}

/** Returns sorted unique language codes (e.g. ["en", "hi", "ta"]) covered in the audio manifest. */
export function recordedLanguagesFromManifest(manifest: Record<string, string> | null | undefined): string[] {
  if (!manifest) return [];
  const langs = new Set<string>();
  for (const key of Object.keys(manifest)) {
    const [lang] = key.split("/");
    if (lang) langs.add(lang);
  }
  return [...langs].sort();
}
