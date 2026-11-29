"""Job posts, applications with document rules, teacher document checks, donor pay check, customer privacy."""
import psycopg
import pytest
from fastapi.testclient import TestClient

NOW = 1763000000000
CONSENT = {"id": "c_t1", "scopes": ["assess", "photos", "share_portfolio"], "method": "paper_form", "granted_at": NOW}


@pytest.fixture()
def api(pg, monkeypatch):
    monkeypatch.delenv("GEMINI_API_KEY", raising=False)
    with psycopg.connect(pg, autocommit=True) as con:
        con.execute("insert into school(id, name, district) values ('sch_t', 'T School', 'Salem') on conflict do nothing")
        con.execute("insert into join_code(code, school_id, role, class_code) values ('CLS-T', 'sch_t', 'student', 'CLS-T'), "
                    "('TCH-T', 'sch_t', 'teacher', 'CLS-T') on conflict do nothing")
    from app.main import app
    return TestClient(app)


def token(api, login, device, **extra):
    code = api.post("/v2/auth/otp", json={"login": login}).json()["demo_code"]
    r = api.post("/v2/auth/verify", json={"login": login, "code": code, "device_id": device, "privacy_ok": True, **extra})
    assert r.status_code == 200, r.text
    return {"Authorization": f"Bearer {r.json()['token']}"}


@pytest.fixture()
def people(api, pg):
    s = token(api, "9000000010", "ph_s", role="student", name="Meena", join_code="CLS-T")
    t = token(api, "t@school.in", "ph_t", role="teacher", name="Ravi", join_code="TCH-T")
    e = token(api, "hr@shop.in", "ph_e", role="employer", name="Shop HR", org="Shop")
    f = token(api, "f@fund.org", "ph_f", role="funder", name="Fund", org="Fund")
    with psycopg.connect(pg, autocommit=True) as con:
        con.execute("update account set org_status = 'approved' where role in ('employer', 'funder')")
    r = api.post("/v2/sync", headers=s, json={"device_id": "ph_s", "students": [{"id": "stu1", "name": "Meena K", "consent": CONSENT}]})
    assert r.status_code == 200, r.text
    return {"s": s, "t": t, "e": e, "f": f}


def test_posting_visibility_and_roles(api, people):
    r = api.post("/v2/postings", headers=people["e"], json={"kind": "internship", "title": "Tailoring intern", "org": "Shop", "riasec": "ars"})
    assert r.status_code == 200, r.text
    assert r.json()["opportunity"]["riasec"] == "ARS"
    tp = api.post("/v2/postings", headers=people["t"], json={"kind": "job", "title": "Lab helper", "org": "School"}).json()
    assert api.post("/v2/postings", headers=people["s"], json={"kind": "job", "title": "x y z", "org": "me"}).status_code == 403
    seen = {p["id"] for p in api.get("/v2/postings", headers=people["s"]).json()["postings"]}
    assert r.json()["id"] in seen and tp["id"] in seen
    # Another school's teacher post is not visible to the employer
    assert tp["id"] not in {p["id"] for p in api.get("/v2/postings", headers=people["e"]).json()["postings"]}


def test_apply_needs_verified_documents(api, people):
    post = api.post("/v2/postings", headers=people["e"], json={"kind": "internship", "title": "Tailoring intern", "org": "Shop"}).json()
    body = {"student_id": "stu1", "opportunity_id": post["id"], "kind": "internship", "readiness": "ready",
            "resume": {"source": "disha", "first_name": "Meena", "skills": [{"id": "sk_stitching", "level": 3}]}}
    r = api.post("/v2/applications", headers=people["s"], json=body)
    assert r.status_code == 409 and r.json()["detail"]["missing"] == ["id_proof"]
    # The teacher saw her ID card.
    assert api.post("/v2/docs/verify", headers=people["t"], json={"student_id": "stu1", "kind": "id_proof", "ok": True}).status_code == 200
    assert api.post("/v2/docs/verify", headers=people["s"], json={"student_id": "stu1", "kind": "id_proof", "ok": True}).status_code == 403
    assert api.post("/v2/applications", headers=people["s"], json=body).status_code == 200
    got = api.get("/v2/applications/received", headers=people["e"]).json()["applications"]
    assert len(got) == 1 and got[0]["resume"]["first_name"] == "Meena"
    assert api.patch(f"/v2/applications/{got[0]['id']}", headers=people["e"], json={"status": "shortlisted"}).status_code == 200
    mine = api.get("/v2/applications/student/stu1", headers=people["s"]).json()["applications"]
    assert mine[0]["status"] == "shortlisted"
    assert api.post("/v2/applications", headers=people["s"], json={**body, "readiness": "later"}).status_code == 409


