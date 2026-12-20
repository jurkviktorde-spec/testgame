package de.deutschland.app

import android.content.Context
import de.deutschland.core.database.DeutschlandDatabase
import de.deutschland.core.datastore.UserPreferencesRepository
import de.deutschland.core.save.SaveStore
import de.deutschland.data.game.CampaignRepository
import de.deutschland.data.game.GameSessionManager
import de.deutschland.data.geography.AssetPackSource
import de.deutschland.data.geography.GeoPackRepository
import de.deutschland.data.reference.ReferenceDataRepository
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import java.io.File

/**
 * Manual dependency injection: one place that wires the object graph. Feature modules receive
 * their dependencies through ViewModel constructors and never reach into the container.
 */
class AppContainer(context: Context) {
    val appScope = CoroutineScope(SupervisorJob() + Dispatchers.Default)
    private val ioDispatcher = Dispatchers.IO

    /** The whole simulation runs on one logical thread: no locks needed inside the engine. */
    @OptIn(kotlinx.coroutines.ExperimentalCoroutinesApi::class)
    private val simulationDispatcher = Dispatchers.Default.limitedParallelism(1)

    private val database by lazy { DeutschlandDatabase.create(context) }
    val preferences by lazy { UserPreferencesRepository(context) }
    val reference by lazy { ReferenceDataRepository(context.assets, ioDispatcher) }
    private val saveStore by lazy { SaveStore(File(context.filesDir, "saves")) }

    val campaigns by lazy { CampaignRepository(database.campaignDao(), saveStore, reference, ioDispatcher) }
    val geoPacks by lazy { GeoPackRepository(File(context.filesDir, "geo"), AssetPackSource(context.assets), ioDispatcher) }

    val sessions by lazy {
        GameSessionManager(appScope, campaigns, saveStore, preferences, ioDispatcher, simulationDispatcher)
    }
}
