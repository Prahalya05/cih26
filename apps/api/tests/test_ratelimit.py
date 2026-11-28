"""Rate-limit X-Forwarded-For spoofing resistance and Postgres atomic window cleanup."""
from __future__ import annotations

from starlette.requests import Request


def _req(xff: str = "", host: str = "127.0.0.1", ua: str = "TestAgent/1.0") -> Request:
    headers = []
    if xff:
        headers.append((b"x-forwarded-for", xff.encode("latin-1")))
    if ua:
        headers.append((b"user-agent", ua.encode("latin-1")))
    return Request({"type": "http", "headers": headers, "client": (host, 12345)})


def test_last_xff_used_for_ratelimit_and_fingerprint():
    from app import ratelimit
    from app.routers import v2

    assert ratelimit._client(_req("10.0.0.1, 203.0.113.9")) == "203.0.113.9"
    assert ratelimit._client(_req("203.0.113.9")) == "203.0.113.9"
    assert ratelimit._client(_req("", host="198.51.100.7")) == "198.51.100.7"

    # Spoofing the first XFF entry must not change the fingerprint when the proxy-appended IP matches
    fp_a = v2._client_fp(_req("10.0.0.1, 203.0.113.9"))
    fp_b = v2._client_fp(_req("192.168.1.99, 203.0.113.9"))
    fp_diff = v2._client_fp(_req("10.0.0.1, 203.0.113.10"))
    assert fp_a == fp_b
    assert fp_a != fp_diff


def test_spoofed_first_xff_does_not_bypass_limit_and_5min_cleanup(pg, monkeypatch):
    from fastapi.testclient import TestClient
    from app import db, ratelimit
    from app.main import app

    monkeypatch.setenv("RATE_LIMIT_SCALE", "1")
    ratelimit.reset()

    with db.connect() as con:
        con.execute("insert into rate_limit(key, hit_at) values ('other_bucket:1.2.3.4', now() - interval '6 minutes')")

    client = TestClient(app)
    statuses = [
        client.post("/v2/devices", json={"device_id": f"d{i}", "code": "NOPE"},
                    headers={"x-forwarded-for": f"10.0.0.{i}, 203.0.113.42"}).status_code
        for i in range(12)
    ]
    assert 429 in statuses

    with db.connect() as con:
        stale = con.execute("select count(*) as n from rate_limit where key = 'other_bucket:1.2.3.4'").fetchone()["n"]
    assert stale == 0
