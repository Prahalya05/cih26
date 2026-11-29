"""Opt-in profile publishing with strict allow-list, minor protection, guardian OTP, and unguessable public slugs.

Rules (rule.publish, guard.publish):
  - Off by default; requires consent scope 'publish_profile'.
  - Under 18 (or unknown age): NEVER 'public'; 'verified_partners' at most, and only with guardian consent.
  - Snapshot built strictly on the server from an allow-list (extra='forbid' rejects client-injected fields).
  - Public view (GET /v2/public/profile/{slug}): 128-bit slug, X-Robots-Tag: noindex, Cache-Control: no-store,
    rate-limited, aggregate view counts only, no slug logged.
"""
from __future__ import annotations

import hashlib
import hmac
import secrets
from datetime import datetime, timedelta, timezone
from typing import Literal

from fastapi import APIRouter, Depends, Header, HTTPException, Response
from psycopg.types.json import Jsonb
from pydantic import BaseModel, ConfigDict, Field

from .. import auth, db, kb, settings
from ..auth import Device
from ..ratelimit import limit
from ..services import tracing

router = APIRouter(prefix="/v2", tags=["publish"])

Visibility = Literal["private", "school", "verified_partners", "public"]
RIASEC_LABELS = {"R": "Hands-on", "I": "Curious", "A": "Creative", "S": "Helping", "E": "Leading", "C": "Organised"}
OTP_TTL_MIN = 10
OTP_MAX_TRIES = 5


class PublishIn(BaseModel):
    model_config = ConfigDict(extra="forbid")
    student_id: str = Field(min_length=1, max_length=64)
    visibility: Visibility
    avatar: str | None = Field(None, max_length=8)
    interest_tags: list[str] = Field(default_factory=list, max_length=6)


class PublishedSnapshot(BaseModel):
    model_config = ConfigDict(extra="forbid")
    handle: str
    avatar: str
    district: str | None = None
    age_band: Literal["under_18", "18_plus", "unknown"]
    verified_skills: list[dict]
    interest_tags: list[str]
    school: str | None = None
    contact_note: str = "Contact through school"


class GuardianOtpIn(BaseModel):
    model_config = ConfigDict(extra="forbid")
    student_id: str = Field(min_length=1, max_length=64)
    phone: str = Field(min_length=6, max_length=32)


class GuardianOtpVerifyIn(BaseModel):
    model_config = ConfigDict(extra="forbid")
    student_id: str = Field(min_length=1, max_length=64)
    code: str = Field(min_length=4, max_length=12)


def _pseudonym(student_id: str) -> str:
    return "S-" + hmac.new(settings.AUTH_SECRET.encode("utf-8"), student_id.encode("utf-8"), hashlib.sha256).hexdigest()[:6].upper()


def _is_minor(birth_year: int | None, now_year: int | None = None) -> tuple[bool, Literal["under_18", "18_plus", "unknown"]]:
    if birth_year is None:
        return True, "unknown"
    yr = now_year or datetime.now(tz=timezone.utc).year
    if yr - birth_year >= 19:
        return False, "18_plus"
    return True, "under_18"


def build_snapshot(student: dict, school_name: str | None, events: list[dict],
                   avatar: str | None, interest_tags: list[str], is_minor: bool, age_band: Literal["under_18", "18_plus", "unknown"]) -> PublishedSnapshot:
    now_ms = datetime.now(tz=timezone.utc).timestamp() * 1000
    prof = tracing.fold_events(events, {"now": now_ms, "items": kb.items(), "rubrics": kb.rubrics()})
    subs = kb.graph().get("subskills", {})
    skills_kb = kb.skills()
    verified_skills = []
    for uid, u in sorted(prof["units"].items(), key=lambda kv: (-kv[1]["level"], -kv[1]["confidence"], kv[0])):
        if not u["performance"] or u["level"] < 2:
            continue
        meta = subs.get(uid) or skills_kb.get(uid) or {}
        verified_skills.append({
            "id": uid,
            "name": (meta.get("name") or {}).get("en", uid),
            "level": u["level"],
            "strong": bool(u["strong"]),
        })
    clean_tags = [RIASEC_LABELS.get(t, t) for t in interest_tags if t in RIASEC_LABELS or t in RIASEC_LABELS.values()][:6]
    return PublishedSnapshot(
        handle=_pseudonym(student["id"]),
        avatar=(avatar or "🧑")[:8],
        district=student.get("district"),
        age_band=age_band,
        verified_skills=verified_skills[:10],
        interest_tags=clean_tags,
        school=None if is_minor else school_name,
        contact_note="Contact through school",
    )


