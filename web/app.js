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
    playerPoints: []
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

  function pointsForAthlete(athleteId) {
    return state.playerPoints
      .filter((row) => row.athlete_id === athleteId)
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
        <p class="eyebrow">TV Güttingen · Teamwahl</p>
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
    const upcoming = [...state.trainings]
      .sort((a, b) => a.training_date.localeCompare(b.training_date))
      .slice(0, 4);
    app.innerHTML = `
      ${displayNotice()}
      <section class="hero">
        <p class="eyebrow">TV Güttingen</p>
        <h1>Zusammen trainieren.<br>Fair Teams bilden.</h1>
        <p>Trainings verwalten, Teams wählen und Spielergebnisse mit persönlichem Punktekonto festhalten.</p>
      </section>
      <div class="grid">
        <button class="role-card" type="button" data-action="open-sportler">
          <strong>Als Sportler weiter</strong>
          <span>Training öffnen, Draft verfolgen und Teams sowie Resultate ansehen.</span>
        </button>
        <button class="role-card" type="button" data-action="open-admin">
          <strong>Adminbereich</strong>
          <span>Kader, Fähigkeiten, Anwesenheit, Trainings und Ergebnisse verwalten.</span>
        </button>
      </div>
      <section>
        <div class="section-heading"><h2>Nächste Trainings</h2></div>
        ${upcoming.length ? `<div class="training-list">${upcoming.map((training) => `
          <div class="training-row">
            <div><strong>${escapeHtml(training.name)}</strong><p>${escapeHtml(trainingLabel(training))}</p></div>
            <button class="button-secondary small-button" type="button" data-action="open-sportler-training" data-id="${training.id}">Öffnen</button>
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
    if (!state.session?.user || !state.isAdmin) return renderLogin();
    const tabs = [
      ["roster", "Kader"],
      ["trainings", "Trainings"],
      ["scores", "Punktekonto"]
    ];
    app.innerHTML = `
      ${displayNotice()}
      <div class="section-heading">
        <div><p class="eyebrow">Verwaltung</p><h1>Adminbereich</h1></div>
        <button class="button-secondary" type="button" data-action="home">Startseite</button>
      </div>
      <nav class="tabs" aria-label="Adminbereiche">
        ${tabs.map(([id, label]) => `<button class="button-secondary tab ${state.adminTab === id ? "active" : ""}" type="button" data-action="admin-tab" data-tab="${id}">${label}</button>`).join("")}
      </nav>
      ${state.adminTab === "roster" ? renderRoster() : ""}
      ${state.adminTab === "trainings" ? renderAdminTrainings() : ""}
      ${state.adminTab === "scores" ? renderScoreboard() : ""}`;
  }

  function renderRoster() {
    const athletes = [...state.athletes].sort((a, b) => a.name.localeCompare(b.name, "de"));
    const editing = state.editingAthleteId === "new"
      ? { id: "", name: "", speed: 50, intelligence: 50, effort: 50, active: true }
      : athletes.find((athlete) => athlete.id === state.editingAthleteId);
    return `
      <section class="panel">
        <div class="section-heading">
          <div><h2>Sportlerkader</h2><p class="help">Nur angemeldete Admins können Namen und Fähigkeiten ändern.</p></div>
          <button class="button" type="button" data-action="new-athlete">Sportler hinzufügen</button>
        </div>
        ${editing ? renderAthleteForm(editing) : ""}
        <div class="athlete-list">${athletes.map((athlete) => `
          <article class="athlete-row">
            <div>
              <strong>${escapeHtml(athlete.name)}${athlete.active ? "" : " · inaktiv"}</strong>
              <p>Schnelligkeit ${athlete.speed} · Spielintelligenz ${athlete.intelligence} · Einsatz ${athlete.effort}</p>
              <p>${pointsForAthlete(athlete.id)} Sieg-Punkte</p>
            </div>
            <div class="button-row">
              <button class="button-secondary small-button" type="button" data-action="edit-athlete" data-id="${athlete.id}">Bearbeiten</button>
              <button class="link-button" type="button" data-action="toggle-athlete" data-id="${athlete.id}" data-active="${athlete.active}">
                ${athlete.active ? "Deaktivieren" : "Aktivieren"}
              </button>
            </div>
          </article>`).join("")}</div>
      </section>`;
  }

  function renderAthleteForm(athlete) {
    return `
      <form id="athlete-form" class="panel">
        <input type="hidden" name="id" value="${escapeHtml(athlete.id)}">
        <div class="form-grid">
          <label class="field"><span>Name</span><input name="name" required maxlength="100" value="${escapeHtml(athlete.name)}"></label>
          <label class="field"><span>Schnelligkeit (0–100)</span><input name="speed" type="number" min="0" max="100" required value="${athlete.speed}"></label>
          <label class="field"><span>Spielintelligenz (0–100)</span><input name="intelligence" type="number" min="0" max="100" required value="${athlete.intelligence}"></label>
          <label class="field"><span>Einsatz (0–100)</span><input name="effort" type="number" min="0" max="100" required value="${athlete.effort}"></label>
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
          <div class="training-row">
            <div><strong>${escapeHtml(training.name)}</strong><p>${escapeHtml(trainingLabel(training))}</p></div>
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
          <h3>Teamleader festlegen</h3>
          <p class="help">Wähle zwei bis vier anwesende Teamleader. Danach wird automatisch im Snake-Draft abwechselnd gepickt.</p>
          <form id="leaders-form">
            <div class="check-grid">${sortedAthletes.map((athlete) => `
              <label class="check-row"><input type="checkbox" name="leader_ids" value="${athlete.id}" ${presentIds.includes(athlete.id) ? "" : "disabled"}>
              <span>${escapeHtml(athlete.name)}${presentIds.includes(athlete.id) ? "" : " · nicht anwesend"}</span></label>`).join("")}</div>
            <button class="button" type="submit" ${presentIds.length < 2 ? "disabled" : ""}>Draft starten</button>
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
        <div class="training-row">
          <div><strong>${escapeHtml(training.name)}</strong><p>${escapeHtml(trainingLabel(training))}</p></div>
          <button class="button-secondary small-button" type="button" data-action="open-sportler-training" data-id="${training.id}">Öffnen</button>
        </div>`).join("")}</div>
      <section class="panel">
        <h2>Persönliches Punktekonto</h2>
        ${scoreboardRows()}
      </section>`;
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
        </section>` : `<div class="notice">Der Admin hat für dieses Training noch keine Teamauswahl gestartet.</div>`}
      <section class="panel"><h2>Punktekonto</h2>${scoreboardRows()}</section>`;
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
    const backAction = state.roundOrigin === "admin" ? "back-admin-training" : "back-sportler";
    const match = state.matches.find((item) => item.round_id === round.id);
    const currentResults = match
      ? state.matchResults.filter((item) => item.match_id === match.id)
      : [];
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
      ${round.status === "complete" && !match && state.isAdmin ? renderResultForm(round.id, teams) : ""}
      ${match ? renderMatchSummary(match, currentResults, teams) : ""}
      ${round.status === "played" && state.isAdmin ? `
        <section class="panel">
          <h2>Nächste Runde</h2>
          <p class="help">Die Spieler werden zufällig verteilt. Die bisherigen persönlichen Sieg-Punkte bestimmen eine ausgeglichene Aufteilung.</p>
          <button class="button" type="button" data-action="balanced-round" data-id="${training.id}">Neue Runde zufällig ausgleichen</button>
        </section>` : ""}
      ${available.length === 0 && round.status === "draft" ? `<div class="notice">Alle anwesenden Sportler sind einem Team zugeordnet.</div>` : ""}
      <section class="panel"><h2>Punktekonto</h2>${scoreboardRows()}</section>`;
  }

  function teamLeaderName(team) {
    return state.athletes.find((athlete) => athlete.id === team.leader_id)?.name || "Team";
  }

  function renderResultForm(roundId, teams) {
    return `
      <section class="panel">
        <h2>Spielresultat eintragen</h2>
        <p class="help">Trage den Spielstand für jedes Team ein. Für einen Sieg erhält jeder Spieler +3 Punkte, bei Gleichstand +1, bei einer Niederlage 0.</p>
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

  function scoreboardRows() {
    const ranked = state.athletes
      .filter((athlete) => athlete.active)
      .map((athlete) => ({ athlete, points: pointsForAthlete(athlete.id) }))
      .sort((a, b) => b.points - a.points || a.athlete.name.localeCompare(b.athlete.name, "de"));
    if (ranked.length === 0) return `<p class="muted">Noch keine Spieler-Punkte vorhanden.</p>`;
    return `<div class="score-list">${ranked.map(({ athlete, points }, index) => `
      <div class="score-row"><span class="rank">${index + 1}.</span><strong>${escapeHtml(athlete.name)}</strong><span class="points">${points} P</span></div>`).join("")}</div>`;
  }

  function renderScoreboard() {
    return `
      <section class="panel">
        <h2>Individuelles Punktekonto</h2>
        <p class="help">Sieg: 3 Punkte · Unentschieden: 1 Punkt · Niederlage: 0 Punkte.</p>
        ${scoreboardRows()}
      </section>`;
  }

  function render() {
    setAccountArea();
    if (!state.client) return renderConfig();
    if (state.route === "home") return renderHome();
    if (state.route === "admin") return renderAdmin();
    if (state.route === "sportler") {
      app.innerHTML = renderSportler();
      return;
    }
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
      state.client.from("player_points").select("*")
    ]);
    const [athletes, trainings, attendance, rounds, teams, teamMembers, picks, matches, matchResults, playerPoints] =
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
      playerPoints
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

    const points = new Map(attendanceIds.map((id) => [id, pointsForAthlete(id)]));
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
        render();
      } else if (action === "open-admin") {
        state.route = "admin";
        render();
      } else if (action === "open-sportler") {
        state.route = "sportler";
        state.trainingId = null;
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

  app.addEventListener("submit", async (event) => {
    const form = event.target;
    event.preventDefault();
    try {
      if (form.id === "config-form") {
        const formData = new FormData(form);
        const nextConfig = {
          supabaseUrl: String(formData.get("supabaseUrl")).trim(),
          supabaseAnonKey: String(formData.get("supabaseAnonKey")).trim()
        };
        localStorage.setItem("teamwahl-supabase-config", JSON.stringify(nextConfig));
        location.reload();
      } else if (form.id === "login-form") {
        const formData = new FormData(form);
        must(await state.client.auth.signInWithPassword({
          email: String(formData.get("email")).trim(),
          password: String(formData.get("password"))
        }));
        await refresh();
        if (!state.isAdmin) throw new Error("Dieses Konto ist nicht als Admin freigeschaltet.");
        state.route = "admin";
        render();
      } else if (form.id === "athlete-form") {
        const formData = new FormData(form);
        const id = String(formData.get("id"));
        const athlete = {
          name: String(formData.get("name")).trim(),
          speed: Number(formData.get("speed")),
          intelligence: Number(formData.get("intelligence")),
          effort: Number(formData.get("effort"))
        };
        const query = id
          ? state.client.from("athletes").update(athlete).eq("id", id)
          : state.client.from("athletes").insert(athlete);
        must(await query);
        state.editingAthleteId = null;
        await refresh();
        showMessage("Sportlerprofil gespeichert.");
      } else if (form.id === "training-form") {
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
      } else if (form.id === "attendance-form") {
        const athleteIds = [...form.querySelectorAll('input[name="athlete_ids"]:checked')].map((input) => input.value);
        must(await state.client.rpc("set_training_attendance", {
          p_training_id: state.trainingId,
          p_athlete_ids: athleteIds
        }));
        await refresh();
        showMessage("Anwesenheit wurde für dieses Training gespeichert.");
      } else if (form.id === "leaders-form") {
        const leaderIds = [...form.querySelectorAll('input[name="leader_ids"]:checked')].map((input) => input.value);
        if (leaderIds.length < 2 || leaderIds.length > 4) {
          throw new Error("Wähle zwei bis vier Teamleader aus.");
        }
        const result = await state.client.rpc("start_draft", {
          p_training_id: state.trainingId,
          p_leader_ids: leaderIds
        });
        state.roundOrigin = "admin";
        state.roundId = must(result);
        state.route = "round";
        await refresh();
      } else if (form.id === "result-form") {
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
