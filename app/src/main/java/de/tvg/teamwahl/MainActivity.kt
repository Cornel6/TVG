package de.tvg.teamwahl

import android.content.Context
import android.os.Bundle
import android.util.Base64
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.Checkbox
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.unit.dp
import java.security.SecureRandom
import javax.crypto.SecretKeyFactory
import javax.crypto.spec.PBEKeySpec

private const val PREFERENCES = "teamwahl_settings"
private const val PIN_KEY = "admin_pin"

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val database = TeamDatabase(this)
        val preferences = getSharedPreferences(PREFERENCES, Context.MODE_PRIVATE)
        setContent {
            MaterialTheme {
                Surface(Modifier.fillMaxSize()) {
                    TeamwahlApp(database, preferences)
                }
            }
        }
    }
}

@Composable
private fun TeamwahlApp(database: TeamDatabase, preferences: android.content.SharedPreferences) {
    var refresh by remember { mutableIntStateOf(0) }
    var athletes by remember(refresh) { mutableStateOf(database.athletes()) }
    var trainings by remember(refresh) { mutableStateOf(database.trainings()) }
    var pinHash by remember { mutableStateOf(preferences.getString(PIN_KEY, null)) }
    var adminOpen by remember { mutableStateOf(false) }
    var showPinDialog by remember { mutableStateOf(false) }
    var selectedTrainingId by remember { mutableStateOf<Long?>(null) }
    var error by remember { mutableStateOf<String?>(null) }

    fun reload() {
        refresh++
        error = null
    }

    if (athletes.isEmpty()) {
        FirstSetupScreen(
            pinAlreadySet = pinHash != null,
            onSave = { count, entries, pin ->
                try {
                    require(count == entries.size) { "Die eingegebene Kadergröße stimmt nicht." }
                    val roster = entries.map { input ->
                        val speed = input.speed.toIntOrNull()
                            ?: throw IllegalArgumentException("Ungültiger Schnelligkeitswert.")
                        val intelligence = input.intelligence.toIntOrNull()
                            ?: throw IllegalArgumentException("Ungültiger Spielintelligenzwert.")
                        val effort = input.effort.toIntOrNull()
                            ?: throw IllegalArgumentException("Ungültiger Einsatzwert.")
                        Athlete(0, input.name, speed, intelligence, effort)
                    }
                    database.saveInitialRoster(roster)
                    if (pinHash == null) {
                        val newHash = hashPin(pin)
                        preferences.edit().putString(PIN_KEY, newHash).apply()
                        pinHash = newHash
                    }
                    reload()
                } catch (exception: Exception) {
                    error = exception.message ?: "Der Kader konnte nicht gespeichert werden."
                }
            },
            error = error
        )
        return
    }

    if (showPinDialog) {
        PinDialog(
            firstUse = pinHash == null,
            onDismiss = { showPinDialog = false },
            onAccepted = { pin ->
                val savedHash = pinHash
                if (savedHash == null) {
                    if (pin.length < 4) {
                        error = "Die Admin-PIN muss mindestens 4 Ziffern haben."
                    } else {
                        val newHash = hashPin(pin)
                        preferences.edit().putString(PIN_KEY, newHash).apply()
                        pinHash = newHash
                        adminOpen = true
                        showPinDialog = false
                        error = null
                    }
                } else if (verifyPin(pin, savedHash)) {
                    adminOpen = true
                    showPinDialog = false
                    error = null
                } else {
                    error = "PIN nicht korrekt."
                }
            },
            error = error
        )
    }

    Column(Modifier.fillMaxSize().padding(20.dp)) {
        Text("Teamwahl", style = MaterialTheme.typography.headlineMedium, fontWeight = FontWeight.Bold)
        Text("Vereinskader und Trainingsauswahl", style = MaterialTheme.typography.bodyMedium)
        Spacer(Modifier.height(16.dp))
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            OutlinedButton(onClick = {
                adminOpen = false
                selectedTrainingId = null
            }) { Text("Trainingsauswahl") }
            Button(onClick = {
                if (adminOpen) adminOpen = false
                else {
                    error = null
                    showPinDialog = true
                }
            }) { Text(if (adminOpen) "Zurück zur Auswahl" else "Vereinsverwaltung") }
        }
        Spacer(Modifier.height(12.dp))

        if (adminOpen) {
            ClubAdminScreen(
                database = database,
                athletes = athletes,
                trainings = trainings,
                onChanged = ::reload,
                onError = { error = it }
            )
        } else {
            val trainingId = selectedTrainingId
            if (trainingId == null) {
                TrainingListScreen(
                    trainings = trainings,
                    onSelect = { selectedTrainingId = it },
                    onAdmin = {
                        error = null
                        showPinDialog = true
                    }
                )
            } else {
                DraftScreen(
                    database = database,
                    trainingId = trainingId,
                    onBack = { selectedTrainingId = null },
                    onChanged = ::reload,
                    onError = { error = it }
                )
            }
        }
        error?.let {
            Spacer(Modifier.height(8.dp))
            Text(it, color = MaterialTheme.colorScheme.error)
        }
    }
}

