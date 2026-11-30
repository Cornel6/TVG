package de.tvg.teamwahl

import android.content.ContentValues
import android.content.Context
import android.database.sqlite.SQLiteDatabase
import android.database.sqlite.SQLiteOpenHelper

data class Athlete(
    val id: Long,
    val name: String,
    val speed: Int,
    val intelligence: Int,
    val effort: Int,
    val configured: Boolean = true
)

data class Training(
    val id: Long,
    val name: String,
    val createdAt: Long
)

class TeamDatabase(context: Context) : SQLiteOpenHelper(context, "teamwahl.db", null, 2) {
    override fun onConfigure(db: SQLiteDatabase) {
        db.setForeignKeyConstraintsEnabled(true)
    }

    override fun onCreate(db: SQLiteDatabase) {
        db.execSQL(
            """CREATE TABLE athletes (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                name TEXT NOT NULL,
                speed INTEGER NOT NULL CHECK(speed BETWEEN 0 AND 100),
                intelligence INTEGER NOT NULL CHECK(intelligence BETWEEN 0 AND 100),
                effort INTEGER NOT NULL CHECK(effort BETWEEN 0 AND 100),
                configured INTEGER NOT NULL DEFAULT 1 CHECK(configured IN (0, 1))
            )"""
        )
        db.execSQL(
            """CREATE TABLE trainings (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                name TEXT NOT NULL,
                created_at INTEGER NOT NULL
            )"""
        )
        db.execSQL(
            """CREATE TABLE attendance (
                training_id INTEGER NOT NULL REFERENCES trainings(id) ON DELETE CASCADE,
                athlete_id INTEGER NOT NULL REFERENCES athletes(id),
                PRIMARY KEY(training_id, athlete_id)
            )"""
        )
        db.execSQL(
            """CREATE TABLE teams (
                training_id INTEGER NOT NULL REFERENCES trainings(id) ON DELETE CASCADE,
                leader_id INTEGER NOT NULL REFERENCES athletes(id),
                PRIMARY KEY(training_id, leader_id)
            )"""
        )
        db.execSQL(
            """CREATE TABLE picks (
                training_id INTEGER NOT NULL REFERENCES trainings(id) ON DELETE CASCADE,
                athlete_id INTEGER NOT NULL REFERENCES athletes(id),
                leader_id INTEGER NOT NULL REFERENCES athletes(id),
                pick_order INTEGER NOT NULL,
                PRIMARY KEY(training_id, athlete_id),
                FOREIGN KEY(training_id, leader_id) REFERENCES teams(training_id, leader_id)
            )"""
        )
    }

    override fun onUpgrade(db: SQLiteDatabase, oldVersion: Int, newVersion: Int) {
        if (oldVersion < 2) {
            db.execSQL("ALTER TABLE athletes ADD COLUMN configured INTEGER NOT NULL DEFAULT 1")
        }
    }

    fun athletes(): List<Athlete> = readableDatabase.rawQuery(
        "SELECT id, name, speed, intelligence, effort, configured FROM athletes ORDER BY name COLLATE NOCASE",
        null
    ).use { cursor ->
        buildList {
            while (cursor.moveToNext()) {
                add(
                    Athlete(
                        id = cursor.getLong(0),
                        name = cursor.getString(1),
                        speed = cursor.getInt(2),
                        intelligence = cursor.getInt(3),
                        effort = cursor.getInt(4),
                        configured = cursor.getInt(5) == 1
                    )
                )
            }
        }
    }

    fun saveAthlete(athlete: Athlete) {
        val name = athlete.name.trim()
        require(name.isNotEmpty()) { "Der Name darf nicht leer sein." }
        val stats = listOf(athlete.speed, athlete.intelligence, athlete.effort)
        require(stats.all { it in 0..100 }) { "Werte müssen zwischen 0 und 100 liegen." }
        val values = ContentValues().apply {
            put("name", name)
            put("speed", athlete.speed)
            put("intelligence", athlete.intelligence)
            put("effort", athlete.effort)
            put("configured", 1)
        }
        if (athlete.id == 0L) {
            writableDatabase.insertOrThrow("athletes", null, values)
        } else {
            val changed = writableDatabase.update("athletes", values, "id = ?", arrayOf(athlete.id.toString()))
            check(changed == 1) { "Der Spieler wurde nicht gefunden." }
        }
    }

    fun saveInitialRoster(athletes: List<Athlete>) {
        require(athletes.isNotEmpty()) { "Der Kader darf nicht leer sein." }
        val db = writableDatabase
        db.beginTransaction()
        try {
            athletes.forEach { athlete ->
                require(athlete.id == 0L) { "Neue Spieler dürfen noch keine Datenbank-ID haben." }
                require(athlete.name.isNotBlank()) { "Der Name darf nicht leer sein." }
                require(listOf(athlete.speed, athlete.intelligence, athlete.effort).all { it in 0..100 }) {
                    "Werte müssen zwischen 0 und 100 liegen."
                }
                db.insertOrThrow(
                    "athletes",
                    null,
                    ContentValues().apply {
                        put("name", athlete.name.trim())
                        put("speed", athlete.speed)
                        put("intelligence", athlete.intelligence)
                        put("effort", athlete.effort)
                        put("configured", 0)
                    }
                )
            }
            db.setTransactionSuccessful()
        } finally {
            db.endTransaction()
        }
    }

