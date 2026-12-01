(() => {
  const app = document.querySelector("#app");
  const accountArea = document.querySelector("#account-area");
  const savedConfig = JSON.parse(localStorage.getItem("teamwahl-supabase-config") || "null");
  const config = savedConfig || window.TEAMWAHL_CONFIG || {};
  const state = {
    client: null,
    session: null,
    isAdmin: false,
    route: "home",
    adminTab: "roster",
    trainingId: null,
    roundId: null,
    profileAthleteId: null,
    roundOrigin: "sportler",
    editingAthleteId: null,
    notice: "",
    noticeType: "notice",
    athletes: [],
    trainings: [],
    attendance: [],
    rounds: [],
    teams: [],
    teamMembers: [],
    picks: [],
    matches: [],
    matchResults: [],
    playerPoints: [],
    hallOfFame: [],
    trainingValues: [],
    performanceDisciplineId: null,
    performanceStartIndex: 0,
    performanceAthleteId: null,
    entryTrainingId: null
  };

  const escapeHtml = (value) => String(value ?? "").replace(/[&<>"']/g, (character) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  })[character]);

  const showError = (error) => {
    state.notice = error?.message || String(error);
    state.noticeType = "notice error";
    render();
  };

  const showMessage = (message) => {
    state.notice = message;
    state.noticeType = "notice";
    render();
  };

  const must = (result) => {
    if (result.error) throw result.error;
    return result.data;
  };

  function dateLabel(date) {
    if (!date) return "";
    const [year, month, day] = date.split("-").map(Number);
    return new Intl.DateTimeFormat("de-CH", {
      weekday: "long",
      day: "2-digit",
      month: "2-digit",
      year: "numeric"
    }).format(new Date(year, month - 1, day));
  }

  function localDateKey(date = new Date()) {
    return [
      date.getFullYear(),
      String(date.getMonth() + 1).padStart(2, "0"),
      String(date.getDate()).padStart(2, "0")
    ].join("-");
  }

  function trainingDateStatus(training) {
    const today = localDateKey();
    if (training.training_date < today) return "past";
    if (training.training_date > today) return "future";
    return "today";
  }

  function trainingStatusBadge(training, isNext = false) {
    const status = trainingDateStatus(training);
    const label = isNext
      ? status === "today" ? "Heute" : "Nächstes Training"
      : status === "past" ? "Vergangen" : status === "today" ? "Heute" : "Zukünftig";
    return `<span class="training-status ${status}">${label}</span>`;
  }

  function trainingLabel(training) {
    const presentCount = state.attendance.filter((row) => row.training_id === training.id).length;
    const rounds = state.rounds.filter((round) => round.training_id === training.id);
    const latestRound = rounds.sort((a, b) => b.round_number - a.round_number)[0];
    let status = "Anwesenheit noch offen";
    if (latestRound?.status === "draft") status = "Teamauswahl läuft";
    if (latestRound?.status === "complete") status = "Bereit zum Spielen";
    if (latestRound?.status === "played") status = `Runde ${latestRound.round_number} gespielt`;
    return `${dateLabel(training.training_date)} · ${presentCount} anwesend · ${status}`;
  }

  function trainingById(id) {
    return state.trainings.find((training) => training.id === id);
  }

  function teamsForRound(roundId) {
    return state.teams
      .filter((team) => team.round_id === roundId)
      .sort((a, b) => a.team_order - b.team_order);
  }

  function membersForTeam(roundId, teamId) {
    const memberIds = state.teamMembers
      .filter((member) => member.round_id === roundId && member.team_id === teamId)
      .map((member) => member.athlete_id);
    return memberIds
      .map((id) => state.athletes.find((athlete) => athlete.id === id))
      .filter(Boolean)
      .sort((a, b) => a.name.localeCompare(b.name, "de"));
  }

  function pointsForAthlete(athleteId, trainingId) {
    const roundIds = new Set(state.rounds
      .filter((round) => round.training_id === trainingId)
      .map((round) => round.id));
    const matchIds = new Set(state.matches
      .filter((match) => roundIds.has(match.round_id))
      .map((match) => match.id));
    return state.playerPoints
      .filter((row) => row.athlete_id === athleteId && matchIds.has(row.match_id))
      .reduce((sum, row) => sum + row.points_delta, 0);
  }

  function nextDraftTeam(roundId) {
    const teams = teamsForRound(roundId);
    const picks = state.picks
      .filter((pick) => pick.round_id === roundId)
      .sort((a, b) => a.pick_order - b.pick_order);
    if (teams.length === 0) return null;
    const pickCount = picks.length;
    const teamCount = teams.length;
    const pickRound = Math.floor(pickCount / teamCount);
    let index = pickCount % teamCount;
    if (pickRound % 2 === 1) index = teamCount - 1 - index;
    return teams[index];
  }

  function displayNotice() {
    return state.notice
      ? `<div class="${state.noticeType}" role="status">${escapeHtml(state.notice)}</div>`
      : "";
  }

  function setAccountArea() {
    if (state.session?.user) {
      accountArea.innerHTML = `
        <span class="help">${escapeHtml(state.session.user.email)}</span>
        <button class="button-secondary small-button" type="button" data-action="sign-out">Abmelden</button>`;
    } else {
      accountArea.innerHTML = "";
    }
  }

  function renderConfig() {
    app.innerHTML = `
      ${displayNotice()}
      <section class="hero">
        <p class="eyebrow">TV Güttingen</p>
        <h1>Einmal verbinden</h1>
        <p>Die Vereinsdaten werden gemeinsam in Supabase gespeichert. Trage hier die Projekt-URL und den öffentlichen anon/publishable Key ein.</p>
      </section>
      <section class="panel">
        <form id="config-form">
          <label class="field">
            <span>Supabase Project URL</span>
            <input name="supabaseUrl" type="url" required placeholder="https://projekt-id.supabase.co">
          </label>
          <label class="field">
            <span>Öffentlicher anon/publishable Key</span>
            <input name="supabaseAnonKey" type="text" required autocomplete="off">
          </label>
          <p class="help">Der öffentliche Key ist für Browser-Apps vorgesehen. Niemals den geheimen service_role-Key verwenden.</p>
          <button class="button" type="submit">Verbinden</button>
        </form>
      </section>`;
  }

  function renderHome() {
    const today = localDateKey();
    const trainings = [...state.trainings].sort((a, b) => a.training_date.localeCompare(b.training_date));
    const pastTrainings = trainings
      .filter((training) => training.training_date < today)
      .slice(-3);
    const nextTraining = trainings.find((training) => training.training_date >= today);
    const featuredTrainings = [
      ...pastTrainings,
      ...(nextTraining ? [nextTraining] : [])
    ];
    app.innerHTML = `
      ${displayNotice()}
      <section class="hero">
        <h1>TV Güttingen</h1>
        <p>Zusammen trainieren</p>
      </section>
      <div class="grid">
        <button class="role-card" type="button" data-action="open-admin">
          <strong>Als Admin weiter</strong>
          <span>Fähigkeiten der Sportler bearbeiten.</span>
        </button>
        <button class="role-card" type="button" data-action="open-attendance">
          <strong>Anwesenheit</strong>
          <span>Für jedes Training eintragen, wer anwesend war oder sein wird.</span>
        </button>
        <button class="role-card" type="button" data-action="open-teams">
          <strong>Teams erstellen</strong>
          <span>Teams anhand der Anwesenheit bilden und die Teammaster auswählen.</span>
        </button>
        <button class="role-card" type="button" data-action="open-performance">
          <strong>Trainingswerte</strong>
          <span>Trainingswerte erfassen und Ranglisten sowie Verläufe ansehen.</span>
        </button>
        <button class="role-card" type="button" data-action="open-player-profiles">
          <strong>Spielerprofile</strong>
          <span>Trainingswerte, Ranglisten, Trainingsbesuche und Rekorde ansehen.</span>
        </button>
      </div>
      <section>
        <div class="section-heading"><h2>Letzte 3 Trainings und nächstes Training</h2></div>
        ${featuredTrainings.length ? `<div class="training-list">${featuredTrainings.map((training) => `
          <div class="training-row training-${trainingDateStatus(training)}">
            <div><strong>${escapeHtml(training.name)}</strong><p>${escapeHtml(trainingLabel(training))} ${trainingStatusBadge(training, training.id === nextTraining?.id)}</p></div>
          </div>`).join("")}</div>` : `<p class="muted">Noch keine Trainings angelegt.</p>`}
      </section>`;
  }

  function renderLogin() {
    app.innerHTML = `
      ${displayNotice()}
      <div class="section-heading">
        <div><p class="eyebrow">Geschützter Bereich</p><h1>Admin anmelden</h1></div>
        <button class="button-secondary" type="button" data-action="home">Zurück</button>
      </div>
      <section class="panel">
        <form id="login-form">
          <label class="field"><span>E-Mail</span><input name="email" type="email" autocomplete="username" required></label>
          <label class="field"><span>Passwort</span><input name="password" type="password" autocomplete="current-password" required></label>
          <button class="button" type="submit">Anmelden</button>
        </form>
        <p class="help">Admin-Konten werden durch den Supabase-Projektadministrator eingerichtet.</p>
      </section>`;
  }

  function renderAdmin() {
    if (!state.isAdmin) return renderLogin();
    app.innerHTML = `
      ${displayNotice()}
      <div class="section-heading">
        <div><p class="eyebrow">Admin</p><h1>Fähigkeiten der Sportler</h1></div>
        <button class="button-secondary" type="button" data-action="home">Startseite</button>
      </div>
      ${renderRoster()}`;
  }

  function renderRoster() {
    const athletes = [...state.athletes].sort((a, b) => a.name.localeCompare(b.name, "de"));
    const editing = athletes.find((athlete) => athlete.id === state.editingAthleteId);
    return `
      <section class="panel">
        <div class="section-heading">
          <div><h2>Spielerwerte festlegen</h2><p class="help">Hier kannst du die Fähigkeiten der einzelnen Sportler einstellen.</p></div>
        </div>
        ${editing ? renderAthleteForm(editing) : ""}
        <div class="athlete-list">${athletes.map((athlete) => `
          <article class="athlete-row">
            <div>
              <strong>${escapeHtml(athlete.name)}${athlete.active ? "" : " · inaktiv"}</strong>
              <p>Schnelligkeit ${athlete.speed} · Spielintelligenz ${athlete.intelligence} · Einsatz ${athlete.effort}</p>
            </div>
            <div class="button-row">
              <button class="button-secondary small-button" type="button" data-action="edit-athlete" data-id="${athlete.id}">Fähigkeiten bearbeiten</button>
            </div>
          </article>`).join("")}</div>
      </section>`;
  }

  function renderAthleteForm(athlete) {
    return `
      <form id="athlete-form" class="panel">
        <input type="hidden" name="id" value="${escapeHtml(athlete.id)}">
        <div class="form-grid">
          <label class="field"><span>Name</span><input name="name" required maxlength="100" value="${escapeHtml(athlete.name)}" ${state.isAdmin ? "readonly" : ""}></label>
          ${state.isAdmin ? `
            <label class="field"><span>Schnelligkeit (0–100)</span><input name="speed" type="number" min="0" max="100" required value="${athlete.speed}"></label>
            <label class="field"><span>Spielintelligenz (0–100)</span><input name="intelligence" type="number" min="0" max="100" required value="${athlete.intelligence}"></label>
            <label class="field"><span>Einsatz (0–100)</span><input name="effort" type="number" min="0" max="100" required value="${athlete.effort}"></label>` : ""}
        </div>
        <div class="button-row">
          <button class="button" type="submit">Speichern</button>
          <button class="button-secondary" type="button" data-action="cancel-athlete">Abbrechen</button>
        </div>
      </form>`;
  }

  function renderAdminTrainings() {
    if (state.trainingId) return renderAdminTrainingDetail();
    const trainings = [...state.trainings].sort((a, b) => a.training_date.localeCompare(b.training_date));
    return `
      <section class="panel">
        <h2>Training anlegen</h2>
        <form id="training-form" class="form-grid">
          <label class="field"><span>Bezeichnung</span><input name="name" required maxlength="100" placeholder="z. B. Mittwochstraining"></label>
          <label class="field"><span>Datum</span><input name="training_date" type="date" required></label>
          <div class="field"><span>&nbsp;</span><button class="button" type="submit">Training hinzufügen</button></div>
        </form>
      </section>
      <section class="panel">
        <h2>Trainingskalender</h2>
        <div class="training-list">${trainings.map((training) => `
          <div class="training-row training-${trainingDateStatus(training)}">
            <div><strong>${escapeHtml(training.name)}</strong><p>${escapeHtml(trainingLabel(training))} ${trainingStatusBadge(training)}</p></div>
            <button class="button-secondary small-button" type="button" data-action="admin-training" data-id="${training.id}">Verwalten</button>
          </div>`).join("")}</div>
      </section>`;
  }

  function renderAdminTrainingDetail() {
    const training = trainingById(state.trainingId);
    if (!training) return `<button class="button-secondary" type="button" data-action="back-trainings">Zurück</button>`;
    const presentIds = state.attendance
      .filter((row) => row.training_id === training.id)
      .map((row) => row.athlete_id);
    const latest = state.rounds
      .filter((round) => round.training_id === training.id)
      .sort((a, b) => b.round_number - a.round_number)[0];
    const sortedAthletes = [...state.athletes].filter((athlete) => athlete.active).sort((a, b) => a.name.localeCompare(b.name, "de"));
    const presentAthletes = sortedAthletes.filter((athlete) => presentIds.includes(athlete.id));
    const hasOpenRound = state.rounds.some((round) => round.training_id === training.id && round.status !== "played");
    return `
      <div class="section-heading">
        <div><p class="eyebrow">${escapeHtml(dateLabel(training.training_date))}</p><h2>${escapeHtml(training.name)}</h2></div>
        <button class="button-secondary" type="button" data-action="back-trainings">Zurück zu Trainings</button>
      </div>
      <section class="panel">
        <h3>Anwesenheit für dieses Training</h3>
        <p class="help">Die Anwesenheit wird pro Training separat gespeichert und kann vor der ersten Runde geändert werden.</p>
        ${hasOpenRound ? `<div class="notice warning">Eine Draft-Runde läuft oder wartet auf ein Resultat. Die Anwesenheit ist deshalb gesperrt.</div>` : `
          <form id="attendance-form">
            <div class="check-grid">${sortedAthletes.map((athlete) => `
              <label class="check-row"><input type="checkbox" name="athlete_ids" value="${athlete.id}" ${presentIds.includes(athlete.id) ? "checked" : ""}>
              <span>${escapeHtml(athlete.name)}</span></label>`).join("")}</div>
            <button class="button-secondary" type="submit">Anwesenheit speichern</button>
          </form>`}
      </section>
      ${latest ? `
        <section class="panel">
          <h3>Runden</h3>
          <div class="training-list">${state.rounds.filter((round) => round.training_id === training.id).sort((a, b) => b.round_number - a.round_number).map((round) => `
            <div class="training-row">
              <div><strong>Runde ${round.round_number}${round.mode === "balanced" ? " · ausgeglichen gemischt" : " · Draft"}</strong><p>${roundStatus(round.status)}</p></div>
              <button class="button-secondary small-button" type="button" data-action="open-round" data-id="${round.id}" data-origin="admin">Ansehen</button>
            </div>`).join("")}</div>
          ${latest.status === "played" ? `<button class="button" type="button" data-action="balanced-round" data-id="${training.id}">Neue Runde zufällig ausgleichen</button>` : ""}
        </section>` : `
        <section class="panel">
          <h3>Teams erstellen</h3>
          <p class="help">Wähle zwei bis vier anwesende Sportler als Teammaster aus.</p>
          <form id="leaders-form">
            <div class="check-grid">${presentAthletes.map((athlete) => `
              <label class="check-row"><input type="checkbox" name="leader_ids" value="${escapeHtml(athlete.id)}">
              <span>${escapeHtml(athlete.name)}</span></label>`).join("")}</div>
            ${presentAthletes.length < 2 ? `<p class="help">Mindestens zwei aktive Sportler müssen für dieses Training als anwesend markiert sein.</p>` : ""}
            <button class="button" type="submit" ${presentAthletes.length < 2 ? "disabled" : ""}>Draft starten</button>
          </form>
        </section>`}`;
  }

  function roundStatus(status) {
    if (status === "draft") return "Draft läuft";
    if (status === "complete") return "Teams vollständig · Resultat offen";
    return "Gespielt";
  }

  function renderSportler() {
    const trainings = [...state.trainings].sort((a, b) => a.training_date.localeCompare(b.training_date));
    if (state.trainingId) return renderSportlerTraining();
    return `
      ${displayNotice()}
      <div class="section-heading">
        <div><p class="eyebrow">TV Güttingen</p><h1>Trainings</h1></div>
        <button class="button-secondary" type="button" data-action="home">Startseite</button>
      </div>
      <div class="training-list">${trainings.map((training) => `
        <div class="training-row training-${trainingDateStatus(training)}">
          <div><strong>${escapeHtml(training.name)}</strong><p>${escapeHtml(trainingLabel(training))} ${trainingStatusBadge(training)}</p></div>
          <button class="button-secondary small-button" type="button" data-action="open-sportler-training" data-id="${training.id}">Öffnen</button>
        </div>`).join("")}</div>
      <p class="help">Resultate und Sieg-Punkte werden jeweils nur im einzelnen Training angezeigt.</p>`;
  }

  function renderSportlerTraining() {
    const training = trainingById(state.trainingId);
    if (!training) return `<button class="button-secondary" type="button" data-action="back-sportler">Zurück</button>`;
    const rounds = state.rounds
      .filter((round) => round.training_id === training.id)
      .sort((a, b) => b.round_number - a.round_number);
    return `
      ${displayNotice()}
      <div class="section-heading">
        <div><p class="eyebrow">${escapeHtml(dateLabel(training.training_date))}</p><h1>${escapeHtml(training.name)}</h1></div>
        <button class="button-secondary" type="button" data-action="back-sportler">Zurück zu Trainings</button>
      </div>
      ${rounds.length ? `
        <section class="panel">
          <h2>Runden</h2>
          <div class="training-list">${rounds.map((round) => `
            <div class="training-row">
              <div><strong>Runde ${round.round_number}${round.mode === "balanced" ? " · neu gemischt" : ""}</strong><p>${roundStatus(round.status)}</p></div>
              <button class="button-secondary small-button" type="button" data-action="open-round" data-id="${round.id}" data-origin="sportler">Öffnen</button>
            </div>`).join("")}</div>
        </section>` : `<div class="notice">Für dieses Training wurde noch keine Teamauswahl gestartet.</div>`}
      <section class="panel"><h2>Punktekonto · dieses Training</h2>${scoreboardRows(training.id)}</section>`;
  }

  function renderTrainingChooser(mode) {
    const isAttendance = mode === "attendance";
    const title = isAttendance ? "Anwesenheit" : "Teams erstellen";
    const action = isAttendance ? "open-attendance-training" : "open-team-training";
    const trainings = [...state.trainings]
      .sort((a, b) => a.training_date.localeCompare(b.training_date));
    const trainingsWithAttendance = new Set(state.attendance.map((row) => row.training_id));
    const availableTrainings = isAttendance
      ? trainings
      : trainings.filter((training) => trainingsWithAttendance.has(training.id));
    return `
      ${displayNotice()}
      <div class="section-heading">
        <div><p class="eyebrow">TV Güttingen</p><h1>${title}</h1></div>
        <button class="button-secondary" type="button" data-action="home">Startseite</button>
      </div>
      <p class="help">${isAttendance ? "Wähle ein Training und trage ein, wer anwesend war oder sein wird." : "Wähle ein Training. Die Teams werden anhand der dort erfassten Anwesenheit erstellt."}</p>
      ${availableTrainings.length ? `<div class="training-list">${availableTrainings.map((training) => `
          <div class="training-row training-${trainingDateStatus(training)}">
            <div><strong>${escapeHtml(training.name)}</strong><p>${escapeHtml(dateLabel(training.training_date))} ${trainingStatusBadge(training)}</p></div>
            <button class="button-secondary small-button" type="button" data-action="${action}" data-id="${escapeHtml(training.id)}">Auswählen</button>
          </div>`).join("")}</div>` : `<section class="panel">
        <p class="muted">Es gibt noch keine Trainings mit gespeicherter Anwesenheit.</p>
        <button class="button" type="button" data-action="open-attendance">Zur Anwesenheit</button>
      </section>`}`;
  }

  function renderAttendance() {
    if (!state.trainingId) return renderTrainingChooser("attendance");
    const training = trainingById(state.trainingId);
    if (!training) return `<button class="button-secondary" type="button" data-action="back-attendance">Zurück</button>`;
    const presentIds = new Set(state.attendance
      .filter((row) => row.training_id === training.id)
      .map((row) => row.athlete_id));
    const athletes = state.athletes
      .filter((athlete) => athlete.active)
      .sort((a, b) => a.name.localeCompare(b.name, "de"));
    const hasRounds = state.rounds.some((round) => round.training_id === training.id);
    return `
      ${displayNotice()}
      <div class="section-heading">
        <div><p class="eyebrow">${escapeHtml(dateLabel(training.training_date))}</p><h1>${escapeHtml(training.name)}</h1></div>
        <button class="button-secondary" type="button" data-action="back-attendance">Zurück zu Trainings</button>
      </div>
      <section class="panel">
        <h2>Anwesenheit</h2>
        <p class="help">Jeder kann hier ohne Admin-Anmeldung eintragen, wer bei diesem Training anwesend war oder sein wird.</p>
        ${hasRounds ? `<div class="notice warning">Die Anwesenheit kann nach dem Start einer Teamauswahl nicht mehr geändert werden.</div>` : `
          <form id="attendance-form">
            <div class="check-grid">${athletes.map((athlete) => `
              <label class="check-row"><input type="checkbox" name="athlete_ids" value="${escapeHtml(athlete.id)}" ${presentIds.has(athlete.id) ? "checked" : ""}>
              <span>${escapeHtml(athlete.name)}</span></label>`).join("")}</div>
            <button class="button" type="submit">Anwesenheit speichern</button>
          </form>`}
      </section>`;
  }

  function renderTeams() {
    if (!state.trainingId) return renderTrainingChooser("teams");
    const training = trainingById(state.trainingId);
    if (!training) return `<button class="button-secondary" type="button" data-action="back-team-list">Zurück</button>`;
    const attendanceIds = new Set(state.attendance
      .filter((row) => row.training_id === training.id)
      .map((row) => row.athlete_id));
    const presentAthletes = state.athletes
      .filter((athlete) => athlete.active && attendanceIds.has(athlete.id))
      .sort((a, b) => a.name.localeCompare(b.name, "de"));
    const rounds = state.rounds
      .filter((round) => round.training_id === training.id)
      .sort((a, b) => b.round_number - a.round_number);
    const activeRound = rounds.find((round) => round.status !== "played");
    return `
      ${displayNotice()}
      <div class="section-heading">
        <div><p class="eyebrow">${escapeHtml(dateLabel(training.training_date))}</p><h1>${escapeHtml(training.name)}</h1></div>
        <button class="button-secondary" type="button" data-action="back-team-list">Zurück zu Trainings</button>
      </div>
      <section class="panel">
        <h2>Anwesende Sportler · ${presentAthletes.length}</h2>
        ${presentAthletes.length
          ? `<ul class="name-chips">${presentAthletes.map((athlete) => `<li>${escapeHtml(athlete.name)}</li>`).join("")}</ul>`
          : `<p class="muted">Für dieses Training ist noch niemand als anwesend erfasst. <button class="link-button" type="button" data-action="change-attendance">Anwesenheit eintragen</button></p>`}
      </section>
      ${rounds.length ? `
        <section class="panel">
          <h2>Runden</h2>
          <div class="training-list">${rounds.map((round) => `
            <div class="training-row">
              <div><strong>Runde ${round.round_number}</strong><p>${roundStatus(round.status)}</p></div>
              <button class="button-secondary small-button" type="button" data-action="open-round" data-id="${escapeHtml(round.id)}" data-origin="teams">Öffnen</button>
            </div>`).join("")}</div>
        </section>` : ""}
      ${activeRound ? `<div class="notice">Es gibt bereits eine offene Runde. Öffne sie, um die Teamauswahl fortzusetzen.</div>` : `
        <section class="panel">
          <h2>Neue Teams erstellen</h2>
          <p class="help">Wähle zwei bis vier anwesende Sportler als Teammaster aus.</p>
          ${presentAthletes.length < 2 ? `<p class="muted">Mindestens zwei Sportler müssen anwesend sein, um Teams zu erstellen.</p>` : `
            <form id="leaders-form">
              <div class="check-grid">${presentAthletes.map((athlete) => `
                <label class="check-row"><input type="checkbox" name="leader_ids" value="${escapeHtml(athlete.id)}">
                <span>${escapeHtml(athlete.name)}</span></label>`).join("")}</div>
              <button class="button" type="submit">Teams erstellen</button>
            </form>`}
        </section>`}`;
  }

  function renderRound() {
    const round = state.rounds.find((item) => item.id === state.roundId);
    const training = round && trainingById(round.training_id);
    if (!round || !training) return `<button class="button-secondary" type="button" data-action="home">Zurück</button>`;
    const teams = teamsForRound(round.id);
    const attendanceIds = state.attendance.filter((row) => row.training_id === training.id).map((row) => row.athlete_id);
    const pickedIds = state.teamMembers.filter((member) => member.round_id === round.id).map((member) => member.athlete_id);
    const available = attendanceIds
      .filter((id) => !pickedIds.includes(id))
      .map((id) => state.athletes.find((athlete) => athlete.id === id))
      .filter((athlete) => athlete?.active);
    const currentTeam = round.mode === "draft" && round.status === "draft" ? nextDraftTeam(round.id) : null;
    const backAction = state.roundOrigin === "admin" ? "back-admin-training"
      : state.roundOrigin === "teams" ? "back-teams" : "back-sportler";
    const matches = state.matches
      .filter((item) => item.round_id === round.id)
      .sort((a, b) => a.played_at.localeCompare(b.played_at));
    return `
      ${displayNotice()}
      <div class="section-heading">
        <div><p class="eyebrow">${escapeHtml(training.name)} · Runde ${round.round_number}</p><h1>${round.mode === "balanced" ? "Ausgeglichene Teams" : "Teamauswahl"}</h1></div>
        <button class="button-secondary" type="button" data-action="${backAction}">Zurück</button>
      </div>
      ${currentTeam ? `<div class="notice"><strong>Jetzt wählt: ${escapeHtml(teamLeaderName(currentTeam))}</strong> · Snake-Draft: Nach jeder Runde wechselt die Reihenfolge.</div>` : ""}
      <section>
        <div class="section-heading"><h2>Teams</h2><span class="badge">${teams.length} Teams</span></div>
        <div class="team-grid">${teams.map((team) => {
          const members = membersForTeam(round.id, team.id);
          const isCurrent = currentTeam?.id === team.id;
          return `<article class="team-card ${isCurrent ? "current" : ""}">
            <div class="team-title"><span>${escapeHtml(team.label)}</span>${isCurrent ? `<span class="badge gold">Am Zug</span>` : ""}</div>
            ${team.leader_id ? `<p class="help">Teamleader: ${escapeHtml(teamLeaderName(team))}</p>` : ""}
            <ul>${members.map((member) => `<li>${escapeHtml(member.name)}</li>`).join("") || "<li class=\"muted\">Noch keine Spieler</li>"}</ul>
          </article>`;
        }).join("")}</div>
      </section>
      ${currentTeam && available.length ? `
        <section class="panel">
          <div class="section-heading"><h2>Anonyme Auswahl</h2><span class="badge">${available.length} frei</span></div>
          <p class="help">Die Werte-Karten zeigen keinen Namen. Die Liste der freien Namen ist auf Wunsch sichtbar; nach einem Pick wird der Spieler sofort dem Team zugeordnet.</p>
          <div class="candidate-grid">${available.map((athlete) => `
            <article class="candidate">
              <div class="candidate-stats">
                <div class="metric"><small>Schnelligkeit</small><strong>${athlete.speed}</strong></div>
                <div class="metric"><small>Intelligenz</small><strong>${athlete.intelligence}</strong></div>
                <div class="metric"><small>Einsatz</small><strong>${athlete.effort}</strong></div>
              </div>
              <button class="button" type="button" data-action="pick" data-athlete="${athlete.id}" data-team="${currentTeam.id}" data-round="${round.id}">Dieses Profil wählen</button>
            </article>`).join("")}</div>
          <div class="section-heading"><h3>Noch nicht gewählt · Namen sichtbar</h3></div>
          <ul class="name-chips">${available.map((athlete) => `<li>${escapeHtml(athlete.name)}</li>`).join("")}</ul>
        </section>` : ""}
      ${matches.map((match) => renderMatchSummary(
        match,
        state.matchResults.filter((item) => item.match_id === match.id),
        teams
      )).join("")}
      ${["complete", "played"].includes(round.status) ? renderResultForm(round.id, teams, matches.length > 0) : ""}
      ${round.status === "played" ? `
        <section class="panel">
          <h2>Nächste Runde</h2>
          <p class="help">Die Spieler werden zufällig verteilt. Die bisherigen Sieg-Punkte aus diesem Training bestimmen eine ausgeglichene Aufteilung.</p>
          <button class="button" type="button" data-action="balanced-round" data-id="${training.id}">Neue Runde zufällig ausgleichen</button>
        </section>` : ""}
      ${available.length === 0 && round.status === "draft" ? `<div class="notice">Alle anwesenden Sportler sind einem Team zugeordnet.</div>` : ""}
      <section class="panel"><h2>Punktekonto · dieses Training</h2>${scoreboardRows(training.id)}</section>`;
  }

  function teamLeaderName(team) {
    return state.athletes.find((athlete) => athlete.id === team.leader_id)?.name || "Team";
  }

  function renderResultForm(roundId, teams, hasPreviousResults) {
    return `
      <section class="panel">
        <h2>${hasPreviousResults ? "Weiteres Spielresultat eintragen" : "Spielresultat eintragen"}</h2>
        <p class="help">Du kannst mehrere Spiele mit diesen Teams erfassen. Für jedes Resultat erhält jeder Spieler je nach Ausgang +3, +1 oder 0 Punkte.</p>
        <form id="result-form" data-round="${roundId}">
          <label class="field"><span>Sportart / Spiel</span><input name="game_name" required maxlength="100" placeholder="z. B. Fussball, Basketball"></label>
          ${teams.map((team) => `
            <div class="result-line">
              <label for="score-${team.id}">${escapeHtml(team.label)}</label>
              <input class="score-input" id="score-${team.id}" name="score-${team.id}" type="number" min="0" step="1" required value="0">
            </div>`).join("")}
          <button class="button" type="submit">Resultat speichern</button>
        </form>
      </section>`;
  }

  function renderMatchSummary(match, results, teams) {
    return `
      <section class="panel">
        <h2>${escapeHtml(match.game_name)} · Resultat</h2>
        <div class="result-summary">${results.map((result) => {
          const team = teams.find((item) => item.id === result.team_id);
          return `<span class="badge">${escapeHtml(team?.label || "Team")}: ${result.score}</span>`;
        }).join("")}</div>
        <p class="help">Individuelle Sieg-Punkte wurden gutgeschrieben.</p>
      </section>`;
  }

  function scoreboardRows(trainingId) {
    if (!trainingId) return `<p class="muted">Wähle ein Training, um dessen Punkte zu sehen.</p>`;
    const ranked = state.athletes
      .filter((athlete) => athlete.active)
      .map((athlete) => ({ athlete, points: pointsForAthlete(athlete.id, trainingId) }))
      .sort((a, b) => b.points - a.points || a.athlete.name.localeCompare(b.athlete.name, "de"));
    if (ranked.length === 0) return `<p class="muted">Noch keine Spieler-Punkte vorhanden.</p>`;
    return `<div class="score-list">${ranked.map(({ athlete, points }, index) => `
      <div class="score-row"><span class="rank">${index + 1}.</span><strong>${escapeHtml(athlete.name)}</strong><span class="points">${points} P</span></div>`).join("")}</div>`;
  }

  function renderScoreboard() {
    const trainings = [...state.trainings].sort((a, b) => b.training_date.localeCompare(a.training_date));
    return `
      <section class="panel">
        <h2>Punktekonto pro Training</h2>
        <p class="help">Sieg: 3 Punkte · Unentschieden: 1 Punkt · Niederlage: 0 Punkte. Punkte aus anderen Trainings fliessen nicht ein.</p>
        ${trainings.length ? trainings.map((training) => `
          <section class="panel">
            <h3>${escapeHtml(training.name)}</h3>
            <p class="help">${escapeHtml(dateLabel(training.training_date))}</p>
            ${scoreboardRows(training.id)}
          </section>`).join("") : `<p class="muted">Noch keine Trainings vorhanden.</p>`}
      </section>`;
  }

  function performanceRange() {
    const trainings = [...state.trainings]
      .sort((a, b) => a.training_date.localeCompare(b.training_date));
    const lastIndex = Math.max(0, trainings.length - 1);
    const start = Math.max(0, Math.min(Number(state.performanceStartIndex) || 0, lastIndex));
    return { trainings, start, end: lastIndex };
  }

  function recordLegacy(record) {
    return Math.max(0, new Date().getFullYear() - Number(record.record_year));
  }

  function formatClockTime(value) {
    const hundredthsTotal = Math.round(Number(value) * 100);
    const minutes = Math.floor(hundredthsTotal / 6000);
    const seconds = Math.floor((hundredthsTotal % 6000) / 100);
    const hundredths = hundredthsTotal % 100;
    return [minutes, seconds, hundredths].map((part) => String(part).padStart(2, "0")).join(":");
  }

  function formatPerformanceValue(value, record) {
    if (record.value_format === "clock") return formatClockTime(value);
    const digits = Number(record.decimal_places);
    const formatted = Number(value).toFixed(digits);
    return record.unit ? `${formatted} ${record.unit}` : formatted;
  }

  function parsePerformanceInput(rawValue, record) {
    const raw = String(rawValue).trim();
    let value;
    if (record.value_format === "clock") {
      const clock = raw.match(/^(\d{1,2})([.,])([0-5]\d)\2(\d{2})$/);
      const legacyClock = raw.match(/^(\d{1,2}):([0-5]\d):(\d{2})$/);
      if (clock) {
        value = Number(clock[1]) * 60 + Number(clock[3]) + Number(clock[4]) / 100;
      } else if (legacyClock) {
        value = Number(legacyClock[1]) * 60 + Number(legacyClock[2]) + Number(legacyClock[3]) / 100;
      } else {
        throw new Error("Zeit als Minuten.Sekunden.Hundertstel eingeben, z. B. 2.08.82 oder 2,08,82.");
      }
    } else if (record.value_format === "decimal") {
      const decimal = raw.match(/^(\d+)(?:[.,](\d{1,3}))?$/);
      if (!decimal) {
        const formatHint = record.id === "100m"
          ? "100-m-Zeit als Sekunden und Hundertstel eingeben, z. B. 12,34 oder 12.34."
          : "Meterwert mit zwei Nachkommastellen eingeben, z. B. 12,34 oder 12.34.";
        throw new Error(formatHint);
      }
      value = Number(`${decimal[1]}.${decimal[2] || "0"}`);
    } else {
      value = Number(raw.replace(",", "."));
    }
    if (!Number.isFinite(value) || value <= 0) {
      throw new Error(`Ungültiger Wert für ${record.discipline}.`);
    }
    if (record.value_format === "integer" && !Number.isInteger(value)) {
      throw new Error(`${record.discipline} muss als ganze Zahl eingegeben werden.`);
    }
    return Number(value.toFixed(3));
  }

  function performanceDifference(record, value) {
    const raw = record.lower_is_better
      ? (Number(record.record_value) - value) / Number(record.record_value) * 100
      : (value - Number(record.record_value)) / Number(record.record_value) * 100;
    return `${raw > 0 ? "+" : ""}${raw.toFixed(1)}%`;
  }

  function renderHallOfFame() {
    const records = [...state.hallOfFame].sort((a, b) =>
      Number(a.record_year) - Number(b.record_year) || Number(a.sort_order) - Number(b.sort_order)
    );
    if (!records.length) return `<div class="notice">Die Hall-of-Fame-Daten sind noch nicht verfügbar.</div>`;
    const currentYear = new Date().getFullYear();
    return `
      <section class="panel">
        <h2>Rekorde nach längster Legacy</h2>
        <p class="help">Legacy wird in ganzen Jahren ab dem Anlassjahr berechnet (Stand ${currentYear}).</p>
        <div class="performance-table-wrap">
          <table class="performance-table">
            <thead><tr><th>Disziplin</th><th>Bestmarke</th><th>Turner</th><th>Anlass</th><th>Legacy</th></tr></thead>
            <tbody>${records.map((record) => {
              const legacy = recordLegacy(record);
              return `<tr>
                <td>${escapeHtml(record.discipline)}</td>
                <td><strong>${escapeHtml(record.record_display)}</strong></td>
                <td>${escapeHtml(record.record_holder)}</td>
                <td>${escapeHtml(`${record.event} ${record.record_year}`)}</td>
                <td class="legacy">${legacy} ${legacy === 1 ? "Jahr" : "Jahre"} · seit ${record.record_year}</td>
              </tr>`;
            }).join("")}</tbody>
          </table>
        </div>
      </section>`;
  }

  function renderPerformanceDisciplineSelector() {
    if (!state.hallOfFame.length) return `<div class="notice">Es sind keine Disziplinen verfügbar.</div>`;
    const selectedDisciplineId = state.performanceDisciplineId || state.hallOfFame[0].id;
    return `
      <section class="panel">
        <label class="field"><span>Disziplin</span>
          <select id="performance-discipline-select" name="discipline_id">${state.hallOfFame.map((record) => `
            <option value="${escapeHtml(record.id)}" ${record.id === selectedDisciplineId ? "selected" : ""}>${escapeHtml(record.discipline)}</option>`).join("")}</select>
        </label>
      </section>`;
  }

  function renderRankingDateFilters() {
    const { trainings, start, end } = performanceRange();
    if (!trainings.length) {
      return `
        <section class="panel">
          <h2>Zeitraum der Rangliste</h2>
          <p class="help">Im Trainingsplan sind keine Trainings für die Rangliste verfügbar.</p>
        </section>`;
    }
    return `
      <section class="panel">
        <h2>Zeitraum der Rangliste</h2>
        <div class="range-field">
          <label for="range-start">Von: ${escapeHtml(dateLabel(trainings[start]?.training_date))}</label>
          <input id="range-start" name="start_index" type="range" min="0" max="${trainings.length - 1}" step="1" value="${start}">
        </div>
        <p class="help">Bis: ${escapeHtml(dateLabel(trainings[end]?.training_date))} (letztes Training im Plan)</p>
      </section>`;
  }

  function renderTrainingValueEntry() {
    const trainingsWithAttendance = new Set(state.attendance.map((row) => row.training_id));
    const trainings = state.trainings
      .filter((training) => trainingsWithAttendance.has(training.id))
      .sort((a, b) => a.training_date.localeCompare(b.training_date));
    const records = state.hallOfFame;
    if (!records.length) return "";
    if (!trainings.length) {
      return `<section class="panel"><h2>Trainingswerte eintragen</h2><p class="muted">Erfasse zuerst die Anwesenheit für ein Training. Danach erscheint es hier zur Werteingabe.</p></section>`;
    }
    const trainingId = trainings.some((training) => training.id === state.entryTrainingId)
      ? state.entryTrainingId
      : trainings[0].id;
    const disciplineId = state.performanceDisciplineId || records[0].id;
    const record = records.find((item) => item.id === disciplineId) || records[0];
    const attendanceIds = new Set(state.attendance
      .filter((row) => row.training_id === trainingId)
      .map((row) => row.athlete_id));
    const existing = state.trainingValues.filter((item) =>
      item.training_id === trainingId && item.discipline_id === record.id
    );
    const existingAthleteIds = new Set(existing.map((item) => item.athlete_id));
    const athletes = state.athletes
      .filter((athlete) => attendanceIds.has(athlete.id) || existingAthleteIds.has(athlete.id))
      .sort((a, b) => a.name.localeCompare(b.name, "de"));
    const isClock = record.value_format === "clock";
    const isDecimal = record.value_format === "decimal";
    const inputHelp = isClock
      ? "800-m- und 1000-m-Zeiten als Minuten.Sekunden.Hundertstel eingeben, z. B. 2.08.82 oder 2,08,82."
      : record.id === "100m"
        ? "100-m-Zeiten als Sekunden und Hundertstel eingeben, z. B. 12,34 oder 12.34."
        : isDecimal
          ? "Meterwerte mit zwei Nachkommastellen eingeben, z. B. 12,34 oder 12.34."
          : "Ganze Zahl eingeben.";
    return `
      <section class="panel">
        <h2>Trainingswerte eintragen</h2>
        <p class="help">Bereits gespeicherte Werte sind vorausgefüllt und werden unverändert nicht erneut gespeichert. ${inputHelp}</p>
        <label class="field"><span>Training</span>
            <select id="entry-training-select" name="training_id">${trainings.map((training) => `
              <option value="${escapeHtml(training.id)}" ${training.id === trainingId ? "selected" : ""}>${escapeHtml(training.name)} · ${escapeHtml(dateLabel(training.training_date))} · ${trainingDateStatus(training) === "past" ? "Vergangen" : trainingDateStatus(training) === "today" ? "Heute" : "Zukünftig"}</option>`).join("")}</select>
        </label>
        ${athletes.length ? `
          <form id="training-value-form">
            <input type="hidden" name="training_id" value="${escapeHtml(trainingId)}">
            <input type="hidden" name="discipline_id" value="${escapeHtml(record.id)}">
            <div class="value-entry-list">${athletes.map((athlete) => {
              const current = existing.find((item) => item.athlete_id === athlete.id);
              const value = current
                ? isClock ? formatClockTime(current.value).replace(/:/g, ".") : String(current.value)
                : "";
              const inputAttributes = isClock || isDecimal
                ? `inputmode="decimal" placeholder="${isClock ? "2.08.82" : "12,34"}"`
                : 'inputmode="numeric" min="0" step="1" placeholder="z. B. 47"';
              return `<label class="value-entry-row">
                <span>${escapeHtml(athlete.name)}</span>
                <input name="value-${escapeHtml(athlete.id)}" type="${isClock || isDecimal ? "text" : "number"}" ${inputAttributes}
                  value="${escapeHtml(value)}">
              </label>`;
            }).join("")}</div>
            <button class="button" type="submit">Werte speichern</button>
          </form>`           : `<p class="muted">Für dieses Training sind noch keine Sportler als anwesend erfasst oder Trainingswerte gespeichert.</p>`}
      </section>`;
  }

  function renderTrainingValueRanking() {
    const { trainings, start, end } = performanceRange();
    const record = state.hallOfFame.find((item) => item.id === state.performanceDisciplineId)
      || state.hallOfFame[0];
    if (!record) return "";
    const includedTrainingIds = new Set(trainings.slice(start, end + 1).map((training) => training.id));
    const bestByAthlete = new Map();
    state.trainingValues
      .filter((item) => item.discipline_id === record.id && includedTrainingIds.has(item.training_id))
      .forEach((item) => {
        const value = Number(item.value);
        const current = bestByAthlete.get(item.athlete_id);
        if (current == null || (record.lower_is_better ? value < current : value > current)) {
          bestByAthlete.set(item.athlete_id, value);
        }
      });
    const athletes = state.athletes.filter((athlete) => athlete.active);
    const ranked = athletes.map((athlete) => ({ athlete, value: bestByAthlete.get(athlete.id) ?? null }))
      .sort((a, b) => {
        if (a.value == null && b.value != null) return 1;
        if (b.value == null && a.value != null) return -1;
        if (a.value == null) return a.athlete.name.localeCompare(b.athlete.name, "de");
        const difference = record.lower_is_better ? a.value - b.value : b.value - a.value;
        return difference || a.athlete.name.localeCompare(b.athlete.name, "de");
      });
    const legacy = recordLegacy(record);
    let rank = 0;
    const rows = ranked.map(({ athlete, value }) => {
      const currentRank = value == null ? null : ++rank;
      return `<tr class="${currentRank != null && currentRank <= 4 ? "top-four" : ""}">
        <td>${currentRank == null ? "–" : `${currentRank}.`}</td>
        <td><button class="history-link" type="button" data-action="show-value-history" data-athlete="${escapeHtml(athlete.id)}" aria-label="Trainingswerte von ${escapeHtml(athlete.name)} anzeigen">${escapeHtml(athlete.name)}</button></td>
        <td>${value == null ? "–" : `<strong>${escapeHtml(formatPerformanceValue(value, record))}</strong><small>Abweichung zum Rekord: ${escapeHtml(performanceDifference(record, value))}</small>`}</td>
      </tr>`;
    }).join("");
    const hasValues = ranked.some((item) => item.value != null);
    const emptyMessage = trainings.length
      ? "Für diese Disziplin und den gewählten Zeitraum sind noch keine Werte eingetragen."
      : "Im Trainingsplan sind noch keine Trainings für diese Rangliste verfügbar.";
    return `
      <section class="panel">
        <h2>${escapeHtml(record.discipline)} · Bestwerte</h2>
        <div class="performance-record">
          <span>Hall-of-Fame-Rekord</span>
          <strong>${escapeHtml(record.record_display)}</strong>
          <p class="help">${escapeHtml(record.record_holder)} · ${escapeHtml(`${record.event} ${record.record_year}`)} · Legacy ${legacy} ${legacy === 1 ? "Jahr" : "Jahre"}</p>
        </div>
        <p class="help">Die Abweichung ist richtungsbereinigt: Ein Plus bedeutet besser als der Rekord; bei Laufzeiten ist eine kürzere Zeit besser.</p>
        ${hasValues ? "" : `<p class="help">${emptyMessage}</p>`}
        <div class="performance-table-wrap">
          <table class="performance-table">
            <thead><tr><th>Rang</th><th>Name</th><th>Wert</th></tr></thead>
            <tbody>${rows}</tbody>
          </table>
        </div>
      </section>`;
  }

  function renderTrainingValueHistory() {
    const athlete = state.athletes.find((item) => item.id === state.performanceAthleteId);
    const record = state.hallOfFame.find((item) => item.id === state.performanceDisciplineId)
      || state.hallOfFame[0];
    if (!athlete || !record) return "";
    const trainingById = new Map(state.trainings.map((training) => [training.id, training]));
    const history = state.trainingValues
      .filter((item) => item.athlete_id === athlete.id
        && item.discipline_id === record.id
        && trainingById.has(item.training_id))
      .map((item) => ({ training: trainingById.get(item.training_id), value: Number(item.value) }))
      .sort((a, b) =>
        a.training.training_date.localeCompare(b.training.training_date)
        || a.training.name.localeCompare(b.training.name, "de")
      );
    return `
      <section id="athlete-value-history" class="panel">
        <div class="section-heading">
          <div><p class="eyebrow">${escapeHtml(record.discipline)}</p><h2>Trainingsverlauf · ${escapeHtml(athlete.name)}</h2></div>
          <button class="button-secondary small-button" type="button" data-action="close-value-history">Schliessen</button>
        </div>
        <p class="help">Vollständiger Verlauf dieser Disziplin, unabhängig vom gewählten Zeitraum.</p>
        ${history.length ? `
          <div class="performance-table-wrap">
            <table class="performance-table">
              <thead><tr><th>Training</th><th>Datum</th><th>Wert</th></tr></thead>
              <tbody>${history.map(({ training, value }) => `<tr>
                <td>${escapeHtml(training.name)}</td>
                <td>${escapeHtml(dateLabel(training.training_date))}</td>
                <td><strong>${escapeHtml(formatPerformanceValue(value, record))}</strong></td>
              </tr>`).join("")}</tbody>
            </table>
          </div>` : `<p class="muted">Für ${escapeHtml(athlete.name)} gibt es in dieser Disziplin noch keine Werte.</p>`}
      </section>`;
  }

  function bestValueForAthlete(athleteId, record) {
    const values = state.trainingValues
      .filter((item) => item.athlete_id === athleteId && item.discipline_id === record.id)
      .map((item) => Number(item.value));
    if (!values.length) return null;
    return values.reduce((best, value) =>
      record.lower_is_better ? Math.min(best, value) : Math.max(best, value)
    );
  }

  function renderPlayerProfiles() {
    const athletes = [...state.athletes].sort((a, b) => a.name.localeCompare(b.name, "de"));
    const athlete = athletes.find((item) => item.id === state.profileAthleteId);
    if (!athlete) {
      return `
        ${displayNotice()}
        <div class="section-heading">
          <div><p class="eyebrow">TV Güttingen</p><h1>Spielerprofile</h1></div>
          <button class="button-secondary" type="button" data-action="home">Startseite</button>
        </div>
        <div class="athlete-list">${athletes.map((item) => `
          <article class="athlete-row">
            <div><strong>${escapeHtml(item.name)}${item.active ? "" : " · inaktiv"}</strong></div>
            <button class="button-secondary small-button" type="button" data-action="open-player-profile" data-id="${escapeHtml(item.id)}">Profil ansehen</button>
          </article>`).join("")}</div>`;
    }

    const trainingsById = new Map(state.trainings.map((training) => [training.id, training]));
    const records = [...state.hallOfFame].sort((a, b) => Number(a.sort_order) - Number(b.sort_order));
    const hallOfFameEntries = records.filter((record) =>
      record.record_holder.trim().toLocaleLowerCase("de")
      === athlete.name.trim().toLocaleLowerCase("de")
    );
    const visits = state.attendance
      .filter((entry) => entry.athlete_id === athlete.id && trainingsById.has(entry.training_id))
      .map((entry) => trainingsById.get(entry.training_id))
      .sort((a, b) => b.training_date.localeCompare(a.training_date));
    const valueHistory = state.trainingValues
      .filter((entry) => entry.athlete_id === athlete.id
        && trainingsById.has(entry.training_id)
        && records.some((record) => record.id === entry.discipline_id))
      .map((entry) => ({
        training: trainingsById.get(entry.training_id),
        record: records.find((record) => record.id === entry.discipline_id),
        value: Number(entry.value)
      }))
      .sort((a, b) =>
        b.training.training_date.localeCompare(a.training.training_date)
        || a.record.discipline.localeCompare(b.record.discipline, "de")
      );
    const rankingRows = records.map((record) => {
      const ranked = state.athletes
        .filter((item) => item.active)
        .map((item) => ({ athlete: item, value: bestValueForAthlete(item.id, record) }))
        .filter((item) => item.value != null)
        .sort((a, b) => {
          const difference = record.lower_is_better ? a.value - b.value : b.value - a.value;
          return difference || a.athlete.name.localeCompare(b.athlete.name, "de");
        });
      const rank = ranked.findIndex((item) => item.athlete.id === athlete.id);
      const best = bestValueForAthlete(athlete.id, record);
      return `<tr>
        <td>${escapeHtml(record.discipline)}</td>
        <td>${rank < 0 ? "–" : `${rank + 1}. von ${ranked.length}`}</td>
        <td>${best == null ? "–" : `<strong>${escapeHtml(formatPerformanceValue(best, record))}</strong>`}</td>
      </tr>`;
    }).join("");

    return `
      ${displayNotice()}
      <div class="section-heading">
        <div><p class="eyebrow">Spielerprofil</p><h1>${escapeHtml(athlete.name)}</h1></div>
        <button class="button-secondary" type="button" data-action="back-player-profiles">Zurück zu Spielerprofilen</button>
      </div>
      <section class="panel">
        <h2>Rangliste aller Disziplinen</h2>
        <div class="performance-table-wrap">
          <table class="performance-table">
            <thead><tr><th>Disziplin</th><th>Rang</th><th>Bestwert</th></tr></thead>
            <tbody>${rankingRows}</tbody>
          </table>
        </div>
      </section>
      <section class="panel">
        <h2>Hall-of-Fame-Einträge</h2>
        ${hallOfFameEntries.length ? `<div class="performance-table-wrap">
          <table class="performance-table">
            <thead><tr><th>Disziplin</th><th>Rekord</th><th>Anlass</th><th>Legacy</th></tr></thead>
            <tbody>${hallOfFameEntries.map((record) => {
              const legacy = recordLegacy(record);
              return `<tr>
                <td>${escapeHtml(record.discipline)}</td>
                <td><strong>${escapeHtml(record.record_display)}</strong></td>
                <td>${escapeHtml(`${record.event} ${record.record_year}`)}</td>
                <td>${legacy} ${legacy === 1 ? "Jahr" : "Jahre"}</td>
              </tr>`;
            }).join("")}</tbody>
          </table>
        </div>` : `<p class="muted">Für ${escapeHtml(athlete.name)} sind keine Hall-of-Fame-Rekorde hinterlegt.</p>`}
      </section>
      <section class="panel">
        <h2>Trainingsbesuche · ${visits.length}</h2>
        ${visits.length ? `<div class="training-list">${visits.map((training) => `
          <div class="training-row training-${trainingDateStatus(training)}">
            <div><strong>${escapeHtml(training.name)}</strong><p>${escapeHtml(dateLabel(training.training_date))} · ${pointsForAthlete(athlete.id, training.id)} Punkte</p></div>
          </div>`).join("")}</div>` : `<p class="muted">Noch keine Trainingsbesuche erfasst.</p>`}
      </section>
      <section class="panel">
        <h2>Trainingswerte</h2>
        ${valueHistory.length ? `<div class="performance-table-wrap">
          <table class="performance-table">
            <thead><tr><th>Training</th><th>Datum</th><th>Disziplin</th><th>Wert</th></tr></thead>
            <tbody>${valueHistory.map(({ training, record, value }) => `<tr>
              <td>${escapeHtml(training.name)}</td>
              <td>${escapeHtml(dateLabel(training.training_date))}</td>
              <td>${escapeHtml(record.discipline)}</td>
              <td><strong>${escapeHtml(formatPerformanceValue(value, record))}</strong></td>
            </tr>`).join("")}</tbody>
          </table>
        </div>` : `<p class="muted">Für ${escapeHtml(athlete.name)} sind noch keine Trainingswerte erfasst.</p>`}
      </section>`;
  }

  function renderPerformance() {
    app.innerHTML = `
      ${displayNotice()}
      <div class="section-heading">
        <div><p class="eyebrow">TV Güttingen</p><h1>Trainingswerte</h1></div>
        <button class="button-secondary" type="button" data-action="home">Startseite</button>
      </div>
      ${renderPerformanceDisciplineSelector()}
      ${renderTrainingValueEntry()}
      ${renderRankingDateFilters()}
      ${renderTrainingValueRanking()}
      ${state.performanceAthleteId ? renderTrainingValueHistory() : ""}`;
  }

  function render() {
    setAccountArea();
    if (!state.client) return renderConfig();
    if (state.route === "home") return renderHome();
    if (state.route === "login") return renderLogin();
    if (state.route === "admin") return renderAdmin();
    if (state.route === "attendance") {
      app.innerHTML = renderAttendance();
      return;
    }
    if (state.route === "teams") {
      app.innerHTML = renderTeams();
      return;
    }
    if (state.route === "profiles") {
      app.innerHTML = renderPlayerProfiles();
      return;
    }
    if (state.route === "sportler") {
      app.innerHTML = renderSportler();
      return;
    }
    if (state.route === "performance") return renderPerformance();
    if (state.route === "round") {
      app.innerHTML = renderRound();
      return;
    }
    renderHome();
  }

  async function loadData() {
    const queries = await Promise.all([
      state.client.from("athletes").select("*").order("name"),
      state.client.from("trainings").select("*").order("training_date"),
      state.client.from("attendance").select("*"),
      state.client.from("rounds").select("*").order("round_number"),
      state.client.from("teams").select("*").order("team_order"),
      state.client.from("team_members").select("*"),
      state.client.from("picks").select("*").order("pick_order"),
      state.client.from("matches").select("*").order("played_at"),
      state.client.from("match_results").select("*"),
      state.client.from("player_points").select("*"),
      state.client.from("hall_of_fame_records").select("*").order("record_year"),
      state.client.from("training_values").select("*")
    ]);
    const [athletes, trainings, attendance, rounds, teams, teamMembers, picks, matches, matchResults, playerPoints, hallOfFame, trainingValues] =
      queries.map(must);
    Object.assign(state, {
      athletes,
      trainings,
      attendance,
      rounds,
      teams,
      teamMembers,
      picks,
      matches,
      matchResults,
      playerPoints,
      hallOfFame,
      trainingValues
    });
  }

  async function updateAdminStatus() {
    state.session = must(await state.client.auth.getSession()).session;
    if (!state.session?.user) {
      state.isAdmin = false;
      return;
    }
    const result = await state.client
      .from("admins")
      .select("user_id")
      .eq("user_id", state.session.user.id)
      .maybeSingle();
    state.isAdmin = Boolean(must(result));
  }

  async function refresh() {
    state.notice = "";
    await loadData();
    await updateAdminStatus();
    render();
  }

  function connect() {
    if (!config.supabaseUrl || !config.supabaseAnonKey) {
      state.client = null;
      render();
      return;
    }
    if (!window.supabase?.createClient) {
      state.notice = "Die Supabase-Bibliothek konnte nicht geladen werden. Prüfe die Internetverbindung und lade die Seite neu.";
      state.noticeType = "notice error";
      render();
      return;
    }
    try {
      state.client = window.supabase.createClient(config.supabaseUrl, config.supabaseAnonKey);
      state.client.auth.onAuthStateChange((_event, session) => {
        state.session = session;
        refresh().catch(showError);
      });
      refresh().catch(showError);
    } catch (error) {
      showError(error);
    }
  }

  async function balanceAssignments(trainingId) {
    const attendanceIds = state.attendance
      .filter((row) => row.training_id === trainingId)
      .map((row) => row.athlete_id);
    const latest = state.rounds
      .filter((round) => round.training_id === trainingId)
      .sort((a, b) => b.round_number - a.round_number)[0];
    const teamCount = latest ? teamsForRound(latest.id).length : 0;
    if (teamCount < 2 || attendanceIds.length < teamCount) {
      throw new Error("Für eine ausgeglichene Runde fehlen Teams oder anwesende Sportler.");
    }

    const points = new Map(attendanceIds.map((id) => [id, pointsForAthlete(id, trainingId)]));
    const averageVariance = (groups) => {
      const averages = groups.map((group) =>
        group.reduce((sum, athleteId) => sum + points.get(athleteId), 0) / group.length
      );
      const mean = averages.reduce((sum, value) => sum + value, 0) / averages.length;
      return averages.reduce((sum, value) => sum + (value - mean) ** 2, 0) / averages.length;
    };
    let best = null;
    for (let attempt = 0; attempt < 300; attempt += 1) {
      const teamSizes = Array(teamCount).fill(Math.floor(attendanceIds.length / teamCount));
      const extraTeams = Array.from({ length: teamCount }, (_value, index) => index)
        .sort(() => Math.random() - 0.5)
        .slice(0, attendanceIds.length % teamCount);
      extraTeams.forEach((index) => { teamSizes[index] += 1; });

      const roster = attendanceIds
        .map((id) => ({ id, points: points.get(id), tie: Math.random() }))
        .sort((a, b) => b.points - a.points || a.tie - b.tie);
      const groups = Array.from({ length: teamCount }, () => []);
      const sums = Array(teamCount).fill(0);
      roster.forEach((player) => {
        const eligible = groups
          .map((_group, index) => index)
          .filter((index) => groups[index].length < teamSizes[index]);
        const lowestAverage = Math.min(...eligible.map((index) =>
          groups[index].length ? sums[index] / groups[index].length : 0
        ));
        const tied = eligible.filter((index) => {
          const average = groups[index].length ? sums[index] / groups[index].length : 0;
          return average === lowestAverage;
        });
        const teamIndex = tied[Math.floor(Math.random() * tied.length)];
        groups[teamIndex].push(player.id);
        sums[teamIndex] += player.points;
      });

      let variance = averageVariance(groups);
      for (let swap = 0; swap < 200; swap += 1) {
        const firstTeam = Math.floor(Math.random() * teamCount);
        let secondTeam = Math.floor(Math.random() * teamCount);
        if (firstTeam === secondTeam) secondTeam = (secondTeam + 1) % teamCount;
        const firstIndex = Math.floor(Math.random() * groups[firstTeam].length);
        const secondIndex = Math.floor(Math.random() * groups[secondTeam].length);
        [groups[firstTeam][firstIndex], groups[secondTeam][secondIndex]] =
          [groups[secondTeam][secondIndex], groups[firstTeam][firstIndex]];
        const nextVariance = averageVariance(groups);
        if (nextVariance <= variance) {
          variance = nextVariance;
        } else {
          [groups[firstTeam][firstIndex], groups[secondTeam][secondIndex]] =
            [groups[secondTeam][secondIndex], groups[firstTeam][firstIndex]];
        }
      }
      if (!best || variance < best.variance) best = { groups, variance };
    }
    return best.groups.map((athlete_ids) => ({ athlete_ids }));
  }

  app.addEventListener("click", async (event) => {
    const button = event.target.closest("[data-action]");
    if (!button) return;
    const action = button.dataset.action;
    try {
      if (action === "home") {
        state.route = "home";
        state.trainingId = null;
        state.roundId = null;
        state.profileAthleteId = null;
        render();
      } else if (action === "open-admin") {
        state.route = state.isAdmin ? "admin" : "login";
        render();
      } else if (action === "admin-login") {
        state.route = "login";
        render();
      } else if (action === "open-attendance") {
        state.route = "attendance";
        state.trainingId = null;
        render();
      } else if (action === "open-teams") {
        state.route = "teams";
        state.trainingId = null;
        render();
      } else if (action === "open-sportler") {
        state.route = "sportler";
        state.trainingId = null;
        render();
      } else if (action === "open-performance") {
        state.route = "performance";
        render();
      } else if (action === "open-player-profiles") {
        state.route = "profiles";
        state.profileAthleteId = null;
        render();
      } else if (action === "open-player-profile") {
        state.route = "profiles";
        state.profileAthleteId = button.dataset.id;
        render();
      } else if (action === "back-player-profiles") {
        state.profileAthleteId = null;
        render();
      } else if (action === "show-value-history") {
        state.performanceAthleteId = button.dataset.athlete;
        render();
        app.querySelector("#athlete-value-history")?.scrollIntoView({ behavior: "smooth", block: "start" });
      } else if (action === "close-value-history") {
        state.performanceAthleteId = null;
        render();
      } else if (action === "admin-tab") {
        state.adminTab = button.dataset.tab;
        state.trainingId = null;
        render();
      } else if (action === "new-athlete") {
        state.editingAthleteId = "new";
        render();
      } else if (action === "edit-athlete") {
        state.editingAthleteId = button.dataset.id;
        render();
      } else if (action === "cancel-athlete") {
        state.editingAthleteId = null;
        render();
      } else if (action === "toggle-athlete") {
        const result = await state.client.from("athletes")
          .update({ active: button.dataset.active !== "true" })
          .eq("id", button.dataset.id);
        must(result);
        await refresh();
      } else if (action === "admin-training") {
        state.trainingId = button.dataset.id;
        render();
      } else if (action === "back-trainings") {
        state.trainingId = null;
        render();
      } else if (action === "back-admin-training") {
        state.route = "admin";
        state.adminTab = "trainings";
        state.roundId = null;
        render();
      } else if (action === "open-sportler-training") {
        state.route = "sportler";
        state.trainingId = button.dataset.id;
        render();
      } else if (action === "open-attendance-training") {
        state.route = "attendance";
        state.trainingId = button.dataset.id;
        render();
      } else if (action === "open-team-training") {
        state.route = "teams";
        state.trainingId = button.dataset.id;
        render();
      } else if (action === "back-attendance") {
        state.route = "attendance";
        state.trainingId = null;
        render();
      } else if (action === "back-teams") {
        state.route = "teams";
        state.roundId = null;
        render();
      } else if (action === "back-team-list") {
        state.route = "teams";
        state.trainingId = null;
        state.roundId = null;
        render();
      } else if (action === "change-attendance") {
        state.route = "attendance";
        render();
      } else if (action === "back-sportler") {
        state.route = "sportler";
        state.trainingId = null;
        state.roundId = null;
        render();
      } else if (action === "open-round") {
        state.route = "round";
        state.roundId = button.dataset.id;
        state.roundOrigin = button.dataset.origin || "sportler";
        render();
      } else if (action === "pick") {
        button.disabled = true;
        const result = await state.client.rpc("pick_player", {
          p_round_id: button.dataset.round,
          p_athlete_id: button.dataset.athlete,
          p_team_id: button.dataset.team
        });
        const name = must(result);
        await refresh();
        state.notice = `${name} wurde gewählt und dem Team hinzugefügt.`;
        state.noticeType = "notice";
        render();
      } else if (action === "balanced-round") {
        button.disabled = true;
        const assignments = await balanceAssignments(button.dataset.id);
        const result = await state.client.rpc("create_balanced_round", {
          p_training_id: button.dataset.id,
          p_assignments: assignments
        });
        state.roundOrigin = "admin";
        state.roundId = must(result);
        state.route = "round";
        await refresh();
      } else if (action === "sign-out") {
        must(await state.client.auth.signOut());
        state.route = "home";
        await refresh();
      }
    } catch (error) {
      showError(error);
    }
  });

  app.addEventListener("change", (event) => {
    const target = event.target;
    if (target.matches("#performance-discipline-select")) {
      state.performanceDisciplineId = target.value;
      state.performanceAthleteId = null;
      render();
    } else if (target.matches("#entry-training-select")) {
      state.entryTrainingId = target.value;
      render();
    } else if (target.matches("#range-start")) {
      state.performanceStartIndex = Number(target.value);
      state.performanceAthleteId = null;
      render();
    }
  });

  app.addEventListener("submit", async (event) => {
    const form = event.target;
    const formId = form.getAttribute("id");
    event.preventDefault();
    try {
      if (formId === "config-form") {
        const formData = new FormData(form);
        const nextConfig = {
          supabaseUrl: String(formData.get("supabaseUrl")).trim(),
          supabaseAnonKey: String(formData.get("supabaseAnonKey")).trim()
        };
        localStorage.setItem("teamwahl-supabase-config", JSON.stringify(nextConfig));
        location.reload();
      } else if (formId === "login-form") {
        const formData = new FormData(form);
        must(await state.client.auth.signInWithPassword({
          email: String(formData.get("email")).trim(),
          password: String(formData.get("password"))
        }));
        await refresh();
        if (!state.isAdmin) throw new Error("Dieses Konto ist nicht als Admin freigeschaltet.");
        state.route = "admin";
        render();
      } else if (formId === "athlete-form") {
        const formData = new FormData(form);
        const id = String(formData.get("id"));
        const athlete = {
          name: String(formData.get("name")).trim(),
          speed: state.isAdmin ? Number(formData.get("speed")) : null,
          intelligence: state.isAdmin ? Number(formData.get("intelligence")) : null,
          effort: state.isAdmin ? Number(formData.get("effort")) : null
        };
        const savedId = must(await state.client.rpc("save_athlete_profile", {
          p_athlete_id: id || null,
          p_name: athlete.name,
          p_speed: athlete.speed,
          p_intelligence: athlete.intelligence,
          p_effort: athlete.effort
        }));
        if (!savedId) throw new Error("Das Sportlerprofil wurde nicht gespeichert.");
        state.editingAthleteId = null;
        await refresh();
        const refreshed = state.athletes.find((item) => item.id === savedId);
        const abilitiesChanged = state.isAdmin
          && ["speed", "intelligence", "effort"].some((key) => Number(refreshed?.[key]) !== athlete[key]);
        if (!refreshed || refreshed.name !== athlete.name || abilitiesChanged) {
          throw new Error("Supabase hat die Profiländerung nicht vollständig zurückgeliefert. Prüfe die Tabellenrechte und Admin-Freigabe.");
        }
        showMessage("Sportlerprofil gespeichert.");
      } else if (formId === "training-form") {
        const formData = new FormData(form);
        const trainingDate = String(formData.get("training_date"));
        const [year, month, day] = trainingDate.split("-").map(Number);
        const weekday = new Date(year, month - 1, day).getDay();
        if (weekday !== 3 && weekday !== 5) {
          throw new Error("Trainings können nur mittwochs oder freitags angelegt werden.");
        }
        must(await state.client.from("trainings").insert({
          name: String(formData.get("name")).trim(),
          training_date: trainingDate
        }));
        await refresh();
        showMessage("Training wurde angelegt.");
      } else if (formId === "attendance-form") {
        const athleteIds = [...form.querySelectorAll('input[name="athlete_ids"]:checked')].map((input) => input.value);
        must(await state.client.rpc("set_training_attendance", {
          p_training_id: state.trainingId,
          p_athlete_ids: athleteIds
        }));
        await refresh();
        showMessage("Anwesenheit wurde für dieses Training gespeichert.");
      } else if (formId === "leaders-form") {
        const leaderIds = [...form.querySelectorAll('input[name="leader_ids"]:checked')].map((input) => input.value);
        const attendanceIds = new Set(state.attendance
          .filter((row) => row.training_id === state.trainingId)
          .map((row) => row.athlete_id));
        const eligibleIds = new Set(state.athletes
          .filter((athlete) => athlete.active && attendanceIds.has(athlete.id))
          .map((athlete) => athlete.id));
        if (leaderIds.length < 2 || leaderIds.length > 4) {
          throw new Error("Bitte wähle zwei bis vier anwesende Sportler als Teammaster aus.");
        }
        if (new Set(leaderIds).size !== leaderIds.length || leaderIds.some((id) => !eligibleIds.has(id))) {
          throw new Error("Alle Teammaster müssen aktive, für dieses Training anwesende Sportler sein.");
        }
        const result = await state.client.rpc("start_draft", {
          p_training_id: state.trainingId,
          p_leader_ids: leaderIds
        });
        state.roundOrigin = state.route === "teams" ? "teams" : "admin";
        state.roundId = must(result);
        state.route = "round";
        await refresh();
      } else if (formId === "result-form") {
        const roundId = form.dataset.round;
        const formData = new FormData(form);
        const teams = teamsForRound(roundId);
        const scores = teams.map((team) => ({
          team_id: team.id,
          score: Number(formData.get(`score-${team.id}`))
        }));
        const result = await state.client.rpc("record_match_result", {
          p_round_id: roundId,
          p_game_name: String(formData.get("game_name")).trim(),
          p_scores: scores
        });
        must(result);
        await refresh();
        showMessage("Resultat gespeichert und individuelle Sieg-Punkte gutgeschrieben.");
      } else if (formId === "training-value-form") {
        const formData = new FormData(form);
        const trainingId = String(formData.get("training_id"));
        const disciplineId = String(formData.get("discipline_id"));
        const record = state.hallOfFame.find((item) => item.id === disciplineId);
        if (!record) throw new Error("Die gewählte Disziplin ist nicht verfügbar.");
        const attendanceIds = new Set(state.attendance
          .filter((row) => row.training_id === trainingId)
          .map((row) => row.athlete_id));
        const existingValues = state.trainingValues.filter((item) =>
          item.training_id === trainingId && item.discipline_id === disciplineId
        );
        const existingAthleteIds = new Set(existingValues.map((item) => item.athlete_id));
        const existingValueFor = (athleteId) => existingValues
          .find((item) => item.athlete_id === athleteId)?.value;
        const values = state.athletes
          .filter((athlete) => attendanceIds.has(athlete.id) || existingAthleteIds.has(athlete.id))
          .map((athlete) => ({
            athlete,
            raw: String(formData.get(`value-${athlete.id}`) || "").trim()
          }))
          .filter((entry) => entry.raw)
          .map(({ athlete, raw }) => ({
            training_id: trainingId,
            athlete_id: athlete.id,
            discipline_id: disciplineId,
            value: parsePerformanceInput(raw, record),
            existingValue: existingValueFor(athlete.id)
          }))
          .filter((entry) => entry.existingValue == null || Number(entry.existingValue) !== entry.value)
          .map(({ existingValue, ...entry }) => ({
            ...entry,
            updated_by: state.session?.user?.id ?? null,
            updated_at: new Date().toISOString()
          }));
        if (!values.length) {
          showMessage("Es gibt keine neuen oder geänderten Trainingswerte zu speichern.");
          return;
        }
        must(await state.client.from("training_values").upsert(values, {
          onConflict: "training_id,athlete_id,discipline_id"
        }));
        state.entryTrainingId = trainingId;
        state.performanceDisciplineId = disciplineId;
        state.route = "performance";
        await refresh();
        showMessage(`${values.length} Trainingswert${values.length === 1 ? "" : "e"} gespeichert.`);
      }
    } catch (error) {
      showError(error);
    }
  });

  if ("serviceWorker" in navigator) {
    navigator.serviceWorker.register("./sw.js").catch((error) => {
      console.error("Service Worker konnte nicht registriert werden.", error);
    });
  }
  connect();
})();