private data class AthleteInput(
    val name: String = "",
    val speed: String = "",
    val intelligence: String = "",
    val effort: String = ""
)

@Composable
private fun FirstSetupScreen(
    pinAlreadySet: Boolean,
    onSave: (Int, List<AthleteInput>, String) -> Unit,
    error: String?
) {
    var countText by remember { mutableStateOf("") }
    var count by remember { mutableIntStateOf(0) }
    var entries by remember { mutableStateOf(emptyList<AthleteInput>()) }
    var pin by remember { mutableStateOf("") }
    var pinAgain by remember { mutableStateOf("") }
    var localError by remember { mutableStateOf<String?>(null) }

    Column(Modifier.fillMaxSize().padding(20.dp)) {
        Text("Verein einrichten", style = MaterialTheme.typography.headlineSmall, fontWeight = FontWeight.Bold)
        Text("Lege zuerst die Größe eures Vereins-Kaders fest. Die Teamleader werden später je Training aus den Anwesenden gewählt.")
        if (count == 0) {
            Spacer(Modifier.height(16.dp))
            OutlinedTextField(
                value = countText,
                onValueChange = { countText = it.filter(Char::isDigit).take(3) },
                label = { Text("Anzahl aller Spieler") },
                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                singleLine = true
            )
            Button(
                onClick = {
                    val parsed = countText.toIntOrNull()
                    if (parsed == null || parsed !in 1..200) localError = "Gib eine Anzahl von 1 bis 200 ein."
                    else {
                        count = parsed
                        entries = List(parsed) { AthleteInput() }
                        localError = null
                    }
                },
                modifier = Modifier.padding(top = 8.dp)
            ) { Text("Weiter: Spielerprofile") }
        } else {
            Text("$count Spielerprofile", style = MaterialTheme.typography.titleMedium)
            Text("Trage Name und Bewertungen ein. Alle drei Werte müssen zwischen 0 und 100 liegen.")
            LazyColumn(
                modifier = Modifier.weight(1f).padding(top = 8.dp),
                verticalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                items(entries.indices.toList()) { index ->
                    val item = entries[index]
                    Card {
                        Column(Modifier.padding(10.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                            Text("Spieler ${index + 1}", fontWeight = FontWeight.SemiBold)
                            OutlinedTextField(
                                value = item.name,
                                onValueChange = { entries = entries.updated(index, item.copy(name = it)) },
                                label = { Text("Name") },
                                singleLine = true,
                                modifier = Modifier.fillMaxWidth()
                            )
                            Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                                NumberInput("Schnelligkeit", item.speed, Modifier.weight(1f)) {
                                    entries = entries.updated(index, item.copy(speed = it))
                                }
                                NumberInput("Spielintelligenz", item.intelligence, Modifier.weight(1f)) {
                                    entries = entries.updated(index, item.copy(intelligence = it))
                                }
                                NumberInput("Einsatz", item.effort, Modifier.weight(1f)) {
                                    entries = entries.updated(index, item.copy(effort = it))
                                }
                            }
                        }
                    }
                }
            }
            if (!pinAlreadySet) {
                OutlinedTextField(
                    value = pin,
                    onValueChange = { pin = it.filter(Char::isDigit).take(12) },
                    label = { Text("Admin-PIN (mindestens 4 Ziffern)") },
                    visualTransformation = PasswordVisualTransformation(),
                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.NumberPassword),
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth()
                )
                OutlinedTextField(
                    value = pinAgain,
                    onValueChange = { pinAgain = it.filter(Char::isDigit).take(12) },
                    label = { Text("Admin-PIN wiederholen") },
                    visualTransformation = PasswordVisualTransformation(),
                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.NumberPassword),
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth()
                )
            }
            Button(
                onClick = {
                    val valuesValid = entries.all {
                        it.name.isNotBlank() &&
                            it.speed.toIntOrNull()?.let { value -> value in 0..100 } == true &&
                            it.intelligence.toIntOrNull()?.let { value -> value in 0..100 } == true &&
                            it.effort.toIntOrNull()?.let { value -> value in 0..100 } == true
                    }
                    when {
                        !valuesValid -> localError = "Bitte bei jedem Spieler Name und drei Werte von 0 bis 100 eintragen."
                        !pinAlreadySet && pin.length < 4 -> localError = "Die Admin-PIN muss mindestens 4 Ziffern haben."
                        !pinAlreadySet && pin != pinAgain -> localError = "Die Admin-PINs stimmen nicht überein."
                        else -> {
                            localError = null
                            onSave(
                                count,
                                entries.map {
                                    AthleteInput(it.name.trim(), it.speed, it.intelligence, it.effort)
                                },
                                pin
                            )
                        }
                    }
                },
                modifier = Modifier.fillMaxWidth().padding(top = 8.dp)
            ) { Text("Vereinskader speichern") }
        }
        (localError ?: error)?.let { Text(it, color = MaterialTheme.colorScheme.error) }
    }
}

