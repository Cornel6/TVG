create extension if not exists pgcrypto;

create table if not exists public.athletes (
    id uuid primary key default gen_random_uuid(),
    name text not null unique,
    speed integer not null default 50 check (speed between 0 and 100),
    intelligence integer not null default 50 check (intelligence between 0 and 100),
    effort integer not null default 50 check (effort between 0 and 100),
    active boolean not null default true,
    created_at timestamptz not null default now()
);

create table if not exists public.admins (
    user_id uuid primary key references auth.users(id) on delete cascade
);

create table if not exists public.trainings (
    id uuid primary key default gen_random_uuid(),
    name text not null,
    training_date date not null unique check (extract(isodow from training_date) in (3, 5)),
    created_at timestamptz not null default now()
);

create table if not exists public.attendance (
    training_id uuid not null references public.trainings(id) on delete cascade,
    athlete_id uuid not null references public.athletes(id),
    primary key (training_id, athlete_id)
);

create table if not exists public.rounds (
    id uuid primary key default gen_random_uuid(),
    training_id uuid not null references public.trainings(id) on delete cascade,
    round_number integer not null check (round_number > 0),
    mode text not null check (mode in ('draft', 'balanced')),
    status text not null check (status in ('draft', 'complete', 'played')),
    created_at timestamptz not null default now(),
    unique (training_id, round_number)
);

create table if not exists public.teams (
    id uuid primary key default gen_random_uuid(),
    round_id uuid not null references public.rounds(id) on delete cascade,
    team_order integer not null check (team_order > 0),
    label text not null,
    leader_id uuid references public.athletes(id),
    unique (round_id, team_order)
);

create table if not exists public.team_members (
    round_id uuid not null references public.rounds(id) on delete cascade,
    team_id uuid not null references public.teams(id) on delete cascade,
    athlete_id uuid not null references public.athletes(id),
    primary key (round_id, athlete_id)
);

create table if not exists public.picks (
    round_id uuid not null references public.rounds(id) on delete cascade,
    athlete_id uuid not null references public.athletes(id),
    team_id uuid not null references public.teams(id) on delete cascade,
    pick_order integer not null check (pick_order > 0),
    pick_round integer not null check (pick_round > 0),
    created_at timestamptz not null default now(),
    primary key (round_id, athlete_id),
    unique (round_id, pick_order)
);

create table if not exists public.matches (
    id uuid primary key default gen_random_uuid(),
    round_id uuid not null references public.rounds(id) on delete cascade,
    game_name text not null,
    played_at timestamptz not null default now()
);
alter table public.matches drop constraint if exists matches_round_id_key;

create table if not exists public.match_results (
    match_id uuid not null references public.matches(id) on delete cascade,
    team_id uuid not null references public.teams(id),
    score integer not null check (score >= 0),
    primary key (match_id, team_id)
);

create table if not exists public.player_points (
    match_id uuid not null references public.matches(id) on delete cascade,
    athlete_id uuid not null references public.athletes(id),
    points_delta integer not null check (points_delta in (0, 1, 3)),
    primary key (match_id, athlete_id)
);

create table if not exists public.hall_of_fame_records (
    id text primary key,
    discipline text not null unique,
    record_value numeric(12, 2) not null check (record_value > 0),
    record_display text not null,
    unit text not null,
    value_format text not null check (value_format in ('decimal', 'clock', 'integer')),
    decimal_places smallint not null default 2 check (decimal_places between 0 and 3),
    lower_is_better boolean not null default false,
    record_holder text not null,
    event text not null,
    record_year smallint not null,
    sort_order smallint not null
);

create table if not exists public.training_values (
    id uuid primary key default gen_random_uuid(),
    training_id uuid not null references public.trainings(id) on delete cascade,
    athlete_id uuid not null references public.athletes(id) on delete cascade,
    discipline_id text not null references public.hall_of_fame_records(id),
    value numeric(12, 3) not null check (value > 0),
    updated_by uuid references auth.users(id) on delete set null,
    updated_at timestamptz not null default now(),
    unique (training_id, athlete_id, discipline_id)
);

