package de.deutschland.core.database

import androidx.room.Entity
import androidx.room.Index
import androidx.room.PrimaryKey

/**
 * Index of campaigns for menus. The authoritative game state lives in checksummed save files
 * (core:save); this table only stores what is needed to list and resume campaigns quickly.
 */
@Entity(tableName = "campaigns", indices = [Index("lastPlayedAt")])
data class CampaignEntity(
    @PrimaryKey val id: String,
    val name: String,
    val playerName: String,
    val municipalityId: String,
    val municipalityName: String,
    val stateCode: String,
    val createdAt: Long,
    val lastPlayedAt: Long,
    val gameTimeHours: Long,
)