def _check_publish_rules(con, student: dict, visibility: Visibility, is_minor: bool) -> None:
    if visibility == "private":
        return
    consent = con.execute(
        "select scopes, method from consent where student_id = %s and revoked_at is null order by granted_at desc limit 1",
        (student["id"],)).fetchone()
    if not consent or "publish_profile" not in (consent["scopes"] or []):
        raise HTTPException(403, {"rule": "guard.publish", "message": "publish_profile consent is required"})
    if is_minor:
        if visibility == "public":
            raise HTTPException(403, {"rule": "rule.publish", "message": "Minors cannot publish publicly; verified_partners is the maximum"})
        if visibility == "verified_partners":
            gotp = con.execute("select verified_at from guardian_otp where student_id = %s", (student["id"],)).fetchone()
            otp_ok = bool(gotp and gotp.get("verified_at") is not None)
            if consent["method"] != "paper_form" and not otp_ok:
                raise HTTPException(403, {"rule": "rule.publish", "message": "Guardian consent (paper form or verified guardian OTP) is required for minors"})


def _load_student_and_events(con, student_id: str) -> tuple[dict, str | None, list[dict]]:
    from .v2 import _row_to_event
    st = con.execute("select id, school_id, district, birth_year from student where id = %s", (student_id,)).fetchone()
    if not st:
        raise HTTPException(404, "Sync this student first")
    school = con.execute("select name from school where id = %s", (st["school_id"],)).fetchone() if st["school_id"] else None
    rows = con.execute("select * from evidence_event where student_id = %s order by created_at, id", (student_id,)).fetchall()
    return dict(st), (school["name"] if school else None), [_row_to_event(r) for r in rows]


def refresh_published_snapshots(con, student_ids: set[str]) -> None:
    """Rebuild allow-listed snapshots for any published students whose evidence state just changed."""
    if not student_ids:
        return
    rows = con.execute(
        "select student_id, snapshot from published_profile where student_id = any(%s)",
        (sorted(student_ids),),
    ).fetchall()
    for r in rows:
        sid = r["student_id"]
        old_snap = r["snapshot"] or {}
        st, school_name, events = _load_student_and_events(con, sid)
        is_minor, age_band = _is_minor(st.get("birth_year"))
        snap = build_snapshot(
            st, school_name, events,
            old_snap.get("avatar"), list(old_snap.get("interest_tags") or []),
            is_minor, age_band,
        )
        con.execute(
            "update published_profile set snapshot = %s, is_minor = %s, updated_at = now() where student_id = %s",
            (Jsonb(snap.model_dump()), is_minor, sid),
        )


@router.post("/profile/publish/preview", summary="Build an exact allow-listed preview of what others will see")
def preview_publish(body: PublishIn, dev: Device = Depends(auth.school_member)):
    with db.connect(dev.schools) as con:
        auth.check_student_access(con, dev, body.student_id)
        st, school_name, events = _load_student_and_events(con, body.student_id)
    is_minor, age_band = _is_minor(st.get("birth_year"))
    snap = build_snapshot(st, school_name, events, body.avatar, body.interest_tags, is_minor, age_band)
    return {"visibility": body.visibility, "is_minor": is_minor, "snapshot": snap.model_dump()}


