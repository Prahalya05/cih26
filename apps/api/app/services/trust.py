"""Trust rules on the server. Keep in step with packages/engine/src/trust.ts (same thresholds, same answers).

identity_check  is it really her in the task video (liveness + face-match numbers computed on her phone)
trust_score     how far the video can be trusted as her own live work, from the warning counts (not the skill score)
auto_confirm    may the system confirm the AI's video score itself, or must a teacher look
pay_check       may a donor's money go to her
overrides       the latest teacher override per sub-skill
"""
from __future__ import annotations

import math

IDENTITY_RULE = {"maxFaceDistance": 0.5, "minMatchedShare": 0.6, "livenessRequired": True}
AUTOCONFIRM_RULE = {"minKappa": 0.6, "maxCannotSee": 0.2, "auditShare": 0.1}
PAYCHECK_RULE = {
    "maxIncomeInr": 150_000,
    "minNeedSignals": 2,
    "incomeTolerance": 0.10,
    "needDocs": ["income_certificate", "ration_card_bpl", "scholarship_letter"],
}
OVERRIDE_MIN_REASON = 8

# Same numbers and labels as TRUST_RULE in packages/engine/src/trust.ts (golden.json checks they agree).
TRUST_RULE = {
    "start": 100, "high": 80, "medium": 50,
    "penalty": {
        "screen": {"each": 25, "max": 50, "label": "another phone or screen in view"},
        "multi_face": {"each": 25, "max": 50, "label": "another person in view"},
        "ai_noticed": {"each": 25, "max": 50, "label": "the AI noticed something"},
        "uploaded": {"each": 25, "max": 25, "label": "chosen from the gallery, not filmed live"},
        "tab_away": {"each": 15, "max": 30, "label": "left Disha while filming"},
        "camera_lost": {"each": 10, "max": 20, "label": "camera stopped"},
        "no_hands": {"each": 5, "max": 20, "label": "hands not seen for a while", "per10min": True},
        "dark": {"each": 5, "max": 15, "label": "too dark", "per10min": True},
    },
}