@Composable
private fun ClubAdminScreen(
    database: TeamDatabase,
    athletes: List<Athlete>,
    trainings: List<Training>,
    onChanged: () -> Unit,
    onError: (String) -> Unit
) {
    var page by remember { mutableStateOf("home") }
    var editing by remember { mutableStateOf<Athlete?>(null) }

    Column(Modifier.fillMaxSize()) {
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            OutlinedButton(onClick = { page = "roster" }) { Text("Kader (${athletes.size})") }
            OutlinedButton(onClick = { page = "trainings" }) { Text("Trainings") }
        }
        Spacer(Modifier.height(8.dp))
        when (page) {
            "roster" -> {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween
                ) {
                    Text("Vereinskader", style = MaterialTheme.typography.titleLarge)
                    Button(onClick = {
                        editing = Athlete(0, "", 0, 0, 0)
                    }) { Text("Spieler hinzufügen") }
                }
                Text("Spieler und Bewertungen bleiben für kommende Trainings gespeichert.")
                LazyColumn(
                    modifier = Modifier.weight(1f),
                    verticalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    items(athletes, key = { it.id }) { athlete ->
                        Card(onClick = {
                            editing = athlete
                        }) {
                            Column(Modifier.padding(12.dp)) {
                                Text(athlete.name, fontWeight = FontWeight.SemiBold)
                                Text("Schnelligkeit ${athlete.speed} · Spielintelligenz ${athlete.intelligence} · Einsatz ${athlete.effort}")
                            }
                        }
                    }
                }
            }
            "trainings" -> {
                TrainingAdminScreen(
                    database = database,
                    athletes = athletes,
                    trainings = trainings,
                    onChanged = onChanged,
                    onError = onError
                )
            }
            else -> {
                Text("Vereinsverwaltung", style = MaterialTheme.typography.titleLarge)
                Spacer(Modifier.height(8.dp))
                Text("Kadergröße: ${athletes.size}")
                Text("Lege vor jedem Training die Anwesenden und die Teamleader fest.")
                Spacer(Modifier.height(8.dp))
                Button(onClick = { page = "roster" }) { Text("Spielerkader verwalten") }
                Button(onClick = { page = "trainings" }) { Text("Training vorbereiten") }
            }
        }
    }

    editing?.let { athlete ->
        AthleteDialog(
            athlete = athlete,
            onDismiss = { editing = null },
            onSave = { updated ->
                try {
                    database.saveAthlete(updated)
                    editing = null
                    onChanged()
                } catch (exception: Exception) {
                    onError(exception.message ?: "Spieler konnte nicht gespeichert werden.")
                }
            }
        )
    }
}

