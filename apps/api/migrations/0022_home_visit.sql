-- Teacher home visit confirmation for donor pay check (rule.paycheck third need signal).
create table if not exists home_visit (
  student_id   text primary key references student on delete cascade,
  confirmed    boolean not null default true,
  confirmed_by text not null,
  confirmed_at timestamptz not null default now()
);

alter table home_visit enable row level security;
create policy by_student on home_visit for all to disha_api
  using (app_can_see_student(student_id)) with check (app_can_see_student(student_id));

grant select, insert, update, delete on home_visit to disha_api;
