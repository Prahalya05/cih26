"""Generate offline recorded voice prompts for the 30 most-used screen strings in Tamil, Hindi and English.

Calls POST /v1/tts once per (lang, prompt_key), writes WAV files to apps/web/public/audio/<lang>/<key>.wav,
and updates apps/web/public/audio/manifest.json so apps/web/src/lib/speech.ts plays them offline.

Usage:
    python scripts/gen_voice_prompts.py --api-url http://localhost:8000 --token <DEVICE_TOKEN>
    python scripts/gen_voice_prompts.py --local          # uses app.adapters.gemini_tts directly
    python scripts/gen_voice_prompts.py --check          # verifies all 30 i18n keys exist in ta, hi, en
"""
from __future__ import annotations

import argparse
import json
import re
import sys
from pathlib import Path

import httpx

ROOT = Path(__file__).resolve().parents[1]
I18N_PATH = ROOT / "apps" / "web" / "src" / "lib" / "i18n.ts"
AUDIO_DIR = ROOT / "apps" / "web" / "public" / "audio"
MANIFEST_PATH = AUDIO_DIR / "manifest.json"

# 30 most-used screen prompts: (audioKey used in SpeakButton, i18n key in apps/web/src/lib/i18n.ts)
TOP_30_PROMPTS: list[tuple[str, str]] = [
    ("welcome", "tagline"),
    ("who", "whoIsUsing"),
    ("pick_picture", "pickPicture"),
    ("consent", "consentBody"),
    ("facts_hint", "factsHint"),
    ("what_doing", "whatDoing"),
    ("can_you_read", "canYouRead"),
    ("talk_hint", "talkHint"),
    ("who_are_you", "whoAreYou"),
    ("opp_title", "oppTitle"),
    ("opp_hint", "oppHint"),
    ("my_resume", "myResume"),
    ("my_docs", "myDocs"),
    ("pay_check_title", "payCheckTitle"),
    ("pay_check_hint", "payCheckHint"),
    ("voice_sample", "voiceSamplePhrase"),
    ("voice_fallback", "voiceTextFallback"),
    ("continue", "continue"),
    ("back", "back"),
    ("skip", "skip"),
    ("save", "save"),
    ("strengths", "strengths"),
    ("careers", "careers"),
    ("schemes", "schemes"),
    ("opportunities", "next"),
    ("apply", "apply"),
    ("learn_title", "learnTitle"),
    ("jobs_title", "jobsTitle"),
    ("privacy", "privacy"),
    ("done", "done"),
]

LANGS = ("ta", "hi", "en")


def extract_i18n_strings(text: str) -> dict[str, dict[str, str]]:
    """Extract en, ta, hi string maps from apps/web/src/lib/i18n.ts."""
    out: dict[str, dict[str, str]] = {}
    blocks = {
        "en": re.search(r"const en\s*=\s*\{(.*?)\n\};", text, re.S),
        "ta": re.search(r"const ta(?::[^=]+)?\s*=\s*\{(.*?)\n\};", text, re.S),
        "hi": re.search(r"const hi(?::[^=]+)?\s*=\s*\{(.*?)\n\};", text, re.S),
    }
    pair_re = re.compile(r'^\s*([A-Za-z0-9_]+):\s*"((?:\\.|[^"\\])*)"', re.M)
    for lang, m in blocks.items():
        if not m:
            raise RuntimeError(f"Could not find {lang} block in {I18N_PATH}")
        out[lang] = {k: bytes(v, "utf-8").decode("unicode_escape") for k, v in pair_re.findall(m.group(1))}
    return out


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--api-url", default="http://127.0.0.1:8000")
    ap.add_argument("--token", default="", help="Device bearer token for /v1/tts")
    ap.add_argument("--local", action="store_true", help="Call app.adapters.gemini_tts.speak directly")
    ap.add_argument("--force", action="store_true", help="Re-generate files that already exist")
    ap.add_argument("--check", action="store_true", help="Only verify all 30 keys exist in i18n.ts")
    args = ap.parse_args()

    strings = extract_i18n_strings(I18N_PATH.read_text(encoding="utf-8"))
    missing = [f"{lang}.{ikey}" for _, ikey in TOP_30_PROMPTS for lang in LANGS if ikey not in strings[lang]]
    if missing:
        print("Missing i18n keys:", ", ".join(missing), file=sys.stderr)
        return 1
    if args.check:
        print(f"ok: all {len(TOP_30_PROMPTS)} prompts present in {', '.join(LANGS)}")
        return 0

    manifest = json.loads(MANIFEST_PATH.read_text(encoding="utf-8")) if MANIFEST_PATH.exists() else {"files": {}}
    files: dict[str, str] = manifest.get("files") or {}

    if args.local:
        sys.path.insert(0, str(ROOT / "apps" / "api"))
        from app.adapters import gemini_tts  # noqa: E402

    headers = {"Authorization": f"Bearer {args.token}"} if args.token else {}
    generated = 0
    for lang in LANGS:
        (AUDIO_DIR / lang).mkdir(parents=True, exist_ok=True)
        for audio_key, i18n_key in TOP_30_PROMPTS:
            rel = f"{lang}/{audio_key}.wav"
            dest = AUDIO_DIR / rel
            mkey = f"{lang}/{audio_key}"
            if dest.exists() and not args.force:
                files[mkey] = rel
                continue
            prompt_text = strings[lang][i18n_key][:400]
            if args.local:
                wav = gemini_tts.speak(prompt_text, lang)
            else:
                r = httpx.post(f"{args.api_url.rstrip('/')}/v1/tts", json={"text": prompt_text, "lang": lang},
                               headers=headers, timeout=30.0)
                r.raise_for_status()
                wav = r.content
            dest.write_bytes(wav)
            files[mkey] = rel
            generated += 1

    MANIFEST_PATH.write_text(
        json.dumps({"_comment": "Recorded offline prompts generated by scripts/gen_voice_prompts.py", "files": dict(sorted(files.items()))},
                   ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
    )
    print(f"ok: {generated} generated, {len(files)} entries in {MANIFEST_PATH.relative_to(ROOT)}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
