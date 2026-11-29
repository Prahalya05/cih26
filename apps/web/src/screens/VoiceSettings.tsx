// Voice self-test screen in Settings: checks Tamil voice, live dictation, server speech and microphone,
// plays a sample prompt, records a short phrase and shows the transcript (with text fallback when none work).

import { useEffect, useRef, useState } from "react";
import type { Go } from "../App";
import { Button, Card, Pill, Screen } from "../components/ui";
import { Icon } from "../components/Icon";
import { useT } from "../lib/i18n";
import { apiFetch } from "../lib/api";
import { getRecordedLanguages, getVoiceCapabilities, Recorder, speakWithResult, type SpeakSource } from "../lib/speech";

export default function VoiceSettings({ go }: { go: Go }) {
  const { t, lang } = useT();
  const [caps, setCaps] = useState(() => getVoiceCapabilities(lang));
  const [recordedLangs, setRecordedLangs] = useState<string[]>([]);
  const [sampleSource, setSampleSource] = useState<SpeakSource | null>(null);
  const [recording, setRecording] = useState(false);
  const [transcript, setTranscript] = useState("");
  const [micError, setMicError] = useState("");
  const recRef = useRef<Recorder | null>(null);

  useEffect(() => {
    setCaps(getVoiceCapabilities(lang));
    void getRecordedLanguages().then((langs) => {
      setRecordedLangs(langs);
      setCaps(getVoiceCapabilities(lang));
    });
    if (!("speechSynthesis" in window)) return;
    const update = () => setCaps(getVoiceCapabilities(lang));
    speechSynthesis.addEventListener("voiceschanged", update);
    return () => speechSynthesis.removeEventListener("voiceschanged", update);
  }, [lang]);

  const playSample = () => {
    const res = speakWithResult(t("voiceSamplePhrase"), lang, "voice_sample");
    setSampleSource(res.source);
  };

  const stopRec = async () => {
    setRecording(false);
    const rec = recRef.current;
    if (!rec) return;
    const blob = await rec.stop();
    if (!transcript && navigator.onLine && blob.size > 0) {
      const form = new FormData();
      form.append("audio", blob, "sample.webm");
      form.append("lang", lang);
      try {
        const res = await apiFetch("/v1/stt", { method: "POST", body: form });
        if (res.ok) {
          const j = (await res.json()) as { text?: string };
          if (j.text) setTranscript(j.text);
        }
      } catch { /* offline or server STT unavailable */ }
    }
  };

  const startRec = async () => {
    setMicError("");
    setTranscript("");
    if (!Recorder.supported()) { setMicError(t("voiceNoMic")); return; }
    const rec = new Recorder();
    recRef.current = rec;
    try {
      await rec.start(5, () => { void stopRec(); }, { lang, onText: (txt) => setTranscript(txt) });
      setRecording(true);
    } catch {
      setMicError(t("voiceNoMic"));
      setRecording(false);
    }
  };

  const noneWork = !caps.anySpeechOut && !caps.microphone && !caps.liveDictation;

  return (
    <Screen title={t("voiceSettings")} onBack={() => go({ name: "account" })}>
      {(!caps.anySpeechOut || noneWork || sampleSource === "text_fallback") && (
        <Card className="border-sun/60 bg-sun-soft text-sm text-warn">
          <p className="font-bold">{t("voiceNoneTitle")}</p>
          <p className="mt-1">{t("voiceTextFallback")}</p>
        </Card>
      )}

      <Card className="flex flex-col gap-2">
        <p className="font-bold">{t("voiceChecksTitle")}</p>
        {[
          [t("voiceCapTamil"), caps.tamilVoice],
          [t("voiceCapDictation"), caps.liveDictation],
          [t("voiceCapServer"), caps.serverSpeech],
          [t("voiceCapMic"), caps.microphone],
        ].map(([label, ok]) => (
          <div key={String(label)} className="flex items-center justify-between border-b border-line/60 py-1.5 text-sm last:border-0">
            <span>{label}</span>
            <Pill tone={ok ? "good" : "neutral"}>{ok ? `✓ ${t("voiceYes")}` : `✗ ${t("voiceNo")}`}</Pill>
          </div>
        ))}
        <div className="flex items-center justify-between py-1.5 text-sm">
          <span>{t("voiceCapRecorded")}</span>
          <Pill tone={recordedLangs.length ? "good" : "neutral"}>
            {recordedLangs.length ? `✓ ${recordedLangs.join(", ")}` : `✗ ${t("voiceRecordedNone")}`}
          </Pill>
        </div>
      </Card>

      <Card className="flex flex-col gap-3">
        <p className="font-bold">{t("voiceTestPlayTitle")}</p>
        <p className="text-sm text-muted">“{t("voiceSamplePhrase")}”</p>
        <Button kind="soft" onClick={playSample}><Icon name="speaker" className="size-5" />{t("voicePlaySample")}</Button>
        {sampleSource && (
          <p className="text-xs font-semibold text-muted">
            {t(`voiceSource_${sampleSource}` as "voiceSource_recorded")}
          </p>
        )}
      </Card>

      <Card className="flex flex-col gap-3">
        <p className="font-bold">{t("voiceTestMicTitle")}</p>
        <Button kind={recording ? "primary" : "soft"} onClick={() => (recording ? void stopRec() : void startRec())}>
          <Icon name={recording ? "stop" : "mic"} className="size-5" />
          {recording ? t("voiceStopRec") : t("voiceStartRec")}
        </Button>
        {micError && <p className="rounded-lg bg-sun-soft p-2 text-xs text-warn">{micError}</p>}
        {transcript && (
          <div className="rounded-xl bg-paper p-3 text-sm">
            <p className="eyebrow mb-1">{t("voiceTranscript")}</p>
            <p>{transcript}</p>
          </div>
        )}
      </Card>
    </Screen>
  );
}
