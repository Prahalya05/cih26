"""Pluggable SMS provider for phone sign-in OTPs (MSG91 and Twilio, or None for demo mode).

Never log phone numbers or OTP codes anywhere in this module.
"""
from __future__ import annotations

import logging
import os
from typing import Protocol

import httpx

from .. import settings

API = "https://control.msg91.com/api/v5/otp"
logger = logging.getLogger(__name__)
log = logger
TIMEOUT = 10.0


class SmsProvider(Protocol):
    """Interface for sending 6-digit OTPs to an Indian 10-digit mobile number."""

    def send_otp(
        self,
        phone_10: str,
        code: str,
        *,
        minutes: int = 10,
        dlt_template_id: str | None = None,
    ) -> bool: ...


class Msg91SmsProvider:
    """MSG91 v5 Flow API with India DLT template ID support."""

    def __init__(self, auth_key: str, template_id: str, dlt_template_id: str | None = None):
        self.auth_key = auth_key
        self.template_id = template_id
        self.dlt_template_id = dlt_template_id

    @classmethod
    def from_env(cls) -> Msg91SmsProvider | None:
        key = os.getenv("MSG91_AUTH_KEY", "").strip()
        tpl = os.getenv("MSG91_TEMPLATE_ID", "").strip()
        dlt = os.getenv("SMS_DLT_TEMPLATE_ID", "").strip() or None
        if not (key and tpl):
            return None
        return cls(key, tpl, dlt)

    def send_otp(
        self,
        phone_10: str,
        code: str,
        *,
        minutes: int = 10,
        dlt_template_id: str | None = None,
    ) -> bool:
        dlt = dlt_template_id or self.dlt_template_id
        payload: dict = {
            "template_id": self.template_id,
            "short_url": "0",
            "recipients": [{"mobiles": f"91{phone_10}", "var1": code, "var2": str(minutes)}],
        }
        if dlt:
            payload["DLT_TE_ID"] = dlt
        try:
            r = httpx.post(
                "https://control.msg91.com/api/v5/flow/",
                json=payload,
                headers={"authkey": self.auth_key, "content-type": "application/json"},
                timeout=TIMEOUT,
            )
            r.raise_for_status()
            return True
        except httpx.HTTPError as e:
            logger.warning("sms.msg91 failed: %s", type(e).__name__)
            return False


class TwilioSmsProvider:
    """Twilio REST Messages API."""

    def __init__(self, account_sid: str, auth_token: str, from_number: str):
        self.account_sid = account_sid
        self.auth_token = auth_token
        self.from_number = from_number

    @classmethod
    def from_env(cls) -> TwilioSmsProvider | None:
        sid = os.getenv("TWILIO_ACCOUNT_SID", "").strip()
        tok = os.getenv("TWILIO_AUTH_TOKEN", "").strip()
        frm = os.getenv("TWILIO_FROM", "").strip()
        if not (sid and tok and frm):
            return None
        return cls(sid, tok, frm)

    def send_otp(
        self,
        phone_10: str,
        code: str,
        *,
        minutes: int = 10,
        dlt_template_id: str | None = None,
    ) -> bool:
        body = f"Your Disha sign-in code is {code}. It is valid for {minutes} minutes."
        data = {"To": f"+91{phone_10}", "From": self.from_number, "Body": body}
        if dlt_template_id:
            data["MessagingServiceSid"] = os.getenv("TWILIO_MESSAGING_SERVICE_SID", "") or self.from_number
        try:
            r = httpx.post(
                f"https://api.twilio.com/2010-04-01/Accounts/{self.account_sid}/Messages.json",
                data=data,
                auth=(self.account_sid, self.auth_token),
                timeout=TIMEOUT,
            )
            r.raise_for_status()
            return True
        except httpx.HTTPError as e:
            logger.warning("sms.twilio failed: %s", type(e).__name__)
            return False


def get_sms_provider() -> SmsProvider | None:
    """Return the configured SMS provider based on SMS_PROVIDER, or None for demo mode."""
    name = os.getenv("SMS_PROVIDER", "").strip().lower()
    if not name or name in ("none", "demo"):
        return None
    if name == "msg91":
        return Msg91SmsProvider.from_env()
    if name == "twilio":
        return TwilioSmsProvider.from_env()
    logger.warning("sms.unknown_provider: %s", name)
    return None


def configured() -> bool:
    return bool(settings.MSG91_AUTH_KEY and settings.MSG91_TEMPLATE_ID)


def send_code(mobile10: str, code: str, minutes: int) -> bool:
    """mobile10: a normalised 10-digit Indian number (accounts.normalise)."""
    if not configured():
        return False
    try:
        r = httpx.post(API, params={"template_id": settings.MSG91_TEMPLATE_ID, "mobile": f"91{mobile10}",
                                    "otp": code, "otp_expiry": minutes},
                       headers={"authkey": settings.MSG91_AUTH_KEY}, timeout=10)
        r.raise_for_status()
        ok = (r.json() or {}).get("type") == "success"
    except (httpx.HTTPError, ValueError) as e:
        # Never log the number or the code.
        log.warning("SMS sign-in code not sent: %s", type(e).__name__)
        return False
    if not ok:
        log.warning("SMS sign-in code not sent: provider did not report success")
    return ok