    fun createTraining(name: String, present: Set<Long>, leaderIds: Set<Long>) {
        require(name.isNotBlank()) { "Gib einen Namen für das Training ein." }
        require(present.isNotEmpty()) { "Wähle mindestens einen anwesenden Spieler." }
        require(athletes().all { it.configured }) { "Bitte vervollständige zuerst alle Spielerprofile." }
        require(leaderIds.isNotEmpty() && present.containsAll(leaderIds)) {
            "Wähle Teamleader aus den anwesenden Spielern."
        }
        val db = writableDatabase
        db.beginTransaction()
        try {
            val trainingId = db.insertOrThrow(
                "trainings",
                null,
                ContentValues().apply {
                    put("name", name.trim())
                    put("created_at", System.currentTimeMillis())
                }
            )
            present.forEach { athleteId ->
                db.insertOrThrow(
                    "attendance",
                    null,
                    ContentValues().apply {
                        put("training_id", trainingId)
                        put("athlete_id", athleteId)
                    }
                )
            }
            leaderIds.forEach { leaderId ->
                db.insertOrThrow(
                    "teams",
                    null,
                    ContentValues().apply {
                        put("training_id", trainingId)
                        put("leader_id", leaderId)
                    }
                )
            }
            db.setTransactionSuccessful()
        } finally {
            db.endTransaction()
        }
    }

    fun trainings(): List<Training> = readableDatabase.rawQuery(
        "SELECT id, name, created_at FROM trainings ORDER BY created_at DESC",
        null
    ).use { cursor ->
        buildList {
            while (cursor.moveToNext()) {
                add(Training(cursor.getLong(0), cursor.getString(1), cursor.getLong(2)))
            }
        }
    }

    fun attendance(trainingId: Long): Set<Long> = queryIds(
        "SELECT athlete_id FROM attendance WHERE training_id = ?",
        arrayOf(trainingId.toString())
    )

    fun leaders(trainingId: Long): Set<Long> = queryIds(
        "SELECT leader_id FROM teams WHERE training_id = ?",
        arrayOf(trainingId.toString())
    )

    fun availablePlayers(trainingId: Long): List<Athlete> {
        val ids = attendance(trainingId) - leaders(trainingId) - pickedPlayers(trainingId)
        return athletes().filter { it.id in ids }
    }

    fun pick(trainingId: Long, athleteId: Long, leaderId: Long) {
        val db = writableDatabase
        db.beginTransaction()
        try {
            require(athleteId in attendance(trainingId)) { "Dieser Spieler ist nicht anwesend." }
            require(leaderId in leaders(trainingId)) { "Dieser Teamleader gehört nicht zu diesem Training." }
            require(athleteId !in leaders(trainingId)) { "Teamleader sind automatisch ihrem eigenen Team zugeordnet." }
            val alreadyPicked = queryIds(
                "SELECT athlete_id FROM picks WHERE training_id = ?",
                arrayOf(trainingId.toString())
            )
            require(athleteId !in alreadyPicked) { "Dieser Spieler wurde bereits gewählt." }
            val nextOrder = readableDatabase.rawQuery(
                "SELECT COALESCE(MAX(pick_order), 0) + 1 FROM picks WHERE training_id = ? AND leader_id = ?",
                arrayOf(trainingId.toString(), leaderId.toString())
            ).use { cursor ->
                cursor.moveToFirst()
                cursor.getInt(0)
            }
            db.insertOrThrow(
                "picks",
                null,
                ContentValues().apply {
                    put("training_id", trainingId)
                    put("athlete_id", athleteId)
                    put("leader_id", leaderId)
                    put("pick_order", nextOrder)
                }
            )
            db.setTransactionSuccessful()
        } finally {
            db.endTransaction()
        }
    }

    fun teamMembers(trainingId: Long, leaderId: Long): List<Athlete> {
        val ids = queryIds(
            "SELECT athlete_id FROM picks WHERE training_id = ? AND leader_id = ? ORDER BY pick_order",
            arrayOf(trainingId.toString(), leaderId.toString())
        )
        val byId = athletes().associateBy { it.id }
        return ids.mapNotNull(byId::get)
    }

    private fun pickedPlayers(trainingId: Long): Set<Long> = queryIds(
        "SELECT athlete_id FROM picks WHERE training_id = ?",
        arrayOf(trainingId.toString())
    )

    private fun queryIds(sql: String, args: Array<String>): Set<Long> =
        readableDatabase.rawQuery(sql, args).use { cursor ->
            buildSet {
                while (cursor.moveToNext()) add(cursor.getLong(0))
            }
        }
}