create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
    select exists (
        select 1
        from public.admins
        where user_id = auth.uid()
    );
$$;

create or replace function public.save_athlete_profile(
    p_athlete_id uuid,
    p_name text,
    p_speed integer default null,
    p_intelligence integer default null,
    p_effort integer default null
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
    v_is_admin boolean := public.is_admin();
    v_has_capabilities boolean := p_speed is not null
        or p_intelligence is not null
        or p_effort is not null;
    v_athlete_id uuid;
begin
    if nullif(trim(p_name), '') is null then
        raise exception 'Der Name darf nicht leer sein.';
    end if;
    if v_has_capabilities and not v_is_admin then
        raise exception 'Nur der Admin darf Fähigkeiten ändern.';
    end if;
    if v_has_capabilities and (
        p_speed is null or p_intelligence is null or p_effort is null
    ) then
        raise exception 'Gib alle drei Fähigkeitswerte an.';
    end if;

    if p_athlete_id is null then
        insert into public.athletes(name, speed, intelligence, effort)
        values (
            trim(p_name),
            coalesce(p_speed, 50),
            coalesce(p_intelligence, 50),
            coalesce(p_effort, 50)
        )
        returning id into v_athlete_id;
    else
        update public.athletes
        set name = trim(p_name),
            speed = case when v_is_admin and p_speed is not null then p_speed else speed end,
            intelligence = case when v_is_admin and p_intelligence is not null then p_intelligence else intelligence end,
            effort = case when v_is_admin and p_effort is not null then p_effort else effort end
        where id = p_athlete_id
        returning id into v_athlete_id;
        if v_athlete_id is null then
            raise exception 'Das Sportlerprofil wurde nicht gefunden.';
        end if;
    end if;
    return v_athlete_id;
end;
$$;

alter table public.athletes enable row level security;
alter table public.admins enable row level security;
alter table public.trainings enable row level security;
alter table public.attendance enable row level security;
alter table public.rounds enable row level security;
alter table public.teams enable row level security;
alter table public.team_members enable row level security;
alter table public.picks enable row level security;
alter table public.matches enable row level security;
alter table public.match_results enable row level security;
alter table public.player_points enable row level security;
alter table public.hall_of_fame_records enable row level security;
alter table public.training_values enable row level security;

grant usage on schema public to anon, authenticated;
grant select on public.athletes, public.trainings, public.attendance, public.rounds,
    public.teams, public.team_members, public.picks, public.matches, public.match_results,
    public.player_points, public.hall_of_fame_records, public.training_values to anon, authenticated;
grant select on public.admins to authenticated;
revoke all privileges on table public.athletes from public, anon, authenticated;
grant select on public.athletes to anon, authenticated;
grant insert (name, active), update (name, active) on public.athletes to anon, authenticated;
grant delete on public.athletes to anon, authenticated;
grant insert, update, delete on public.trainings, public.attendance, public.rounds,
    public.teams, public.team_members, public.picks, public.matches, public.match_results,
    public.player_points, public.hall_of_fame_records, public.training_values
    to anon, authenticated;

drop policy if exists "Public can read athletes" on public.athletes;
drop policy if exists "Admins manage athletes" on public.athletes;
drop policy if exists "Public can manage athletes" on public.athletes;
create policy "Public can manage athletes" on public.athletes
    for all to anon, authenticated using (true) with check (true);

drop policy if exists "Admins read their own admin record" on public.admins;
create policy "Admins read their own admin record" on public.admins
    for select to authenticated using (user_id = auth.uid());

drop policy if exists "Public can read trainings" on public.trainings;
drop policy if exists "Admins manage trainings" on public.trainings;
drop policy if exists "Public can manage trainings" on public.trainings;
create policy "Public can manage trainings" on public.trainings
    for all to anon, authenticated using (true) with check (true);

drop policy if exists "Public can read attendance" on public.attendance;
drop policy if exists "Admins manage attendance" on public.attendance;
drop policy if exists "Public can manage attendance" on public.attendance;
create policy "Public can manage attendance" on public.attendance
    for all to anon, authenticated using (true) with check (true);

drop policy if exists "Public can read rounds" on public.rounds;
drop policy if exists "Admins manage rounds" on public.rounds;
drop policy if exists "Public can manage rounds" on public.rounds;
create policy "Public can manage rounds" on public.rounds
    for all to anon, authenticated using (true) with check (true);

drop policy if exists "Public can read teams" on public.teams;
drop policy if exists "Admins manage teams" on public.teams;
drop policy if exists "Public can manage teams" on public.teams;
create policy "Public can manage teams" on public.teams
    for all to anon, authenticated using (true) with check (true);

drop policy if exists "Public can read team members" on public.team_members;
drop policy if exists "Admins manage team members" on public.team_members;
drop policy if exists "Public can manage team members" on public.team_members;
create policy "Public can manage team members" on public.team_members
    for all to anon, authenticated using (true) with check (true);

drop policy if exists "Public can read picks" on public.picks;
drop policy if exists "Public can manage picks" on public.picks;
create policy "Public can manage picks" on public.picks
    for all to anon, authenticated using (true) with check (true);

drop policy if exists "Public can read matches" on public.matches;
drop policy if exists "Admins manage matches" on public.matches;
drop policy if exists "Public can manage matches" on public.matches;
create policy "Public can manage matches" on public.matches
    for all to anon, authenticated using (true) with check (true);

drop policy if exists "Public can read match results" on public.match_results;
drop policy if exists "Admins manage match results" on public.match_results;
drop policy if exists "Public can manage match results" on public.match_results;
create policy "Public can manage match results" on public.match_results
    for all to anon, authenticated using (true) with check (true);

drop policy if exists "Public can read player points" on public.player_points;
drop policy if exists "Public can manage player points" on public.player_points;
create policy "Public can manage player points" on public.player_points
    for all to anon, authenticated using (true) with check (true);

drop policy if exists "Public can read hall of fame records" on public.hall_of_fame_records;
drop policy if exists "Public can manage hall of fame records" on public.hall_of_fame_records;
create policy "Public can manage hall of fame records" on public.hall_of_fame_records
    for all to anon, authenticated using (true) with check (true);
drop policy if exists "Public can read training values" on public.training_values;
drop policy if exists "Public can insert training values" on public.training_values;
drop policy if exists "Public can update training values" on public.training_values;
drop policy if exists "Admins manage training values" on public.training_values;
drop policy if exists "Public can manage training values" on public.training_values;
create policy "Public can manage training values" on public.training_values
    for all to anon, authenticated using (true) with check (true);

create or replace function public.set_training_attendance(
    p_training_id uuid,
    p_athlete_ids uuid[]
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
    if exists (select 1 from public.rounds where training_id = p_training_id) then
        raise exception 'Die Anwesenheit kann nach dem Start einer Runde nicht mehr geändert werden.';
    end if;
    if exists (
        select 1
        from unnest(coalesce(p_athlete_ids, array[]::uuid[])) as selected(id)
        left join public.athletes a on a.id = selected.id and a.active
        where a.id is null
    ) then
        raise exception 'Die Auswahl enthält einen unbekannten oder inaktiven Sportler.';
    end if;

    delete from public.attendance where training_id = p_training_id;
    insert into public.attendance(training_id, athlete_id)
    select p_training_id, selected.id
    from unnest(coalesce(p_athlete_ids, array[]::uuid[])) as selected(id)
    on conflict do nothing;
end;
$$;

create or replace function public.start_draft(
    p_training_id uuid,
    p_leader_ids uuid[]
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
    v_round_id uuid;
    v_round_number integer;
    v_leader_id uuid;
    v_team_id uuid;
    v_team_order integer := 0;
    v_leader_count integer := coalesce(array_length(p_leader_ids, 1), 0);
    v_attendance_count integer;
begin
    if v_leader_count not between 2 and 4 then
        raise exception 'Wähle zwei bis vier Teamleader.';
    end if;
    if (select count(distinct id) from unnest(p_leader_ids) as leaders(id)) <> v_leader_count then
        raise exception 'Jeder Teamleader darf nur einmal ausgewählt werden.';
    end if;

    select count(*) into v_attendance_count
    from public.attendance where training_id = p_training_id;
    if v_attendance_count < v_leader_count then
        raise exception 'Es müssen mindestens so viele Sportler anwesend sein wie Teamleader.';
    end if;
    if exists (
        select 1
        from unnest(p_leader_ids) as leaders(id)
        left join public.attendance a
            on a.training_id = p_training_id and a.athlete_id = leaders.id
        where a.athlete_id is null
    ) then
        raise exception 'Alle Teamleader müssen für dieses Training anwesend sein.';
    end if;
    if exists (
        select 1 from public.rounds
        where training_id = p_training_id and status <> 'played'
    ) then
        raise exception 'Beende zuerst die offene Runde.';
    end if;

    select coalesce(max(round_number), 0) + 1 into v_round_number
    from public.rounds where training_id = p_training_id;
    insert into public.rounds(training_id, round_number, mode, status)
    values (p_training_id, v_round_number, 'draft', 'draft')
    returning id into v_round_id;

    foreach v_leader_id in array p_leader_ids loop
        v_team_order := v_team_order + 1;
        insert into public.teams(round_id, team_order, label, leader_id)
        values (v_round_id, v_team_order, 'Team ' || v_team_order, v_leader_id)
        returning id into v_team_id;
        insert into public.team_members(round_id, team_id, athlete_id)
        values (v_round_id, v_team_id, v_leader_id);
    end loop;
    if v_leader_count = v_attendance_count then
        update public.rounds set status = 'complete' where id = v_round_id;
    end if;
    return v_round_id;
end;
$$;

create or replace function public.pick_player(
    p_round_id uuid,
    p_athlete_id uuid,
    p_team_id uuid
)
returns text
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
    v_training_id uuid;
    v_pick_count integer;
    v_team_count integer;
    v_offset integer;
    v_expected_team_id uuid;
    v_name text;
    v_present_count integer;
    v_member_count integer;
begin
    select training_id into v_training_id
    from public.rounds
    where id = p_round_id and status = 'draft' and mode = 'draft';
    if v_training_id is null then
        raise exception 'Dieser Draft ist nicht mehr offen.';
    end if;

    if not exists (
        select 1 from public.attendance
        where training_id = v_training_id and athlete_id = p_athlete_id
    ) then
        raise exception 'Dieser Sportler ist bei diesem Training nicht anwesend.';
    end if;
    if exists (
        select 1 from public.team_members
        where round_id = p_round_id and athlete_id = p_athlete_id
    ) then
        raise exception 'Dieser Sportler wurde bereits einem Team zugeordnet.';
    end if;

    select count(*) into v_team_count from public.teams where round_id = p_round_id;
    select count(*) into v_pick_count from public.picks where round_id = p_round_id;
    v_offset := v_pick_count % v_team_count;
    if ((v_pick_count / v_team_count) % 2) = 1 then
        v_offset := v_team_count - 1 - v_offset;
    end if;
    select id into v_expected_team_id
    from public.teams where round_id = p_round_id
    order by team_order offset v_offset limit 1;
    if p_team_id <> v_expected_team_id then
        raise exception 'Jetzt ist ein anderes Team an der Reihe.';
    end if;

    select name into v_name from public.athletes where id = p_athlete_id and active;
    if v_name is null then
        raise exception 'Dieser Sportler ist nicht verfügbar.';
    end if;
    insert into public.team_members(round_id, team_id, athlete_id)
    values (p_round_id, p_team_id, p_athlete_id);
    insert into public.picks(round_id, athlete_id, team_id, pick_order, pick_round)
    values (p_round_id, p_athlete_id, p_team_id, v_pick_count + 1, (v_pick_count / v_team_count) + 1);

    select count(*) into v_present_count from public.attendance where training_id = v_training_id;
    select count(*) into v_member_count from public.team_members where round_id = p_round_id;
    if v_member_count = v_present_count then
        update public.rounds set status = 'complete' where id = p_round_id;
    end if;
    return v_name;
end;
$$;

create or replace function public.create_balanced_round(
    p_training_id uuid,
    p_assignments jsonb
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
    v_round_id uuid;
    v_round_number integer;
    v_team_count integer := jsonb_array_length(p_assignments);
    v_team_order integer := 0;
    v_team_id uuid;
    v_assignment jsonb;
    v_athlete_id uuid;
    v_member_count integer;
    v_attendance_count integer;
begin
    if v_team_count not between 2 and 4 then
        raise exception 'Eine Runde benötigt zwei bis vier Teams.';
    end if;
    if exists (
        select 1 from public.rounds
        where training_id = p_training_id and status <> 'played'
    ) then
        raise exception 'Beende zuerst die offene Runde und trage das Spielergebnis ein.';
    end if;
    if not exists (
        select 1 from public.rounds
        where training_id = p_training_id and status = 'played'
    ) then
        raise exception 'Es gibt noch keine gespielte Runde als Grundlage.';
    end if;
    if v_team_count <> (
        select count(*)
        from public.teams
        where round_id = (
            select id from public.rounds
            where training_id = p_training_id
            order by round_number desc
            limit 1
        )
    ) then
        raise exception 'Die neue Runde muss dieselbe Anzahl Teams behalten.';
    end if;

    select coalesce(max(round_number), 0) + 1 into v_round_number
    from public.rounds where training_id = p_training_id;
    insert into public.rounds(training_id, round_number, mode, status)
    values (p_training_id, v_round_number, 'balanced', 'complete')
    returning id into v_round_id;

    for v_assignment in select value from jsonb_array_elements(p_assignments)
    loop
        if jsonb_typeof(v_assignment->'athlete_ids') <> 'array'
            or jsonb_array_length(v_assignment->'athlete_ids') = 0 then
            raise exception 'Jedes Team muss mindestens einen Sportler enthalten.';
        end if;
        v_team_order := v_team_order + 1;
        insert into public.teams(round_id, team_order, label)
        values (v_round_id, v_team_order, 'Team ' || v_team_order)
        returning id into v_team_id;
        for v_athlete_id in
            select value::uuid from jsonb_array_elements_text(v_assignment->'athlete_ids')
        loop
            if not exists (
                select 1 from public.attendance
                where training_id = p_training_id and athlete_id = v_athlete_id
            ) then
                raise exception 'Die Teamaufteilung enthält einen nicht anwesenden Sportler.';
            end if;
            insert into public.team_members(round_id, team_id, athlete_id)
            values (v_round_id, v_team_id, v_athlete_id);
        end loop;
    end loop;

    select count(*) into v_member_count from public.team_members where round_id = v_round_id;
    select count(*) into v_attendance_count from public.attendance where training_id = p_training_id;
    if v_member_count <> v_attendance_count then
        raise exception 'Jeder anwesende Sportler muss genau einem Team zugeteilt werden.';
    end if;
    return v_round_id;
end;
$$;

create or replace function public.record_match_result(
    p_round_id uuid,
    p_game_name text,
    p_scores jsonb
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
    v_match_id uuid;
    v_team_count integer;
    v_score_count integer := jsonb_array_length(p_scores);
    v_max_score integer;
    v_winner_count integer;
    v_result record;
    v_points integer;
begin
    if nullif(trim(p_game_name), '') is null then
        raise exception 'Gib die Sportart oder den Spielnamen ein.';
    end if;
    if not exists (select 1 from public.rounds where id = p_round_id and status in ('complete', 'played')) then
        raise exception 'Die Teamauswahl muss abgeschlossen sein, bevor Ergebnisse erfasst werden.';
    end if;

    select count(*) into v_team_count from public.teams where round_id = p_round_id;
    if v_score_count <> v_team_count then
        raise exception 'Für jedes Team muss genau ein Resultat erfasst werden.';
    end if;
    if exists (
        select 1
        from jsonb_array_elements(p_scores) as entries(item)
        left join public.teams t
            on t.id = (entries.item->>'team_id')::uuid and t.round_id = p_round_id
        where t.id is null or (entries.item->>'score')::integer < 0
    ) then
        raise exception 'Die Resultate enthalten ein ungültiges Team oder einen ungültigen Punktestand.';
    end if;

    insert into public.matches(round_id, game_name)
    values (p_round_id, trim(p_game_name))
    returning id into v_match_id;
    insert into public.match_results(match_id, team_id, score)
    select v_match_id, (entries.item->>'team_id')::uuid, (entries.item->>'score')::integer
    from jsonb_array_elements(p_scores) as entries(item);

    select max(score) into v_max_score from public.match_results where match_id = v_match_id;
    select count(*) into v_winner_count
    from public.match_results where match_id = v_match_id and score = v_max_score;
    for v_result in
        select mr.team_id, mr.score
        from public.match_results mr
        where mr.match_id = v_match_id
    loop
        v_points := case
            when v_result.score < v_max_score then 0
            when v_winner_count > 1 then 1
            else 3
        end;
        insert into public.player_points(match_id, athlete_id, points_delta)
        select v_match_id, tm.athlete_id, v_points
        from public.team_members tm
        where tm.team_id = v_result.team_id;
    end loop;

    update public.rounds set status = 'played' where id = p_round_id;
    return v_match_id;
end;
$$;

revoke all on function public.save_athlete_profile(uuid, text, integer, integer, integer) from public;
revoke all on function public.save_athlete_profile(uuid, text, integer, integer, integer) from anon, authenticated;
revoke all on function public.set_training_attendance(uuid, uuid[]) from public;
revoke all on function public.set_training_attendance(uuid, uuid[]) from anon, authenticated;
revoke all on function public.start_draft(uuid, uuid[]) from public;
revoke all on function public.start_draft(uuid, uuid[]) from anon, authenticated;
revoke all on function public.pick_player(uuid, uuid, uuid) from public;
revoke all on function public.pick_player(uuid, uuid, uuid) from anon, authenticated;
revoke all on function public.create_balanced_round(uuid, jsonb) from public;
revoke all on function public.create_balanced_round(uuid, jsonb) from anon, authenticated;
revoke all on function public.record_match_result(uuid, text, jsonb) from public;
revoke all on function public.record_match_result(uuid, text, jsonb) from anon, authenticated;
grant execute on function public.save_athlete_profile(uuid, text, integer, integer, integer) to anon, authenticated;
grant execute on function public.set_training_attendance(uuid, uuid[]) to anon, authenticated;
grant execute on function public.start_draft(uuid, uuid[]) to anon, authenticated;
grant execute on function public.pick_player(uuid, uuid, uuid) to anon, authenticated;
grant execute on function public.create_balanced_round(uuid, jsonb) to anon, authenticated;
grant execute on function public.record_match_result(uuid, text, jsonb) to anon, authenticated;

insert into public.athletes (name) values
    ('Michael Ackermann'),
    ('Christoph Messmer'),
    ('Rolf Aeberhard'),
    ('Tim Müller'),
    ('Patric Bruni'),
    ('Joscha Niederhäuser'),
    ('Fabio Burkard'),
    ('Nicolas Niedermann'),
    ('Dirk Tanner'),
    ('Samuel Niedermann'),
    ('Marc Egloff'),
    ('Matthias Rutishauser'),
    ('Yanis Eugster'),
    ('Nathanael Rutishauser'),
    ('Roman Frischknecht'),
    ('Timon Rutishauser'),
    ('Silian Föll'),
    ('Cornel Stocker'),
    ('Reto Gähwiler'),
    ('Ivo Tanner'),
    ('Simon Hanselmann'),
    ('Tom Tanner'),
    ('Hampi Leugger'),
    ('Nico Thalmann'),
    ('Kai Leugger'),
    ('Oliver Vogt'),
    ('Mitturner 1'),
    ('Mitturner 2'),
    ('Mitturner 3')
on conflict (name) do nothing;

insert into public.trainings (name, training_date) values
    ('Training Mittwoch · 04.11.2026', date '2026-11-04'),
    ('Training Freitag · 06.11.2026', date '2026-11-06'),
    ('Training Mittwoch · 11.11.2026', date '2026-11-11'),
    ('Training Freitag · 13.11.2026', date '2026-11-13'),
    ('Training Mittwoch · 18.11.2026', date '2026-11-18'),
    ('Training Freitag · 20.11.2026', date '2026-11-20'),
    ('Training Mittwoch · 25.11.2026', date '2026-11-25'),
    ('Training Freitag · 27.11.2026', date '2026-11-27'),
    ('Training Mittwoch · 02.12.2026', date '2026-12-02'),
    ('Training Freitag · 04.12.2026', date '2026-12-04'),
    ('Training Mittwoch · 09.12.2026', date '2026-12-09'),
    ('Training Freitag · 11.12.2026', date '2026-12-11'),
    ('Training Mittwoch · 16.12.2026', date '2026-12-16'),
    ('Training Freitag · 18.12.2026', date '2026-12-18'),
    ('Training Mittwoch · 23.12.2026', date '2026-12-23'),
    ('Training Freitag · 25.12.2026', date '2026-12-25'),
    ('Training Mittwoch · 30.12.2026', date '2026-12-30'),
    ('Training Freitag · 01.01.2027', date '2027-01-01'),
    ('Training Mittwoch · 06.01.2027', date '2027-01-06'),
    ('Training Freitag · 08.01.2027', date '2027-01-08'),
    ('Training Mittwoch · 13.01.2027', date '2027-01-13'),
    ('Training Freitag · 15.01.2027', date '2027-01-15'),
    ('Training Mittwoch · 20.01.2027', date '2027-01-20'),
    ('Training Freitag · 22.01.2027', date '2027-01-22'),
    ('Training Mittwoch · 27.01.2027', date '2027-01-27'),
    ('Training Freitag · 29.01.2027', date '2027-01-29')
on conflict (training_date) do nothing;

insert into public.hall_of_fame_records
    (id, discipline, record_value, record_display, unit, value_format, decimal_places, lower_is_better, record_holder, event, record_year, sort_order)
values
    ('100m', '100 m', 11.75, '11:75 s', 's', 'decimal', 2, true, 'Christian Gertsch', 'LMM', 2018, 1),
    ('weitsprung', 'Weitsprung', 6.22, '6.22 Meter', 'm', 'decimal', 2, false, 'Christian Gertsch', 'TGM', 2017, 2),
    ('hochsprung', 'Hochsprung', 1.80, '1.80 Meter', 'm', 'decimal', 2, false, 'Christian Gertsch', 'TGM', 2018, 3),
    ('kugelstossen', 'Kugelstossen', 13.59, '13.59 Meter', 'm', 'decimal', 2, false, 'Roger Hanselmann', 'Roggwil', 2014, 4),
    ('1000m', '1000 m', 171.24, '02:51:24', 's', 'clock', 2, true, 'Cornel Stocker', 'KTF', 2022, 5),
    ('wurf', 'Wurf', 67.63, '67.63 Meter', 'm', 'decimal', 2, false, 'Roman Stocker', 'TGM', 2016, 6),
    ('speer', 'Speer', 50.30, '50.30 Meter', 'm', 'decimal', 2, false, 'Simon Hanselmann', 'ETF', 2025, 7),
    ('steinstossen', 'Steinstossen', 10.25, '10.25 Meter', 'm', 'decimal', 2, false, 'Christian Schum', 'GLZ', 2015, 8),
    ('steinheben', 'Steinheben (22.5 kg)', 47, '47 Hebungen', 'Hebungen', 'integer', 0, false, 'Oliver Vogt', 'TGM', 2026, 9),
    ('800m', '800 m', 128.82, '02:08:82', 's', 'clock', 2, true, 'Oliver Vogt', 'TKT', 2018, 10),
    ('schleuderball', 'Schleuderball', 55.07, '55.07 Meter', 'm', 'decimal', 2, false, 'Simon Hanselmann', 'TGM', 2026, 11)
on conflict (id) do update set
    discipline = excluded.discipline,
    record_value = excluded.record_value,
    record_display = excluded.record_display,
    unit = excluded.unit,
    value_format = excluded.value_format,
    decimal_places = excluded.decimal_places,
    lower_is_better = excluded.lower_is_better,
    record_holder = excluded.record_holder,
    event = excluded.event,
    record_year = excluded.record_year,
    sort_order = excluded.sort_order;
