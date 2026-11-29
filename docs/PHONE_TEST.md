# Low-End Android Phone Test Checklist

Use this checklist before a pilot to verify Disha on a real budget Android phone (2–4 GB RAM, Android Chrome, 2G/3G/4G or intermittent Wi-Fi).

Open **Account → Device check** inside the app to capture browser, RAM, storage, connection, and pass/fail feature status as plain text (no personal data is included).

---

## 1. Install as PWA
- [ ] Open the live URL in Android Chrome.
- [ ] Confirm **Add to Home screen / Install app** appears (or install from Chrome menu `⋮`).
- [ ] Launch Disha from the home-screen icon and confirm it opens standalone without the browser address bar.
- [ ] Open **Account → Device check** and verify `PWA standalone: yes` and `Service worker: pass`.

## 2. Offline start (airplane mode)
- [ ] Turn on **Airplane mode** (Wi-Fi and mobile data off).
- [ ] Force-close Disha and reopen it from the home-screen icon.
- [ ] Confirm the app shell loads without a browser "No internet" screen.
- [ ] Confirm an existing signed-in student's saved screens and **Results** open from IndexedDB.

## 3. Tamil voice (all three speech fallbacks)
- [ ] Switch language to **த (Tamil)** and open **Account → Voice settings**.
- [ ] **Fallback 1 — Recorded audio:** If `/audio/manifest.json` has `ta` recordings, tap **Play sample** offline and confirm `Source: recorded`.
- [ ] **Fallback 2 — Phone local TTS:** If Tamil TTS is installed on the phone (`Tamil voice installed: Works`), test **Play sample** offline without recordings and confirm it speaks.
- [ ] **Fallback 3 — Server TTS (`/v1/tts`):** On a phone without a Tamil voice and without recorded prompts, turn data back on and tap **Play sample**; confirm `Source: server_tts` plays audio.
- [ ] **Fallback 4 — Text fallback:** With no recorded prompt, no local Tamil voice, and offline, confirm the yellow text-fallback banner appears cleanly instead of failing silently.

## 4. Live dictation
- [ ] On **Account → Voice settings** (or **Talk** screen), tap **Start recording / Speak** and say a short phrase in Tamil, Hindi, or English.
- [ ] Confirm either live `SpeechRecognition` transcript appears or the recorded audio is transcribed via `/v1/stt` when online.

## 5. Video upload and gallery pick
- [ ] Open a **Work sample** (e.g. stitching or drawing) as a student with `photos` consent enabled.
- [ ] Confirm **Video rules** appears before filming.
- [ ] Test **Gallery / file pick** (upload a short photo/video from device storage).
- [ ] Test **Camera recording** (if supported) and verify face-blur runs without crashing the browser tab.

## 6. Face enrolment and finger-count check
- [ ] On a student work sample requiring identity, start **Face enrolment** (witnessed by a teacher phone if under 18 / required).
- [ ] Confirm the **liveness / finger-count challenge** (`POST /v2/identity/challenge`) loads, accepts the camera frames, and completes without freezing on low RAM.

## 7. Sync back after airplane mode
- [ ] While **offline** (Airplane mode on), answer 1–2 questions or facts on a student profile.
- [ ] Turn **Airplane mode off**.
- [ ] Wait a few seconds (or trigger sync / reopen the app) and confirm the new answers appear on the **Teacher** view or survive a fresh sign-in on another device.

## 8. Sign-in on each role
- [ ] **Student:** Sign in with phone/email + OTP + class code (or online classroom); confirm **Home**, **Learn**, **Resume**, **Account** tabs appear.
- [ ] **Teacher:** Sign in with teacher code (or online); confirm **Class**, **Courses**, **Jobs**, **Account** tabs appear (never student Home).
- [ ] **Funder (Donor):** Sign in (requires admin approval on `/admin`); confirm **Payouts**, **How it decides**, **Account** tabs appear.
- [ ] **Employer:** Sign in (requires admin approval on `/admin`); confirm **Jobs**, **How it decides**, **Account** tabs appear.
- [ ] **Mismatch guard:** Try signing in with an existing student number while picking **Teacher**; confirm the Tamil/Hindi/English mismatch prompt stops before code entry.

## 9. Share device check result
- [ ] Open **Account → Device check**.
- [ ] Tap **Share result as text** (or **Copy**), paste into your test log / WhatsApp group, and confirm no names, phone numbers, or student IDs appear in the output.
