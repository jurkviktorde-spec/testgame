package de.deutschland.core.database

import android.content.Context
import androidx.room.Database
import androidx.room.Room
import androidx.room.RoomDatabase

@Database(entities = [CampaignEntity::class], version = 1, exportSchema = true)
abstract class DeutschlandDatabase : RoomDatabase() {
    abstract fun campaignDao(): CampaignDao

    companion object {
        fun create(context: Context): DeutschlandDatabase =
            Room.databaseBuilder(context, DeutschlandDatabase::class.java, "deutschland.db").build()
    }
}