@Composable
private fun AthleteDialog(
    athlete: Athlete,
    onDismiss: () -> Unit,
    onSave: (Athlete) -> Unit
) {
    var name by remember(athlete.id) { mutableStateOf(athlete.name) }
    var speed by remember(athlete.id) { mutableStateOf(athlete.speed.toString()) }
    var intelligence by remember(athlete.id) { mutableStateOf(athlete.intelligence.toString()) }
    var effort by remember(athlete.id) { mutableStateOf(athlete.effort.toString()) }
    var error by remember { mutableStateOf<String?>(null) }

    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text(if (athlete.id == 0L) "Spieler hinzufügen" else "Spieler bearbeiten") },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                OutlinedTextField(name, { name = it }, label = { Text("Name") }, singleLine = true)
                NumberInput("Schnelligkeit", speed, Modifier.fillMaxWidth()) { speed = it }
                NumberInput("Spielintelligenz", intelligence, Modifier.fillMaxWidth()) { intelligence = it }
                NumberInput("Einsatz", effort, Modifier.fillMaxWidth()) { effort = it }
                error?.let { Text(it, color = MaterialTheme.colorScheme.error) }
            }
        },
        confirmButton = {
            TextButton(onClick = {
                val a = speed.toIntOrNull()
                val b = intelligence.toIntOrNull()
                val c = effort.toIntOrNull()
                if (name.isBlank() || a == null || a !in 0..100 || b == null || b !in 0..100 || c == null || c !in 0..100) {
                    error = "Name und drei Werte von 0 bis 100 sind erforderlich."
                } else {
                    onSave(Athlete(athlete.id, name.trim(), a, b, c))
                }
            }) { Text("Speichern") }
        },
        dismissButton = { TextButton(onClick = onDismiss) { Text("Abbrechen") } }
    )
}

@Composable
private fun ColumnScope.TrainingAdminScreen(
    database: TeamDatabase,
    athletes: List<Athlete>,
    trainings: List<Training>,
    onChanged: () -> Unit,
    onError: (String) -> Unit
) {
    var showSetup by remember { mutableStateOf(false) }
    var report by remember { mutableStateOf<Training?>(null) }

    val selectedReport = report
    if (selectedReport != null) {
        val training = selectedReport
        TextButton(onClick = { report = null }) { Text("← Zurück zu Trainings") }
        Text(training.name, style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.Bold)
        val leaderIds = database.leaders(training.id)
        val people = athletes.associateBy { it.id }
        LazyColumn(Modifier.weight(1f)) {
            items(leaderIds.toList()) { leaderId ->
                val leader = people[leaderId]
                Card(Modifier.fillMaxWidth().padding(vertical = 4.dp)) {
                    Column(Modifier.padding(12.dp)) {
                        Text(leader?.name ?: "Team", fontWeight = FontWeight.Bold)
                        Text("Teamleader automatisch dabei")
                        database.teamMembers(training.id, leaderId).forEach { member ->
                            Text("• ${member.name}")
                        }
                    }
                }
            }
        }
        return
    }

    Column(Modifier.fillMaxSize()) {
        Text("Trainings", style = MaterialTheme.typography.titleLarge)
        Button(onClick = { showSetup = true }, modifier = Modifier.padding(vertical = 8.dp)) {
            Text("Training vorbereiten")
        }
        LazyColumn(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(6.dp)) {
            items(trainings, key = { it.id }) { training ->
                OutlinedButton(
                    onClick = { report = training },
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Column {
                        Text(training.name)
                        Text("${database.attendance(training.id).size} anwesend · ${database.leaders(training.id).size} Teams")
                    }
                }
            }
        }
    }

    if (showSetup) {
        TrainingSetupDialog(
            athletes = athletes,
            onDismiss = { showSetup = false },
            onSave = { name, present, leaderIds ->
                try {
                    require(leaderIds.isNotEmpty()) { "Wähle mindestens einen Teamleader." }
                    database.createTraining(name, present, leaderIds)
                    showSetup = false
                    onChanged()
                } catch (exception: Exception) {
                    onError(exception.message ?: "Das Training konnte nicht angelegt werden.")
                }
            }
        )
    }
}

