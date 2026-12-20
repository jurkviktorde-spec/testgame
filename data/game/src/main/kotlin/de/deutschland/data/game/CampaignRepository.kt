package de.deutschland.data.game

import de.deutschland.core.common.GameError
import de.deutschland.core.common.Outcome
import de.deutschland.core.database.CampaignDao
import de.deutschland.core.database.CampaignEntity
import de.deutschland.core.save.SaveKind
import de.deutschland.core.save.SaveMetadata
import de.deutschland.core.save.SaveStore
import de.deutschland.data.reference.ReferenceDataRepository
import de.deutschland.simulation.engine.WorldStateCodec
import de.deutschland.simulation.engine.model.MunicipalityState
import de.deutschland.simulation.world.MunicipalitySeed
import de.deutschland.simulation.world.WorldFactory
import kotlinx.coroutines.CoroutineDispatcher
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.withContext
import java.util.UUID

data class CampaignSummary(
    val id: String,
    val name: String,
    val municipalityName: String,
    val stateCode: String,
    val gameTimeHours: Long,
    val lastPlayedAt: Long,
)

class CampaignRepository(
    private val dao: CampaignDao,
    private val saveStore: SaveStore,
    private val reference: ReferenceDataRepository,
    private val ioDispatcher: CoroutineDispatcher,
    private val clock: () -> Long = System::currentTimeMillis,
) {
    fun observeCampaigns(): Flow<List<CampaignEntity>> = dao.observeAll()

    /** Initial state of a municipality as the engine would create it (for the pre-start city card). */
    suspend fun previewMunicipality(ags: String): MunicipalityState? {
        val ref = reference.load().municipality(ags) ?: return null
        return WorldFactory.createMunicipality(MunicipalitySeed(ref.ags, ref.name, ref.state.code, ref.population.value.toDouble()))
    }

    /**
     * Creates a new campaign: builds the world from reference data, writes the initial save and
     * registers the campaign. The save file is written first so a registered campaign always has a save.
     */
    suspend fun createCampaign(playerName: String, startAgs: String): Outcome<String> = withContext(ioDispatcher) {
        val data = reference.load()
        val start = data.municipality(startAgs)
            ?: return@withContext Outcome.Failure(GameError.NotFound("Город не найден"))
        val seeds = data.municipalities.map { MunicipalitySeed(it.ags, it.name, it.state.code, it.population.value.toDouble()) }
        val world = WorldFactory.create(playerName.ifBlank { "Игрок" }, startAgs, seeds)
        val id = UUID.randomUUID().toString().replace("-", "")
        val now = clock()
        val saved = saveStore.write(
            SaveMetadata(id, kind = SaveKind.AUTO, gameTimeHours = world.time.hoursSinceEpoch, label = start.name, savedAtEpochMillis = now),
            WorldStateCodec.encode(world),
        )
        if (saved is Outcome.Failure) return@withContext saved
        dao.upsert(
            CampaignEntity(
                id = id,
                name = start.name,
                playerName = world.player.name,
                municipalityId = start.ags,
                municipalityName = start.name,
                stateCode = start.state.code,
                createdAt = now,
                lastPlayedAt = now,
                gameTimeHours = world.time.hoursSinceEpoch,
            ),
        )
        Outcome.Success(id)
    }

    suspend fun get(id: String): CampaignEntity? = dao.get(id)

    suspend fun updateProgress(id: String, gameTimeHours: Long) = dao.updateProgress(id, clock(), gameTimeHours)

    suspend fun delete(id: String) = withContext(ioDispatcher) {
        dao.delete(id)
        saveStore.deleteCampaign(id)
    }
}
