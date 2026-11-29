"""Tests for database pool resilience, startup logging, /health/db, and start.sh migration retries."""
from __future__ import annotations

import os
import shutil
import subprocess
from contextlib import contextmanager
from pathlib import Path

import psycopg
import pytest
from fastapi.testclient import TestClient

ROOT = Path(__file__).resolve().parents[3]


def test_health_and_health_db(monkeypatch):
    from app import db
    from app.main import app

    class FakeCon:
        def execute(self, sql):
            assert sql == "select 1"
            return self

        def fetchone(self):
            return {"?column?": 1}

    @contextmanager
    def ok_connect():
        yield FakeCon()

    @contextmanager
    def broken_connect():
        raise psycopg.OperationalError("connection refused")
        yield  # pragma: no cover

    client = TestClient(app)
    assert client.get("/health").status_code == 200

    monkeypatch.setattr(db, "connect", ok_connect)
    r_ok = client.get("/health/db")
    assert r_ok.status_code == 200 and r_ok.json() == {"ok": True}

    monkeypatch.setattr(db, "connect", broken_connect)
    r_bad = client.get("/health/db")
    assert r_bad.status_code == 503 and r_bad.json() == {"ok": False, "error": "OperationalError"}


def test_log_db_target_hides_secret_and_warns_on_6543(caplog):
    from app import db

    with caplog.at_level("INFO"):
        db.log_db_target("postgresql://postgres.abcxyz:super_secret_pw@aws-0.pooler.supabase.com:6543/postgres")
    assert "user=postgres.abcxyz" in caplog.text
    assert "port=6543" in caplog.text
    assert "transaction-pooler" in caplog.text
    assert "super_secret_pw" not in caplog.text


def test_pool_configures_check_idle_and_lifetime(monkeypatch):
    from app import db, settings

    captured = {}

    class FakePool:
        check_connection = object()

        def __init__(self, conninfo, **kwargs):
            captured["conninfo"] = conninfo
            captured["kwargs"] = kwargs

        def close(self):
            pass

    monkeypatch.setattr(db, "ConnectionPool", FakePool)
    monkeypatch.setattr(db, "_pool", None)
    monkeypatch.setattr(db, "_url", None)
    monkeypatch.setattr(settings, "DATABASE_URL", "postgresql://u:p@localhost:5432/db")

    db.pool()
    kw = captured["kwargs"]
    assert kw["check"] is FakePool.check_connection
    assert kw["max_idle"] == 300
    assert kw["max_lifetime"] == 1800
    db.close_pool()


def test_start_sh_retries_migrate_and_prints_error(tmp_path):
    git_sh = Path(r"C:\Program Files\Git\bin\sh.exe")
    shell = str(git_sh) if git_sh.is_file() else (shutil.which("sh") or shutil.which("bash"))
    if not shell or (os.name == "nt" and "system32" in shell.lower()):
        pytest.skip("POSIX shell not available on this host")

    # Create a tiny fake workspace with scripts/migrate.py that fails twice then succeeds
    (tmp_path / "scripts").mkdir()
    (tmp_path / "apps" / "api").mkdir(parents=True)
    count_file = tmp_path / "attempts.txt"
    (tmp_path / "scripts" / "migrate.py").write_text(
        "import pathlib, sys\n"
        "p = pathlib.Path('attempts.txt')\n"
        "n = int(p.read_text()) + 1 if p.exists() else 1\n"
        "p.write_text(str(n))\n"
        "if n < 3:\n"
        "    print('boom_db_err', file=sys.stderr)\n"
        "    sys.exit(1)\n"
        "print('migrated_ok')\n",
        encoding="utf-8",
    )
    (tmp_path / "scripts" / "load_kb.py").write_text("print('kb_ok')\n", encoding="utf-8")

    # Replace final exec uvicorn with echo so the test exits cleanly after migrate + load_kb
    start_text = (ROOT / "scripts" / "start.sh").read_text(encoding="utf-8")
    start_text = start_text.replace("exec python -m uvicorn", "echo uvicorn")
    test_start = tmp_path / "start.sh"
    test_start.write_text(start_text, encoding="utf-8", newline="\n")

    import sys
    env = {**os.environ, "MIGRATE_RETRY_DELAY": "0", "PATH": f"{Path(sys.executable).parent}{os.pathsep}{os.environ.get('PATH', '')}"}
    res = subprocess.run([shell, "./start.sh"], cwd=tmp_path, env=env, capture_output=True, text=True, check=False)
    assert res.returncode == 0, res.stderr
    assert "migrate.py attempt 1/5 failed: boom_db_err" in res.stderr
    assert "migrate.py attempt 2/5 failed: boom_db_err" in res.stderr
    assert "migrated_ok" in res.stdout
    assert int(count_file.read_text()) == 3
