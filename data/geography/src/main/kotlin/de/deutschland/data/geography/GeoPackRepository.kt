package de.deutschland.data.geography

import de.deutschland.core.common.GameError
import de.deutschland.core.common.Outcome
import de.deutschland.core.geography.GeoPackManifest
import de.deutschland.core.geography.InstalledPack
import de.deutschland.core.geography.PackIntegrity
import de.deutschland.core.geography.PackSelection
import de.deutschland.core.geography.PackStatus
import kotlinx.coroutines.CoroutineDispatcher
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext
import kotlinx.serialization.SerializationException
import kotlinx.serialization.json.Json
import java.io.File
import java.io.IOException
import java.io.InputStream
import java.util.zip.ZipInputStream

/** Where bundled packs come from: the APK's assets in production, a folder in tests. */
interface BundledPackSource {
    /** Pack ids shipped with the app. */
    fun ids(): List<String>
    fun open(path: String): InputStream
}

/**
 * Manages offline geographic packs on local storage.
 *
 * Layout: `<root>/<packId>/manifest.json` + `<root>/<packId>/<file>.pmtiles`. Packs are installed
 * either from the APK (bundled, copied once and verified) or from a `.dpack` file chosen by the
 * player (a ZIP with `manifest.json` and the `.pmtiles` file). Every install is verified against the
 * manifest's SHA-256 before it becomes visible; nothing is ever downloaded from the internet.
 */
