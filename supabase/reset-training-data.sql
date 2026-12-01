-- One-time cleanup of attendance, team selections, and game results.
-- Keeps athletes, trainings, training values, and Hall-of-Fame records.
begin;

delete from public.attendance;
delete from public.match_results;
delete from public.player_points;
delete from public.matches;
delete from public.picks;
delete from public.team_members;
delete from public.teams;
delete from public.rounds;

commit;

select
    (select count(*) from public.attendance) as attendance_rows_remaining,
    (select count(*) from public.rounds) as rounds_remaining,
    (select count(*) from public.teams) as teams_remaining,
    (select count(*) from public.matches) as matches_remaining,
    (select count(*) from public.match_results) as match_results_remaining,
    (select count(*) from public.player_points) as player_points_remaining,
    (select count(*) from public.training_values) as training_values_preserved,
    (select count(*) from public.hall_of_fame_records) as hall_of_fame_records_preserved;