def test_pay_check_combinations_unit():
    from app.services import trust
    assert trust.PAYCHECK_RULE["maxIncomeInr"] < 250_000
    skill = {"unit": "ss_x", "level": 3, "needLevel": 3, "performance": True, "overriddenUp": False}
    base = {"skill": skill, "income_inr": 90_000, "verified_docs": ["income_certificate", "ration_card_bpl"],
            "consent_share": True, "identity": "verified", "already_paid": False}
    # 2 verified doc combinations
    assert trust.pay_check(base)["ok"] is True
    assert trust.pay_check({**base, "verified_docs": ["income_certificate", "scholarship_letter"]})["ok"] is True
    assert trust.pay_check({**base, "income_inr": None, "verified_docs": ["ration_card_bpl", "scholarship_letter"]})["ok"] is True
    # 1 doc + teacher home visit (third signal)
    assert trust.pay_check({**base, "verified_docs": ["income_certificate"], "home_visit": True})["ok"] is True
    # 0 or 1 signal only (1 doc, or home visit alone) -> need is None
    for one in (
        {**base, "verified_docs": []},
        {**base, "verified_docs": ["income_certificate"]},
        {**base, "income_inr": None, "verified_docs": [], "home_visit": True},
    ):
        need = next(c for c in trust.pay_check(one)["checks"] if c["name"] == "need")
        assert need["ok"] is None and trust.pay_check(one)["ok"] is False
    # Configurable maxIncomeInr per scheme (default < 250000 rejects 200000, scheme override 250000 accepts)
    assert next(c for c in trust.pay_check({**base, "income_inr": 200_000})["checks"] if c["name"] == "need")["ok"] is False
    assert trust.pay_check({**base, "income_inr": 200_000, "max_income_inr": 250_000})["ok"] is True
    # Phone-only income is ignored unless a verified doc agrees within 10%
    phone_only = trust.pay_check({**base, "income_inr": None, "phone_income_inr": 50_000, "verified_docs": ["ration_card_bpl"]})
    assert next(c for c in phone_only["checks"] if c["name"] == "need")["ok"] is None
    assert any(r["key"] == "pc_r_phone_ignored" for r in phone_only["reasons"])
    agrees = trust.pay_check({**base, "income_inr": 100_000, "phone_income_inr": 108_000})
    assert agrees["ok"] is True and any(r["key"] == "pc_r_phone_agrees" for r in agrees["reasons"])
    mismatch = trust.pay_check({**base, "income_inr": 100_000, "phone_income_inr": 125_000})
    assert mismatch["ok"] is True and any(r["key"] == "pc_r_phone_mismatch" for r in mismatch["reasons"])


def test_donor_paycheck_is_anonymous_and_needs_verified_need(api, people):
    r = api.get("/v2/funder/paycheck", headers=people["f"])
    assert r.status_code == 200
    assert api.get("/v2/funder/paycheck", headers=people["t"]).status_code == 403
    assert "Meena" not in r.text and "stu1" not in r.text
    # Teacher verifies 1 doc + home visit -> 2 signals, and scheme_id overrides maxIncomeInr
    assert api.post("/v2/sync", headers=people["s"], json={"device_id": "ph_s", "events": [
        {"id": "01KA0000000000000000000099", "student_id": "stu1", "device_id": "ph_s", "kind": "work_sample",
         "skill_id": "sk_stitching", "subskill_id": "ss_stitch_machine",
         "payload": {"rubric_id": "rb_stitching", "scorer": "teacher", "scores": {"seams": 2}}, "created_at": NOW},
    ]}).status_code == 200
    assert api.post("/v2/docs/verify", headers=people["t"], json={
        "student_id": "stu1", "kind": "income_certificate", "ok": True, "income_inr": 200_000,
    }).status_code == 200
    assert api.post("/v2/docs/home-visit", headers=people["t"], json={"student_id": "stu1", "confirmed": True}).status_code == 200
    assert api.post("/v2/docs/home-visit", headers=people["s"], json={"student_id": "stu1", "confirmed": True}).status_code == 403
    # Default cap (150,000) holds 200,000; scheme sch_post_matric_sc (250,000) passes need
    p_def = api.get("/v2/funder/paycheck", headers=people["f"]).json()
    assert next(c for c in p_def["students"][0]["checks"] if c["name"] == "need")["ok"] is False
    p_sch = api.get("/v2/funder/paycheck?scheme_id=sch_post_matric_sc", headers=people["f"]).json()
    assert next(c for c in p_sch["students"][0]["checks"] if c["name"] == "need")["ok"] is True


def test_override_needs_a_reason():
    from app.schemas import validate_event
    e = {"id": "01KA0000000000000000000001", "student_id": "s", "device_id": "d", "kind": "rating", "skill_id": "sk_stitching",
         "rater_id": "r", "payload": {"level": 3, "override": True, "reason": "ok"}, "created_at": NOW}
    assert validate_event(e, NOW)
    e["payload"]["reason"] = "I watched her stitch a blouse in class"
    assert validate_event(e, NOW) == []