@router.post("/profile/publish", summary="Publish or unpublish a student's allow-listed profile snapshot")
def publish_profile(body: PublishIn, dev: Device = Depends(auth.school_member)):
    with db.connect(dev.schools) as con:
        auth.check_student_access(con, dev, body.student_id)
        st, school_name, events = _load_student_and_events(con, body.student_id)
        is_minor, age_band = _is_minor(st.get("birth_year"))
        if body.visibility == "private":
            con.execute("delete from published_profile where student_id = %s", (body.student_id,))
            return {"ok": True, "visibility": "private", "slug": None}
        _check_publish_rules(con, st, body.visibility, is_minor)
        snap = build_snapshot(st, school_name, events, body.avatar, body.interest_tags, is_minor, age_band)
        old = con.execute("select slug from published_profile where student_id = %s", (body.student_id,)).fetchone()
        slug = old["slug"] if old else secrets.token_urlsafe(16)
        con.execute(
            "insert into published_profile(student_id, school_id, slug, visibility, snapshot, is_minor, updated_at) "
            "values (%s, %s, %s, %s, %s, %s, now()) "
            "on conflict (student_id) do update set visibility = excluded.visibility, snapshot = excluded.snapshot, "
            "is_minor = excluded.is_minor, updated_at = now()",
            (body.student_id, st["school_id"], slug, body.visibility, Jsonb(snap.model_dump()), is_minor))
        return {"ok": True, "visibility": body.visibility, "slug": slug, "snapshot": snap.model_dump()}


@router.delete("/profile/publish/{student_id}", summary="Instant unpublish of a student's profile")
def unpublish_profile(student_id: str, dev: Device = Depends(auth.school_member)):
    with db.connect(dev.schools) as con:
        auth.check_student_access(con, dev, student_id)
        con.execute("delete from published_profile where student_id = %s", (student_id,))
    return {"ok": True}


@router.post("/consent/guardian-otp", summary="Send a guardian OTP for minor consent (stores only HMAC, never raw phone)",
             dependencies=[Depends(limit("guardian_otp", per_minute=10))])
def send_guardian_otp(body: GuardianOtpIn, dev: Device = Depends(auth.school_member)):
    from ..adapters import sms
    from .accounts import login_hash, normalise
    kind, norm = normalise(body.phone)
    if kind != "phone":
        raise HTTPException(400, "Enter a valid phone number")
    ghmac = login_hash(norm)
    code = f"{secrets.randbelow(1_000_000):06d}"
    chash = hashlib.sha256(f"{ghmac}|{code}".encode("utf-8")).hexdigest()
    exp = datetime.now(tz=timezone.utc) + timedelta(minutes=OTP_TTL_MIN)
    with db.connect(dev.schools) as con:
        auth.check_student_access(con, dev, body.student_id)
        st = con.execute("select id, birth_year from student where id = %s", (body.student_id,)).fetchone()
        if not st:
            raise HTTPException(404, "Sync this student first")
        is_minor, _ = _is_minor(st.get("birth_year"))
        if is_minor and dev.role != "teacher":
            raise HTTPException(403, "For under-18 students, a teacher/facilitator phone must request guardian OTP")
        # every account holding this profile: its first profile (account.student_id) or profiles 2-3 (account_student)
        accs = con.execute("select login_hash from account where disabled_at is null and (student_id = %s or id in "
                           "(select account_id from account_student where student_id = %s))",
                           (body.student_id, body.student_id)).fetchall()
        if dev.account_id and dev.role == "student":
            accs = accs + con.execute("select login_hash from account where id = %s", (dev.account_id,)).fetchall()
        if any(hmac.compare_digest(a["login_hash"], ghmac) for a in accs):
            raise HTTPException(400, "Guardian phone must be different from the student's own phone")
        con.execute(
            "insert into guardian_otp(student_id, guardian_hmac, code_hash, expires_at, tries, verified_at) "
            "values (%s, %s, %s, %s, 0, null) on conflict (student_id) do update set "
            "guardian_hmac = excluded.guardian_hmac, code_hash = excluded.code_hash, expires_at = excluded.expires_at, "
            "tries = 0, verified_at = null",
            (body.student_id, ghmac, chash, exp))
    provider = sms.get_sms_provider()
    sent = bool(provider.send_otp(norm, code, minutes=OTP_TTL_MIN)) if provider else sms.send_code(norm, code, OTP_TTL_MIN)
    if not sent and not settings.OTP_DEMO:
        raise HTTPException(503, "Guardian code could not be sent right now")
    return {"ok": True, "delivery": "sms" if sent else "demo", **({"demo_code": code} if (not sent and settings.OTP_DEMO) else {})}