@Composable
private fun TrainingSetupDialog(
    athletes: List<Athlete>,
    onDismiss: () -> Unit,
    onSave: (String, Set<Long>, Set<Long>) -> Unit
) {
    var name by remember { mutableStateOf("") }
    var present by remember { mutableStateOf(emptySet<Long>()) }
    var leaderCount by remember { mutableStateOf("") }
    var leaders by remember { mutableStateOf(emptySet<Long>()) }
    var step by remember { mutableIntStateOf(0) }
    var error by remember { mutableStateOf<String?>(null) }
    val count = leaderCount.toIntOrNull() ?: 0

    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text("Training vorbereiten · ${step + 1}/3") },
        text = {
            Column(
                Modifier.height(420.dp).verticalScroll(rememberScrollState()),
                verticalArrangement = Arrangement.spacedBy(6.dp)
            ) {
                when (step) {
                    0 -> {
                        Text("Lege eine Bezeichnung für dieses Training fest.")
                        OutlinedTextField(name, { name = it }, label = { Text("Training, z. B. Dienstag") })
                    }
                    1 -> {
                        Text("Wähle alle anwesenden Spieler (${present.size} ausgewählt).")
                        athletes.forEach { athlete ->
                            CheckRow(athlete.name, athlete.id in present) { checked ->
                                present = if (checked) present + athlete.id else present - athlete.id
                                leaders = leaders - athlete.id
                            }
                        }
                    }
                    else -> {
                        OutlinedTextField(
                            value = leaderCount,
                            onValueChange = { leaderCount = it.filter(Char::isDigit).take(3) },
                            label = { Text("Anzahl der Teamleader") },
                            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                            singleLine = true
                        )
                        Text("Wähle $count Teamleader aus den ${present.size} anwesenden Spielern.")
                        athletes.filter { it.id in present }.forEach { athlete ->
                            CheckRow(athlete.name, athlete.id in leaders) { checked ->
                                leaders = if (checked) {
                                    if (leaders.size < count) leaders + athlete.id else leaders
                                } else leaders - athlete.id
                            }
                        }
                    }
                }
                error?.let { Text(it, color = MaterialTheme.colorScheme.error) }
            }
        },
        confirmButton = {
            TextButton(onClick = {
                error = when (step) {
                    0 -> if (name.isBlank()) "Gib einen Namen für das Training ein." else null
                    1 -> if (present.isEmpty()) "Wähle mindestens einen anwesenden Spieler." else null
                    else -> when {
                        count < 1 || count > present.size -> "Die Teamleader-Anzahl muss zwischen 1 und ${present.size} liegen."
                        leaders.size != count -> "Bitte genau $count Teamleader auswählen."
                        else -> null
                    }
                }
                if (error == null) {
                    if (step < 2) step++ else onSave(name, present, leaders)
                }
            }) { Text(if (step < 2) "Weiter" else "Training starten") }
        },
        dismissButton = {
            Row {
                if (step > 0) TextButton(onClick = { step--; error = null }) { Text("Zurück") }
                TextButton(onClick = onDismiss) { Text("Abbrechen") }
            }
        }
    )
}

@Composable
private fun ColumnScope.TrainingListScreen(
    trainings: List<Training>,
    onSelect: (Long) -> Unit,
    onAdmin: () -> Unit
) {
    Text("Trainingsauswahl", style = MaterialTheme.typography.titleLarge)
    if (trainings.isEmpty()) {
        Text("Noch kein Training vorbereitet. Die Vereinsverwaltung kann ein Training anlegen.")
        OutlinedButton(onClick = onAdmin, modifier = Modifier.padding(top = 8.dp)) { Text("Vereinsverwaltung öffnen") }
    } else {
        Text("Wähle das Training, an dem du jetzt deine Teamauswahl triffst.")
        LazyColumn(
            modifier = Modifier.weight(1f).padding(top = 8.dp),
            verticalArrangement = Arrangement.spacedBy(8.dp)
        ) {
            items(trainings, key = { it.id }) { training ->
                OutlinedButton(onClick = { onSelect(training.id) }, modifier = Modifier.fillMaxWidth()) {
                    Column {
                        Text(training.name, fontWeight = FontWeight.SemiBold)
                        Text("${dateText(training.createdAt)} · öffnen")
                    }
                }
            }
        }
    }
}

