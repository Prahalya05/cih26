-- Audit log for admin partner verification (approve / reject / pending).
create table if not exists partner_audit (
  id bigserial primary key,
  account_id text not null references account(id) on delete cascade,
  status text not null check (status in ('pending', 'approved', 'rejected')),
  actor text not null default 'admin',
  reason text not null default '',
  created_at timestamptz not null default now()
);
create index if not exists partner_audit_account_idx on partner_audit(account_id, created_at desc);