def test_witnessed_face_enrolment_challenges_and_paycheck(pg):
    import hashlib
    from fastapi.testclient import TestClient
    from phones import PhoneClient
    from app import auth, db
    from app.main import app
    from app.routers.accounts import login_hash

    c = PhoneClient(app, pg)
    c.post("/v2/sync", json={"device_id": "phoneA", "students": [
        {"id": "st_id", "name": "Meena", "consent": {"id": "c1", "scopes": ["assess", "photos", "share_portfolio"],
                                                    "method": "paper_form", "granted_at": NOW}},
    ], "events": [
        {"id": "01KA0000000000000000000001", "student_id": "st_id", "device_id": "phoneA", "kind": "task",
         "skill_id": "sk_stitching", "subskill_id": "ss_stitch_machine", "payload": {"score": 0.95}, "created_at": NOW},
    ]})
    desc_hash = hashlib.sha256(b"0.1,0.2,0.3").hexdigest()

    # 1. Unwitnessed enrolment -> identity_verify returns "unknown"
    assert c.post("/v2/identity/enrol", json={"student_id": "st_id", "descriptor_hash": desc_hash}).status_code == 200
    ch1 = c.post("/v2/identity/challenge", json={"student_id": "st_id"}).json()
    res1 = c.post("/v2/identity/verify", json={
        "student_id": "st_id", "enrolled": True, "distances": [0.2, 0.2, 0.25], "sampled": 3,
        "liveness": {"asked": ch1["asked"], "seen": ch1["asked"]}, "challenge": ch1,
    })
    assert res1.status_code == 200 and res1.json()["status"] == "unknown"

    # Replayed challenge is rejected (400)
    replay = c.post("/v2/identity/verify", json={
        "student_id": "st_id", "enrolled": True, "distances": [0.2, 0.2, 0.25], "sampled": 3,
        "liveness": {"asked": ch1["asked"], "seen": ch1["asked"]}, "challenge": ch1,
    })
    assert replay.status_code == 400

    # Student cannot self-witness; teacher without id_proof_seen=True is rejected
    assert c.post("/v2/identity/enrol", json={
        "student_id": "st_id", "descriptor_hash": desc_hash, "witnessed": True, "id_proof_seen": True,
    }).status_code == 403
    t_hdr = c.as_phone("phoneT")
    assert c.post("/v2/identity/enrol", json={
        "student_id": "st_id", "descriptor_hash": desc_hash, "witnessed": True, "id_proof_seen": False,
    }, headers=t_hdr).status_code == 400

    # 2. Teacher witnesses enrolment -> matching face gives "verified", friend's face gives "mismatch"
    assert c.post("/v2/identity/enrol", json={
        "student_id": "st_id", "descriptor_hash": desc_hash, "witnessed": True, "id_proof_seen": True,
    }, headers=t_hdr).status_code == 200

    ch2 = c.post("/v2/identity/challenge", json={"student_id": "st_id"}).json()
    res_friend = c.post("/v2/identity/verify", json={
        "student_id": "st_id", "enrolled": True, "distances": [0.85, 0.9, 0.88], "sampled": 3,
        "liveness": {"asked": ch2["asked"], "seen": ch2["asked"]}, "challenge": ch2,
    })
    assert res_friend.status_code == 200 and res_friend.json()["status"] == "mismatch"

    ch3 = c.post("/v2/identity/challenge", json={"student_id": "st_id"}).json()
    res_ok = c.post("/v2/identity/verify", json={
        "student_id": "st_id", "enrolled": True, "distances": [0.21, 0.19, 0.24], "sampled": 3,
        "liveness": {"asked": ch3["asked"], "seen": ch3["asked"]}, "challenge": ch3,
    })
    assert res_ok.status_code == 200 and res_ok.json()["status"] == "verified"

    # 3. Donor paycheck gates identity on witnessed enrolment
    ftok = auth.new_token()
    with db.connect() as con:
        con.execute("insert into account(id, role, name, login_kind, login_hash, login_masked, privacy_ok_at, org_status) values "
                    "('acc_f', 'funder', 'F', 'phone', %s, '98••••88', now(), 'approved')", (login_hash("9800000088"),))
        con.execute("insert into device(id, role, account_id, token_hash) values "
                    "('dev_f', 'funder', 'acc_f', %s)", (auth.hash_token(ftok),))
    c.post("/v2/sync", json={"device_id": "phoneA", "events": [
        {"id": "01KA0000000000000000000002", "student_id": "st_id", "device_id": "phoneA", "kind": "work_sample",
         "skill_id": "sk_stitching", "payload": {"rubric_id": "rb_stitching", "scorer": "ai", "media": "video",
                                                 "scores": {"seams": 2}, "identity": {"status": "verified"}},
         "created_at": NOW + 5},
    ]})
    pay = TestClient(app).get("/v2/funder/paycheck", headers={"Authorization": f"Bearer {ftok}"}).json()
    id_chk = next(ch for ch in pay["students"][0]["checks"] if ch["name"] == "identity")
    assert id_chk["ok"] is True

    # If enrolment is overwritten as unwitnessed, donor paycheck downgrades identity to unknown (ok=None)
    assert c.post("/v2/identity/enrol", json={"student_id": "st_id", "descriptor_hash": desc_hash, "witnessed": False}).status_code == 200
    pay2 = TestClient(app).get("/v2/funder/paycheck", headers={"Authorization": f"Bearer {ftok}"}).json()
    id_chk2 = next(ch for ch in pay2["students"][0]["checks"] if ch["name"] == "identity")
    assert id_chk2["ok"] is None and "unknown" in id_chk2["detail"]
