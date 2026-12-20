package de.deutschland.core.save

import de.deutschland.core.common.GameError
import de.deutschland.core.common.Outcome
import java.io.File
import java.io.FileOutputStream
import java.io.IOException
import java.nio.file.AtomicMoveNotSupportedException
import java.nio.file.Files
import java.nio.file.StandardCopyOption

/**
 * Local, crash-safe save storage.
 *
 * Layout: `<root>/<campaignId>/auto-<n>.dsav` (rotating ring of [autosaveSlots]), `manual.dsav`,
 * `background.dsav`. Every write goes to a temp file, is fsync'ed and then atomically renamed, so an
 * interrupted write never destroys the previous save. Loading walks saves from newest to oldest and
 * returns the first one that passes checksum verification.
 *
 * Blocking I/O: call from a background dispatcher.
 */
class SaveStore(
    private val root: File,
    private val autosaveSlots: Int = 3,
) {
    init {
        require(autosaveSlots >= 1)
    }

    fun campaignDir(campaignId: String): File {
        require(campaignId.matches(Regex("[A-Za-z0-9_-]+"))) { "Invalid campaign id" }
        return File(root, campaignId)
    }

    @Synchronized
    fun write(metadata: SaveMetadata, payload: ByteArray): Outcome<SaveInfo> {
        val dir = campaignDir(metadata.campaignId)
        if (!dir.exists() && !dir.mkdirs()) return Outcome.Failure(GameError.Io("Не удалось создать папку сохранений"))
        val sequence = (list(metadata.campaignId).maxOfOrNull { it.metadata.sequence } ?: 0L) + 1
        val meta = metadata.copy(sequence = sequence)
        val fileName = when (meta.kind) {
            SaveKind.AUTO -> "auto-${sequence % autosaveSlots}.dsav"
            SaveKind.MANUAL -> "manual.dsav"
            SaveKind.BACKGROUND -> "background.dsav"
        }
        val target = File(dir, fileName)
        val temp = File(dir, "$fileName.tmp")
        return try {
            FileOutputStream(temp).use { out ->
                out.write(SaveFileFormat.encode(meta, payload))
                out.flush()
                out.fd.sync()
            }
            moveAtomically(temp, target)
            Outcome.Success(SaveInfo(target, meta))
        } catch (e: IOException) {
            temp.delete()
            Outcome.Failure(GameError.Io("Ошибка записи сохранения: ${e.message}", e))
        }
    }

    /** All readable saves of a campaign, newest first. Corrupted files are omitted. */
    fun list(campaignId: String): List<SaveInfo> = saveFiles(campaignId).mapNotNull { file ->
        val bytes = runCatching { file.readBytes() }.getOrNull() ?: return@mapNotNull null
        when (val meta = SaveFileFormat.readMetadata(bytes)) {
            is Outcome.Success -> SaveInfo(file, meta.value)
            is Outcome.Failure -> null
        }
    }.sortedByDescending { it.metadata.sequence }

    /** Newest valid save; falls back to older slots if the newest is damaged. */
    fun loadLatestValid(campaignId: String): Outcome<LoadedSave> {
        val skipped = mutableListOf<File>()
        val candidates = saveFiles(campaignId).mapNotNull { file ->
            val bytes = runCatching { file.readBytes() }.getOrNull()
            val decoded = bytes?.let { SaveFileFormat.decode(it) }
            if (decoded is Outcome.Success) Triple(file, decoded.value.first, decoded.value.second)
            else {
                skipped += file
                null
            }
        }.sortedByDescending { it.second.sequence }
        val newest = candidates.firstOrNull()
            ?: return Outcome.Failure(GameError.NotFound("Нет пригодных сохранений для кампании"))
        return Outcome.Success(LoadedSave(SaveInfo(newest.first, newest.second), newest.third, skipped))
    }

    fun deleteCampaign(campaignId: String): Boolean = campaignDir(campaignId).deleteRecursively()

    private fun saveFiles(campaignId: String): List<File> =
        campaignDir(campaignId).listFiles { f -> f.isFile && f.name.endsWith(".dsav") }?.toList().orEmpty()

    private fun moveAtomically(from: File, to: File) {
        try {
            Files.move(from.toPath(), to.toPath(), StandardCopyOption.ATOMIC_MOVE, StandardCopyOption.REPLACE_EXISTING)
        } catch (e: AtomicMoveNotSupportedException) {
            Files.move(from.toPath(), to.toPath(), StandardCopyOption.REPLACE_EXISTING)
        }
    }
}
