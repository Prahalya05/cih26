"""Sends a sign-in code by email through Brevo's HTTPS API (transactional email).

Why not only SMTP: free Render web services block outbound SMTP ports (25, 465, 587) since September 2025, so
Gmail SMTP works on a laptop but times out on the live site. Brevo is reached over normal HTTPS (port 443).
We make the code ourselves (routers/accounts.py); Brevo only delivers it. Needs:
  BREVO_API_KEY  an API key from Brevo (SMTP & API > API keys)
  MAIL_FROM      a sender address verified in Brevo (Senders), e.g. the team's Gmail; defaults to SMTP_FROM
Returns False (never raises) when it is not set up or the send fails; the caller then tries SMTP, then demo mode.
"""
from __future__ import annotations

import logging

import httpx

from .. import settings

API = "https://api.brevo.com/v3/smtp/email"
log = logging.getLogger(__name__)


def configured() -> bool:
    return bool(settings.BREVO_API_KEY and settings.MAIL_FROM)


def send_code(to: str, code: str, minutes: int) -> bool:
    if not configured():
        return False
    body = {
        "sender": {"email": settings.MAIL_FROM, "name": "Disha"},
        "to": [{"email": to}],
        "subject": f"Disha sign-in code: {code}",
        "textContent": f"Your Disha code is {code}. It works for {minutes} minutes. Never share it with anyone.",
    }
    try:
        r = httpx.post(API, json=body, headers={"api-key": settings.BREVO_API_KEY, "accept": "application/json"},
                       timeout=10)
        r.raise_for_status()
    except httpx.HTTPError as e:
        # Never log the address or the code.
        log.warning("Email sign-in code not sent: %s", type(e).__name__)
        return False
    return True


def send_partner_approved(to: str, org: str | None = None) -> bool:
    """Notify an approved employer or funder via Brevo HTTPS API (never logs the address)."""
    if not configured() or not to or "@" not in to:
        return False
    org_label = org.strip() if org else "your organisation"
    body = {
        "sender": {"email": settings.MAIL_FROM, "name": "Disha"},
        "to": [{"email": to.strip()}],
        "subject": "Disha partner account approved",
        "textContent": (
            f"Hello,\n\nYour Disha partner account for {org_label} has been approved. "
            "You can now sign in to browse verified profiles and post opportunities.\n\n— Disha"
        ),
    }
    try:
        r = httpx.post(API, json=body, headers={"api-key": settings.BREVO_API_KEY, "accept": "application/json"},
                       timeout=10)
        r.raise_for_status()
    except httpx.HTTPError as e:
        log.warning("Partner approval email not sent: %s", type(e).__name__)
        return False
    return True