@router.post("/consent/guardian-otp/verify", summary="Verify guardian OTP and record verification timestamp in guardian_otp",
             dependencies=[Depends(limit("guardian_otp", per_minute=10))])
def verify_guardian_otp(body: GuardianOtpVerifyIn, dev: Device = Depends(auth.school_member)):
    now = datetime.now(tz=timezone.utc)
    with db.connect(dev.schools) as con:
        auth.check_student_access(con, dev, body.student_id)
        row = con.execute("select * from guardian_otp where student_id = %s", (body.student_id,)).fetchone()
        if not row:
            raise HTTPException(404, "Request a guardian code first")
        if row["tries"] >= OTP_MAX_TRIES:
            raise HTTPException(429, "Too many wrong codes")
        if row["expires_at"] < now:
            raise HTTPException(400, "Code expired")
        cand = hashlib.sha256(f"{row['guardian_hmac']}|{body.code.strip()}".encode("utf-8")).hexdigest()
        if not hmac.compare_digest(cand, row["code_hash"]):
            con.execute("update guardian_otp set tries = tries + 1 where student_id = %s", (body.student_id,))
            raise HTTPException(400, "Wrong code")
        con.execute("update guardian_otp set verified_at = %s where student_id = %s", (now, body.student_id))
    return {"ok": True, "method": "otp", "verified_at": now.isoformat()}


@router.get("/school/profiles", summary="Published profiles visible to same-school teachers")
def school_profiles(dev: Device = Depends(auth.role_in("teacher"))):
    with db.connect(dev.schools) as con:
        rows = con.execute(
            "select p.snapshot from published_profile p "
            "join consent c on c.student_id = p.student_id "
            "where p.visibility in ('school', 'verified_partners', 'public') "
            "and c.revoked_at is null and 'publish_profile' = any(c.scopes) "
            "order by p.updated_at desc limit 100"
        ).fetchall()
    return {"profiles": [r["snapshot"] for r in rows]}


@router.get("/school/profiles/{student_id}", summary="Single published profile visible to a same-school teacher")
def school_profile(student_id: str, dev: Device = Depends(auth.role_in("teacher"))):
    with db.connect(dev.schools) as con:
        row = con.execute(
            "select p.snapshot from published_profile p "
            "join consent c on c.student_id = p.student_id "
            "where p.student_id = %s and p.visibility in ('school', 'verified_partners', 'public') "
            "and c.revoked_at is null and 'publish_profile' = any(c.scopes)",
            (student_id,),
        ).fetchone()
    if not row:
        raise HTTPException(404, "Profile not found")
    return row["snapshot"]


def _require_approved_partner(con, dev: Device) -> None:
    if not dev.account_id:
        raise HTTPException(403, "Partner account verification required")
    acc = con.execute(
        "select org_status from account where id = %s and disabled_at is null",
        (dev.account_id,),
    ).fetchone()
    if not acc or acc.get("org_status") != "approved":
        raise HTTPException(403, "Partner organisation is not approved yet")


@router.get("/partners/profiles", summary="Allow-listed profiles visible to approved signed-in employers and donors",
            dependencies=[Depends(limit("partner_profile", per_minute=30))])
def partner_profiles(dev: Device = Depends(auth.role_in("employer", "funder", "donor"))):
    with db.connect() as con:
        _require_approved_partner(con, dev)
        rows = con.execute(
            "select p.slug, p.snapshot from published_profile p "
            "join consent c on c.student_id = p.student_id "
            "left join guardian_otp g on g.student_id = p.student_id "
            "where p.visibility in ('verified_partners', 'public') "
            "and c.revoked_at is null and 'publish_profile' = any(c.scopes) "
            "and (p.is_minor is false or c.method = 'paper_form' or g.verified_at is not null) "
            "order by p.updated_at desc limit 100"
        ).fetchall()
        for r in rows:
            con.execute(
                "insert into published_profile_views(slug, day, views) values (%s, current_date, 1) "
                "on conflict (slug, day) do update set views = published_profile_views.views + 1",
                (r["slug"],),
            )
    return {"profiles": [r["snapshot"] for r in rows]}


