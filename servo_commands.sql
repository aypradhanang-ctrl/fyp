create table public.servo_commands (
  id uuid not null default gen_random_uuid (),
  created_at timestamp with time zone not null default now(),
  command text not null default 'feed'::text,
  processed boolean not null default false,
  cycles bigint not null default '1'::bigint,
  status text not null default 'pending'::text,
  device_id text not null default 'aquarium-pi-1'::text,
  profile_name text null,
  requested_by text null,
  executed_at timestamp with time zone null,
  error_message text null,
  constraint servo_commands_pkey primary key (id)
) TABLESPACE pg_default;

alter table public.servo_commands
  add constraint servo_commands_cycles_check check ((cycles >= 1) and (cycles <= 20)),
  add constraint servo_commands_status_check check (
    status = any (array['pending'::text, 'sending'::text, 'completed'::text, 'failed'::text, 'retry'::text])
  );

create index if not exists servo_commands_status_processed_idx
  on public.servo_commands (device_id, status, processed, created_at);
