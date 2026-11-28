"""Purge buyer-identifying fields older than delete_after_days (default 365).

Run:  python scripts/purge_buyer_data.py [--days 365]
"""
from __future__ import annotations

import argparse
import os
import sys
from pathlib import Path

import psycopg

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "apps" / "api"))

from app import settings  # noqa: E402


def purge(url: str, days: int = 365, quiet: bool = False) -> tuple[int, int]:
    """Delete buyer_hmac, OTP fields, creator_fp, and buyer_name older than `days` days."""
    with psycopg.connect(url) as con:
        with con.transaction():
            toks = con.execute(
                "update confirm_token set buyer_hmac = null, otp_code_hash = null, otp_expires_at = null, "
                "otp_tries = 0, otp_verified_at = null, creator_fp = null, buyer_purged_at = now() "
                "where created_at < now() - make_interval(days => %s) and buyer_purged_at is null",
                (days,),
            ).rowcount
            evs = con.execute(
                "update evidence_event set payload = payload - 'buyer_name' - 'buyer_hmac' "
                "where kind = 'rating' and refers_to is not null "
                "and created_at < now() - make_interval(days => %s) "
                "and (payload ? 'buyer_name' or payload ? 'buyer_hmac')",
                (days,),
            ).rowcount
    if not quiet:
        print(f"purged buyer data: {toks} tokens, {evs} rating events (older than {days} days)")
    return toks, evs


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--days", type=int, default=int(os.getenv("BUYER_DELETE_AFTER_DAYS", "365")))
    args = ap.parse_args()
    purge(settings.DATABASE_URL, days=args.days)
    return 0


if __name__ == "__main__":
    sys.exit(main())