@Composable
private fun ColumnScope.DraftScreen(
    database: TeamDatabase,
    trainingId: Long,
    onBack: () -> Unit,
    onChanged: () -> Unit,
    onError: (String) -> Unit
) {
    var revision by remember { mutableIntStateOf(0) }
    val attendance = remember(trainingId, revision) { database.attendance(trainingId) }
    val leaders = remember(trainingId, revision) { database.leaders(trainingId) }
    val athletes = remember(trainingId, revision) { database.athletes() }
    val available = remember(trainingId, revision) { database.availablePlayers(trainingId) }
    var currentLeader by remember(trainingId) { mutableStateOf(leaders.firstOrNull()) }
    var sort by remember(trainingId) { mutableStateOf("Schnelligkeit") }
    var confirmAthlete by remember { mutableStateOf<Athlete?>(null) }

    TextButton(onClick = onBack) { Text("← Trainingsliste") }
    val training = remember(trainingId) { database.trainings().firstOrNull { it.id == trainingId } }
    Text(training?.name ?: "Teamauswahl", style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.Bold)
    if (leaders.isEmpty()) {
        Text("Für dieses Training wurden noch keine Teamleader festgelegt. Bitte die Vereinsverwaltung kontaktieren.")
        return
    }
    val people = athletes.associateBy { it.id }
    val orderedLeaders = leaders.sortedBy { people[it]?.name.orEmpty() }
    val activeLeader = currentLeader ?: orderedLeaders.first()
    Text("${available.size} von ${attendance.size - leaders.size} Spielern noch verfügbar")
    Row(horizontalArrangement = Arrangement.spacedBy(6.dp), modifier = Modifier.padding(vertical = 8.dp)) {
        orderedLeaders.forEach { id ->
            val name = people[id]?.name ?: "Teamleader"
            if (id == activeLeader) {
                Button(onClick = { currentLeader = id }) { Text(name) }
            } else {
                OutlinedButton(onClick = { currentLeader = id }) { Text(name) }
            }
        }
    }

    val team = database.teamMembers(trainingId, activeLeader)
    val leaderName = people[activeLeader]?.name ?: "Team"
    Text("$leaderName · ${team.size + 1} im Team")
    Spacer(Modifier.height(8.dp))
    Text("Sortieren nach", style = MaterialTheme.typography.labelLarge)
    Row(horizontalArrangement = Arrangement.spacedBy(4.dp)) {
        listOf("Schnelligkeit", "Spielintelligenz", "Einsatz").forEach { metric ->
            if (metric == sort) Button(onClick = { sort = metric }) { Text(metric) }
            else OutlinedButton(onClick = { sort = metric }) { Text(metric) }
        }
    }

    if (available.isEmpty()) {
        Text("Alle anwesenden Spieler sind bereits einem Team zugeordnet.")
        return
    }
    val sorted = when (sort) {
        "Spielintelligenz" -> available.sortedByDescending { it.intelligence }
        "Einsatz" -> available.sortedByDescending { it.effort }
        else -> available.sortedByDescending { it.speed }
    }
    LazyColumn(
        modifier = Modifier.weight(1f).padding(top = 8.dp),
        verticalArrangement = Arrangement.spacedBy(8.dp)
    ) {
        items(sorted, key = { it.id }) { athlete ->
            Card(
                modifier = Modifier.fillMaxWidth(),
                shape = RoundedCornerShape(14.dp),
                colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surfaceVariant)
            ) {
                Column(Modifier.padding(12.dp)) {
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        Metric("Schnelligkeit", athlete.speed, Modifier.weight(1f))
                        Metric("Spielintelligenz", athlete.intelligence, Modifier.weight(1f))
                        Metric("Einsatz", athlete.effort, Modifier.weight(1f))
                    }
                    Button(
                        onClick = { confirmAthlete = athlete },
                        modifier = Modifier.fillMaxWidth().padding(top = 8.dp)
                    ) { Text("Dieses anonyme Profil wählen") }
                }
            }
        }
    }

    confirmAthlete?.let { athlete ->
        AlertDialog(
            onDismissRequest = { confirmAthlete = null },
            title = { Text("Auswahl bestätigen?") },
            text = {
                Text("Schnelligkeit ${athlete.speed} · Spielintelligenz ${athlete.intelligence} · Einsatz ${athlete.effort}")
            },
            confirmButton = {
                TextButton(onClick = {
                    try {
                        database.pick(trainingId, athlete.id, activeLeader)
                        confirmAthlete = null
                        revision++
                        onChanged()
                    } catch (exception: Exception) {
                        onError(exception.message ?: "Die Auswahl konnte nicht gespeichert werden.")
                        confirmAthlete = null
                    }
                }) { Text("Endgültig wählen") }
            },
            dismissButton = { TextButton(onClick = { confirmAthlete = null }) { Text("Abbrechen") } }
        )
    }
}

