package de.deutschland.data.reference

import android.content.res.AssetManager
import kotlinx.coroutines.CoroutineDispatcher
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext
import kotlinx.serialization.json.Json

/**
 * Read-only real-world reference data bundled with the app. Loaded lazily off the main thread and
 * cached. Kept separate from game state: the simulation copies what it needs at campaign start.
 */
class ReferenceDataRepository(
    private val source: () -> String,
    private val ioDispatcher: CoroutineDispatcher,
) {
    constructor(assets: AssetManager, ioDispatcher: CoroutineDispatcher) : this(
        source = { assets.open(ASSET_PATH).bufferedReader(Charsets.UTF_8).use { it.readText() } },
        ioDispatcher = ioDispatcher,
    )

    private val mutex = Mutex()
    private var cached: ReferenceData? = null

    suspend fun load(): ReferenceData = mutex.withLock {
        cached ?: withContext(ioDispatcher) { parse(source()) }.also { cached = it }
    }

    companion object {
        const val ASSET_PATH = "reference/germany_reference.json"
        private val json = Json { ignoreUnknownKeys = true }

        fun parse(text: String): ReferenceData = json.decodeFromString(ReferenceFile.serializer(), text).toDomain()
    }
}
