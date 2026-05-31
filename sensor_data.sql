create table public.sensor_data (
  id uuid not null default gen_random_uuid (),
  created_at timestamp with time zone not null default now(),
  device_id text not null default 'aquarium-pi-1'::text,
  ph double precision not null,
  temperature double precision not null,
  light_intensity double precision not null,
  constraint sensor_data_pkey primary key (id)
) TABLESPACE pg_default;

alter table public.sensor_data
  add constraint sensor_data_ph_range_check check ((ph >= 0) and (ph <= 14)),
  add constraint sensor_data_temperature_range_check check ((temperature >= -5) and (temperature <= 60)),
  add constraint sensor_data_light_range_check check (light_intensity >= 0);