@Composable
private fun Metric(label: String, value: Int, modifier: Modifier = Modifier) {
    Column(modifier) {
        Text(label, style = MaterialTheme.typography.labelSmall)
        Text("$value / 100", style = MaterialTheme.typography.titleSmall, fontWeight = FontWeight.Bold)
    }
}

@Composable
private fun NumberInput(label: String, value: String, modifier: Modifier, onChange: (String) -> Unit) {
    OutlinedTextField(
        value = value,
        onValueChange = { onChange(it.filter(Char::isDigit).take(3)) },
        label = { Text(label, style = MaterialTheme.typography.labelSmall) },
        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
        singleLine = true,
        modifier = modifier
    )
}

@Composable
private fun CheckRow(label: String, checked: Boolean, onCheckedChange: (Boolean) -> Unit) {
    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
        Text(label, modifier = Modifier.padding(top = 12.dp))
        Checkbox(checked = checked, onCheckedChange = onCheckedChange)
    }
}

private fun List<AthleteInput>.updated(index: Int, value: AthleteInput): List<AthleteInput> =
    toMutableList().also { it[index] = value }

private fun dateText(timestamp: Long): String =
    java.text.SimpleDateFormat("dd.MM.yyyy", java.util.Locale.getDefault()).format(java.util.Date(timestamp))

private fun hashPin(pin: String): String {
    val salt = ByteArray(16).also(SecureRandom()::nextBytes)
    val spec = PBEKeySpec(pin.toCharArray(), salt, 120_000, 256)
    val hash = SecretKeyFactory.getInstance("PBKDF2WithHmacSHA1").generateSecret(spec).encoded
    spec.clearPassword()
    return Base64.encodeToString(salt, Base64.NO_WRAP) + ":" + Base64.encodeToString(hash, Base64.NO_WRAP)
}

private fun verifyPin(pin: String, stored: String): Boolean {
    val parts = stored.split(":")
    if (parts.size != 2) return false
    return try {
        val salt = Base64.decode(parts[0], Base64.NO_WRAP)
        val expected = Base64.decode(parts[1], Base64.NO_WRAP)
        val spec = PBEKeySpec(pin.toCharArray(), salt, 120_000, 256)
        val actual = SecretKeyFactory.getInstance("PBKDF2WithHmacSHA1").generateSecret(spec).encoded
        spec.clearPassword()
        java.security.MessageDigest.isEqual(expected, actual)
    } catch (exception: IllegalArgumentException) {
        false
    }
}

@Composable
private fun PinDialog(
    firstUse: Boolean,
    onDismiss: () -> Unit,
    onAccepted: (String) -> Unit,
    error: String?
) {
    var pin by remember { mutableStateOf("") }
    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text(if (firstUse) "Admin-PIN festlegen" else "Vereinsverwaltung öffnen") },
        text = {
            Column {
                Text(if (firstUse) "Lege eine mindestens 4-stellige PIN für den Adminbereich fest." else "Die Vereinsdaten sind durch die Admin-PIN geschützt.")
                OutlinedTextField(
                    value = pin,
                    onValueChange = { pin = it.filter(Char::isDigit).take(12) },
                    label = { Text("PIN") },
                    visualTransformation = PasswordVisualTransformation(),
                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.NumberPassword),
                    singleLine = true
                )
                error?.let { Text(it, color = MaterialTheme.colorScheme.error) }
            }
        },
        confirmButton = { TextButton(onClick = { onAccepted(pin) }) { Text(if (firstUse) "PIN speichern" else "Öffnen") } },
        dismissButton = { TextButton(onClick = onDismiss) { Text("Abbrechen") } }
    )
}