def _count(raw) -> int:
    if isinstance(raw, bool) or not isinstance(raw, (int, float)) or raw != raw or raw in (float("inf"), float("-inf")):
        return 0
    return max(0, min(99, int(raw // 1)))


def trust_score(counts: dict, seconds=None) -> dict:
    """Trust score from warning counts. Separate from the skill score; never changes what was scored for the work.

    seconds: how long the video is. Longer than 10 minutes, small warnings (per10min) count per 10 minutes."""
    counts = counts if isinstance(counts, dict) else {}
    ok_secs = isinstance(seconds, (int, float)) and not isinstance(seconds, bool) and seconds == seconds \
        and seconds not in (float("inf"), float("-inf")) and seconds > 0
    secs = seconds if ok_secs else 0
    minus: dict[str, int] = {}
    why = [f"start at {TRUST_RULE['start']}"]
    score = TRUST_RULE["start"]
    for kind, p in TRUST_RULE["penalty"].items():
        n = _count(counts.get(kind))
        if n == 0:
            continue
        spread = p.get("per10min") is True and secs > 600
        k = math.ceil(n / (secs / 600)) if spread else n
        off = min(p["max"], k * p["each"])
        minus[kind] = off
        score -= off
        cap = f", at most {p['max']}" if k * p["each"] > p["max"] else ""
        times = f"{n} {'time' if n == 1 else 'times'}"
        how = f"{times} in {int(secs // 60)} min, {k} per 10 min" if spread else times
        why.append(f"− {off}: {p['label']} ({how} × {p['each']}{cap})")
    score = max(0, score)
    band = "high" if score >= TRUST_RULE["high"] else "medium" if score >= TRUST_RULE["medium"] else "low"
    why.append(f"= {score} ({band})")
    return {"score": score, "band": band, "minus": minus, "why": why}


def identity_check(x: dict) -> dict:
    liveness = x.get("liveness")
    live = None if not liveness else liveness.get("seen") == liveness.get("asked")
    why = [f"liveness: asked {liveness.get('asked')}, saw {liveness.get('seen')} {'✓' if live else '✗'}" if liveness else "liveness: not done ?"]
    if not x.get("enrolled"):
        why.append("no face enrolled → cannot compare ?")
        return {"status": "unknown", "matched_share": 0, "best_distance": None, "liveness_ok": live, "why": why}
    if x.get("witnessed") is False:
        why.append("face enrolment not witnessed by a teacher → unknown ?")
        return {"status": "unknown", "matched_share": 0, "best_distance": None, "liveness_ok": live, "why": why}
    d = [float(v) for v in x.get("distances") or []]
    sampled = int(x.get("sampled") or 0)
    matched = sum(1 for v in d if v <= IDENTITY_RULE["maxFaceDistance"])
    share = matched / sampled if sampled else 0.0
    best = min(d) if d else None
    why.append(f"face match {matched}/{sampled} frames = {round(share * 100)}% (need ≥ {int(IDENTITY_RULE['minMatchedShare'] * 100)}%)")
    if sampled == 0 or not d:
        status = "unknown"
    elif share >= IDENTITY_RULE["minMatchedShare"] and (live is not False or not IDENTITY_RULE["livenessRequired"]):
        status = "unknown" if live is None and IDENTITY_RULE["livenessRequired"] else "verified"
    else:
        status = "mismatch"
    why.append(f"→ {status}")
    return {"status": status, "matched_share": round(share, 3), "best_distance": best, "liveness_ok": live, "why": why}


def draw_from_id(s: str) -> float:
    """FNV-1a, same as drawFromId in trust.ts."""
    h = 0x811C9DC5
    for ch in s:
        h ^= ord(ch)
        h = (h * 0x01000193) & 0xFFFFFFFF
    return h / 2**32


def auto_confirm(x: dict) -> dict:
    criteria = int(x.get("criteria") or 0)
    kappa = x.get("ai_kappa")
    checks = [
        (f"identity verified ({x.get('identity')})", x.get("identity") == "verified"),
        (f"no integrity flags ({', '.join(x.get('integrity_flags') or []) or 'none'})", not x.get("integrity_flags")),
        (f"no safety notes ({x.get('safety_flags', 0)})", int(x.get("safety_flags") or 0) == 0),
        (f"cannot-see {x.get('cannot_see', 0)}/{criteria} ≤ {int(AUTOCONFIRM_RULE['maxCannotSee'] * 100)}%",
         criteria > 0 and int(x.get("cannot_see") or 0) / criteria <= AUTOCONFIRM_RULE["maxCannotSee"]),
        (f"AI κ {'unknown' if kappa is None else f'{kappa:.2f}'} ≥ {AUTOCONFIRM_RULE['minKappa']}",
         kappa is not None and kappa >= AUTOCONFIRM_RULE["minKappa"]),
        ("not a hazardous task for a minor", not x.get("minor_hazard")),
    ]
    if x.get("trust_score") is not None:
        checks.append((f"trust score {x['trust_score']} ≥ {TRUST_RULE['high']}", x["trust_score"] >= TRUST_RULE["high"]))
    why = [f"{t} {'✓' if ok else '✗'}" for t, ok in checks]
    all_ok = all(ok for _, ok in checks)
    audited = float(x.get("audit_draw", 1)) < AUTOCONFIRM_RULE["auditShare"]
    if all_ok and audited:
        why.append(f"random spot check (draw {x['audit_draw']:.2f} < {AUTOCONFIRM_RULE['auditShare']}) → teacher")
    decision = "auto_confirm" if all_ok and not audited else "teacher"
    why.append("→ confirmed by the system; the teacher can still undo it" if decision == "auto_confirm" else "→ goes to the teacher's queue")
    return {"decision": decision, "why": why}


def overrides(events: list[dict]) -> dict[str, dict]:
    """Latest teacher override per sub-skill: {unit: {level, reason, at}}."""
    out: dict[str, dict] = {}
    for e in sorted(events, key=lambda e: (e["created_at"], e["id"])):
        p = e.get("payload") or {}
        if e["kind"] == "rating" and not e.get("refers_to") and p.get("override") is True:
            unit = e.get("subskill_id") or e.get("skill_id")
            if unit:
                out[unit] = {"level": p.get("level"), "reason": p.get("reason", ""), "at": e["created_at"]}
    return out


def pay_check(x: dict) -> dict:
    s = x["skill"]
    skill_ok = s["level"] >= s["needLevel"] and s["performance"] and not s["overriddenUp"]
    cap = int(x["max_income_inr"]) if x.get("max_income_inr") is not None else PAYCHECK_RULE["maxIncomeInr"]
    verified_set = set(x.get("verified_docs") or [])
    need_docs = [d for d in PAYCHECK_RULE["needDocs"] if d in verified_set]
    home_visit = bool(x.get("home_visit"))
    signals = [*need_docs, *(["home_visit"] if home_visit else [])]
    signals_ok = len(signals) >= PAYCHECK_RULE["minNeedSignals"]

    doc_income = x.get("income_inr")
    phone_income = x.get("phone_income_inr")
    phone_agrees = False
    if doc_income is not None:
        effective_income = doc_income
        if phone_income is not None:
            phone_agrees = (doc_income == 0 and phone_income == 0) or (
                doc_income > 0 and abs(phone_income - doc_income) <= PAYCHECK_RULE["incomeTolerance"] * doc_income
            )
            phone_note = "phone agrees" if phone_agrees else "phone ignored (>10% diff)"
        else:
            phone_note = None
    else:
        effective_income = None
        phone_note = "phone ignored (no verified doc)" if phone_income is not None else None

    income_ok = None if effective_income is None else effective_income <= cap
    need_ok = False if income_ok is False else (True if signals_ok else None)
    ident = x.get("identity", "unknown")
    sig_str = ", ".join(signals) if signals else "none"
    need_detail = (
        f"signals {len(signals)}/{PAYCHECK_RULE['minNeedSignals']} ({sig_str}); "
        f"verified income ₹{f'{effective_income:,}' if effective_income is not None else '?'} ≤ ₹{cap:,}"
        + (f" ({phone_note})" if phone_note else "")
    )
    checks = [
        {"name": "skill", "ok": skill_ok,
         "detail": f"level {s['level']} ≥ {s['needLevel']}, shown by her own work"
                   + ("" if s["performance"] else " (no performance evidence)")
                   + (" (raised by override: not proof)" if s["overriddenUp"] else "")},
        {"name": "need", "ok": need_ok, "detail": need_detail},
        {"name": "consent", "ok": bool(x.get("consent_share")), "detail": "her family agreed to share her proof with funders"},
        {"name": "identity", "ok": True if ident in ("verified", "not_needed") else (False if ident == "mismatch" else None),
         "detail": f"the person in her task video is her ({ident})"},
        {"name": "once", "ok": not x.get("already_paid"), "detail": "not already paid for this milestone"},
    ]
    reasons: list[dict] = []
    if skill_ok:
        reasons.append({"key": "pc_r_skill_ok", "params": {"level": s["level"], "needLevel": s["needLevel"]}})
    elif s["overriddenUp"]:
        reasons.append({"key": "pc_r_skill_override"})
    elif not s["performance"]:
        reasons.append({"key": "pc_r_skill_no_perf"})
    else:
        reasons.append({"key": "pc_r_skill_low", "params": {"level": s["level"], "needLevel": s["needLevel"]}})

    reasons.append({"key": "pc_r_need_signals", "params": {"count": len(signals), "min": PAYCHECK_RULE["minNeedSignals"]}})
    for d in need_docs:
        reasons.append({"key": f"pc_r_sig_{d}"})
    if home_visit:
        reasons.append({"key": "pc_r_sig_home_visit"})

    if doc_income is not None:
        reasons.append({"key": "pc_r_income_ok" if income_ok else "pc_r_income_high",
                        "params": {"income": f"{doc_income:,}", "cap": f"{cap:,}"}})
        if phone_income is not None:
            reasons.append({"key": "pc_r_phone_agrees" if phone_agrees else "pc_r_phone_mismatch",
                            "params": {"phone": f"{phone_income:,}"}})
    elif phone_income is not None:
        reasons.append({"key": "pc_r_phone_ignored", "params": {"phone": f"{phone_income:,}"}})
    else:
        reasons.append({"key": "pc_r_income_missing", "params": {"cap": f"{cap:,}"}})

    reasons.append({"key": "pc_r_consent_ok" if x.get("consent_share") else "pc_r_consent_no"})
    reasons.append({"key": f"pc_r_identity_{ident}"})
    reasons.append({"key": "pc_r_once_no" if x.get("already_paid") else "pc_r_once_ok"})

    ok = all(c["ok"] is True for c in checks)
    why = [f"{c['name']}: {c['detail']} {'?' if c['ok'] is None else '✓' if c['ok'] else '✗'}" for c in checks]
    why.append("→ may be paid" if ok else "→ hold: not every check passed")
    return {"ok": ok, "checks": checks, "why": why, "reasons": reasons}