@router.get("/partners/profiles/{slug}", summary="Single allow-listed profile for approved signed-in employers and donors",
            dependencies=[Depends(limit("partner_profile", per_minute=30))])
def partner_profile(slug: str, dev: Device = Depends(auth.role_in("employer", "funder", "donor"))):
    with db.connect() as con:
        _require_approved_partner(con, dev)
        row = con.execute(
            "select p.snapshot from published_profile p "
            "join consent c on c.student_id = p.student_id "
            "left join guardian_otp g on g.student_id = p.student_id "
            "where p.slug = %s and p.visibility in ('verified_partners', 'public') "
            "and c.revoked_at is null and 'publish_profile' = any(c.scopes) "
            "and (p.is_minor is false or c.method = 'paper_form' or g.verified_at is not null)",
            (slug,),
        ).fetchone()
        if not row:
            raise HTTPException(404, "Profile not found")
        con.execute(
            "insert into published_profile_views(slug, day, views) values (%s, current_date, 1) "
            "on conflict (slug, day) do update set views = published_profile_views.views + 1",
            (slug,),
        )
    return row["snapshot"]


@router.get("/public/profile/{slug}", summary="Public allow-listed profile snapshot (adults only, noindex, no-store)",
            dependencies=[Depends(limit("public_profile", per_minute=20))])
def public_profile(slug: str, response: Response):
    response.headers["X-Robots-Tag"] = "noindex, nofollow"
    response.headers["Cache-Control"] = "no-store"
    with db.connect() as con:
        row = con.execute(
            "select p.snapshot, p.visibility, p.is_minor from published_profile p "
            "join consent c on c.student_id = p.student_id "
            "where p.slug = %s and p.visibility = 'public' and p.is_minor is false "
            "and c.revoked_at is null and 'publish_profile' = any(c.scopes)",
            (slug,)).fetchone()
        if not row:
            raise HTTPException(404, "Profile not found")
        con.execute(
            "insert into published_profile_views(slug, day, views) values (%s, current_date, 1) "
            "on conflict (slug, day) do update set views = published_profile_views.views + 1",
            (slug,))
    return row["snapshot"]


class PartnerStatusIn(BaseModel):
    status: Literal["pending", "approved", "rejected"]
    reason: str = Field("", max_length=300)
    actor: str = Field("admin", max_length=80)
    notify_email: str | None = Field(None, max_length=120)


@router.get("/admin/partners", summary="List partner (employer/funder) accounts for verification (admin only)")
def list_partners(x_admin_token: str | None = Header(None)):
    from .v1 import _admin
    _admin(x_admin_token)
    with db.connect() as con:
        rows = con.execute(
            "select id, role, name, org, org_status, login_masked as login, login_kind, created_at from account "
            "where role in ('employer', 'funder') and disabled_at is null order by created_at desc"
        ).fetchall()
        audit = con.execute(
            "select id, account_id, status, actor, reason, created_at from partner_audit "
            "order by created_at desc limit 100"
        ).fetchall()
    return {"partners": [dict(r) for r in rows], "audit": [dict(a) for a in audit]}


@router.patch("/admin/partners/{account_id}", summary="Approve or reject a partner (employer/funder) account (admin only)")
def set_partner_status(account_id: str, body: PartnerStatusIn, x_admin_token: str | None = Header(None)):
    from ..adapters import brevo
    from .v1 import _admin
    _admin(x_admin_token)
    actor = (body.actor or "admin").strip() or "admin"
    reason = (body.reason or "").strip()
    with db.connect() as con:
        row = con.execute(
            "update account set org_status = %s where id = %s and role in ('employer', 'funder') "
            "returning id, role, org, org_status",
            (body.status, account_id),
        ).fetchone()
        if not row:
            raise HTTPException(404, "Partner account not found")
        audit = con.execute(
            "insert into partner_audit(account_id, status, actor, reason) values (%s, %s, %s, %s) "
            "returning id, account_id, status, actor, reason, created_at",
            (account_id, body.status, actor, reason),
        ).fetchone()
    email_sent = False
    if body.status == "approved" and body.notify_email:
        email_sent = brevo.send_partner_approved(body.notify_email, row["org"])
    return {**dict(row), "audit": dict(audit), "email_sent": email_sent}
