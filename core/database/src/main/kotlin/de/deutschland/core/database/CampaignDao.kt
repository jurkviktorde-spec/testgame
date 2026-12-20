package de.deutschland.core.database

import androidx.room.Dao
import androidx.room.Query
import androidx.room.Upsert
import kotlinx.coroutines.flow.Flow

@Dao
interface CampaignDao {
    @Query("SELECT * FROM campaigns ORDER BY lastPlayedAt DESC")
    fun observeAll(): Flow<List<CampaignEntity>>

    @Query("SELECT * FROM campaigns WHERE id = :id")
    suspend fun get(id: String): CampaignEntity?

    @Upsert
    suspend fun upsert(campaign: CampaignEntity)

    @Query("UPDATE campaigns SET lastPlayedAt = :lastPlayedAt, gameTimeHours = :gameTimeHours WHERE id = :id")
    suspend fun updateProgress(id: String, lastPlayedAt: Long, gameTimeHours: Long)

    @Query("DELETE FROM campaigns WHERE id = :id")
    suspend fun delete(id: String)
}
