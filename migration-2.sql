-- Run once in Supabase > SQL Editor (after schema.sql). Adds multi-photo and map support.
alter table properties add column if not exists images text[] not null default '{}';
alter table properties add column if not exists lat double precision;
alter table properties add column if not exists lng double precision;
update properties set images = array[image_url] where image_url is not null and images = '{}';

-- map locations for the sample listings (new listings are geocoded automatically)
update properties set lat=40.7580, lng=-73.9855 where name='Skyline Apartment 12B';
update properties set lat=40.7010, lng=-73.9890 where name='Riverside Modern Villa';
update properties set lat=40.7794, lng=-73.9632 where name='Central Park Penthouse';
update properties set lat=40.7233, lng=-74.0030 where name='Urban SoHo Loft';
update properties set lat=40.7178, lng=-74.0431 where name='Harbor View Apartment';
update properties set lat=40.7282, lng=-73.7949 where name='Maple Grove Villa';
