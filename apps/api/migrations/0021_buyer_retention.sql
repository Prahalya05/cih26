-- Buyer data retention: track purge timestamp and strip buyer PII older than 365 days.
alter table confirm_token
  add column if not exists buyer_purged_at timestamptz;

update confirm_token
set buyer_hmac = null,
    otp_code_hash = null,
    otp_expires_at = null,
    otp_tries = 0,
    otp_verified_at = null,
    creator_fp = null,
    buyer_purged_at = now()
where created_at < now() - interval '365 days'
  and buyer_purged_at is null;

update evidence_event
set payload = payload - 'buyer_name' - 'buyer_hmac'
where kind = 'rating'
  and refers_to is not null
  and created_at < now() - interval '365 days'
  and (payload ? 'buyer_name' or payload ? 'buyer_hmac');