class GeoPackRepository(
    private val root: File,
    private val bundled: BundledPackSource,
    private val ioDispatcher: CoroutineDispatcher,
) {
    private val json = Json { ignoreUnknownKeys = true }
    private val mutex = Mutex()
    private val _packs = MutableStateFlow<List<InstalledPack>>(emptyList())

    /** All installed packs with their health status. */
    val packs: StateFlow<List<InstalledPack>> = _packs.asStateFlow()

    fun activePacks(): List<InstalledPack> = PackSelection.activePacks(_packs.value)

    /** Copies bundled packs that are missing or outdated, then scans the storage. Safe to call repeatedly. */
    suspend fun initialize(): Unit = mutex.withLock {
        withContext(ioDispatcher) {
            root.mkdirs()
            for (id in bundled.ids()) {
                val manifest = runCatching { parse(bundled.open("$BUNDLED_DIR/$id/manifest.json").readBytes()) }.getOrNull() ?: continue
                val existing = readManifest(File(root, id))
                val file = File(File(root, id), manifest.file)
                if (existing == null || existing.version < manifest.version || PackIntegrity.quickCheck(manifest, file) != PackStatus.OK) {
                    installFromStreams(manifest) { bundled.open("$BUNDLED_DIR/$id/${manifest.file}") }
                }
            }
            _packs.value = scan(fullCheck = false)
        }
    }

    /** Imports a `.dpack` archive (ZIP: manifest.json + tiles). Streams to disk; never holds the pack in memory. */
    suspend fun importArchive(open: () -> InputStream): Outcome<GeoPackManifest> = mutex.withLock {
        withContext(ioDispatcher) {
            val staging = File(root, ".import-${System.nanoTime()}").apply { mkdirs() }
            try {
                var manifest: GeoPackManifest? = null
                var tiles: File? = null
                ZipInputStream(open().buffered()).use { zip ->
                    while (true) {
                        val entry = zip.nextEntry ?: break
                        val name = entry.name.substringAfterLast('/')
                        when {
                            entry.isDirectory -> Unit
                            name == "manifest.json" -> manifest = parse(zip.readBytes())
                            name.endsWith(".pmtiles") && name.matches(SAFE_NAME) ->
                                tiles = File(staging, name).also { out -> out.outputStream().use { zip.copyTo(it) } }
                        }
                    }
                }
                val m = manifest ?: return@withContext failure("В архиве нет manifest.json")
                val errors = m.validate()
                if (errors.isNotEmpty()) return@withContext failure(errors.joinToString("; "))
                val t = tiles?.takeIf { it.name == m.file } ?: return@withContext failure("В архиве нет файла ${m.file}")
                when (PackIntegrity.fullCheck(m, t)) {
                    PackStatus.OK -> Unit
                    PackStatus.CHECKSUM_MISMATCH -> return@withContext failure("Контрольная сумма не совпадает: файл повреждён")
                    else -> return@withContext failure("Размер файла не совпадает с манифестом")
                }
                commit(m, staging)
                _packs.value = scan(fullCheck = false)
                Outcome.Success(m)
            } catch (e: IOException) {
                failure("Ошибка чтения пакета: ${e.message}")
            } catch (e: SerializationException) {
                failure("Некорректный manifest.json")
            } finally {
                staging.deleteRecursively()
            }
        }
    }

    /** Full SHA-256 check of every installed pack. */
    suspend fun verifyAll(): List<InstalledPack> = mutex.withLock {
        withContext(ioDispatcher) { scan(fullCheck = true).also { _packs.value = it } }
    }

    suspend fun delete(id: String): Boolean = mutex.withLock {
        withContext(ioDispatcher) {
            val pack = _packs.value.firstOrNull { it.manifest.id == id } ?: return@withContext false
            if (pack.bundled) return@withContext false
            File(root, id).deleteRecursively().also { _packs.value = scan(fullCheck = false) }
        }
    }

    private fun installFromStreams(manifest: GeoPackManifest, openTiles: () -> InputStream) {
        val staging = File(root, ".bundled-${manifest.id}").apply { deleteRecursively(); mkdirs() }
        try {
            val tiles = File(staging, manifest.file)
            openTiles().use { input -> tiles.outputStream().use { input.copyTo(it) } }
            if (PackIntegrity.fullCheck(manifest, tiles) == PackStatus.OK) commit(manifest, staging)
        } finally {
            staging.deleteRecursively()
        }
    }

    /** Moves a verified pack into place, replacing an older version of the same id. */
    private fun commit(manifest: GeoPackManifest, staging: File) {
        File(staging, "manifest.json").writeText(json.encodeToString(GeoPackManifest.serializer(), manifest))
        val target = File(root, manifest.id)
        val backup = File(root, ".old-${manifest.id}")
        backup.deleteRecursively()
        if (target.exists() && !target.renameTo(backup)) throw IOException("Не удалось заменить пакет ${manifest.id}")
        if (!staging.renameTo(target)) {
            backup.renameTo(target)
            throw IOException("Не удалось установить пакет ${manifest.id}")
        }
        backup.deleteRecursively()
    }

    private fun scan(fullCheck: Boolean): List<InstalledPack> {
        val bundledIds = bundled.ids().toSet()
        return root.listFiles { f -> f.isDirectory && !f.name.startsWith(".") }.orEmpty().mapNotNull { dir ->
            val m = readManifest(dir) ?: return@mapNotNull null
            val file = File(dir, m.file)
            val status = if (fullCheck) PackIntegrity.fullCheck(m, file) else PackIntegrity.quickCheck(m, file)
            InstalledPack(m, file.absolutePath, status, bundled = m.id in bundledIds)
        }.sortedBy { it.manifest.id }
    }

    private fun readManifest(dir: File): GeoPackManifest? =
        File(dir, "manifest.json").takeIf { it.isFile }?.let { runCatching { parse(it.readBytes()) }.getOrNull() }

    private fun parse(bytes: ByteArray): GeoPackManifest = json.decodeFromString(GeoPackManifest.serializer(), bytes.decodeToString())

    private fun failure(message: String) = Outcome.Failure(GameError.Validation(message))

    companion object {
        const val BUNDLED_DIR = "geopacks"
        private val SAFE_NAME = Regex("[A-Za-z0-9._-]+")
    }
}
