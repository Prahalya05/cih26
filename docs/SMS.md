# SMS OTP Setup (Phone Sign-In)

Disha uses a pluggable SMS adapter (`apps/api/app/adapters/sms.py`) for `POST /v2/auth/otp`.

## Demo Mode (Default)

When `SMS_PROVIDER` is unset (or `none` / `demo`), no SMS is sent. If `OTP_DEMO=1` (default in local dev), `/v2/auth/otp` returns `delivery: "demo"` with `demo_code` for on-screen testing. In production (`OTP_DEMO=0`), configure a real provider below.

## Providers

Set `SMS_PROVIDER` to one of:

### 1. MSG91 (Recommended for India / DLT)

```env
SMS_PROVIDER=msg91
MSG91_AUTH_KEY=<your-msg91-authkey>
MSG91_TEMPLATE_ID=<your-msg91-flow-template-id>
SMS_DLT_TEMPLATE_ID=<your-19-digit-dlt-template-id>
OTP_DEMO=0
```

MSG91 receives `mobiles: "91<10-digit>"`, `var1` (6-digit code), `var2` (expiry in minutes), and `DLT_TE_ID`.

### 2. Twilio

```env
SMS_PROVIDER=twilio
TWILIO_ACCOUNT_SID=<your-account-sid>
TWILIO_AUTH_TOKEN=<your-auth-token>
TWILIO_FROM=<your-twilio-sender-id-or-number>
SMS_DLT_TEMPLATE_ID=<optional-dlt-template-id>
OTP_DEMO=0
```

## Rate Limits & Privacy

- **Resend cooldown:** 30 seconds per phone number (`SMS_RESEND_SECONDS = 30`).
- **Daily cap:** `SMS_DAILY_CAP` (default `5` codes per 24 hours per phone number).
- **Zero plaintext logging:** Phone numbers and OTP codes are never logged; only `HMAC-SHA256(AUTH_SECRET, phone)` and `SHA-256(hmac:code)` are stored in `login_otp`.
