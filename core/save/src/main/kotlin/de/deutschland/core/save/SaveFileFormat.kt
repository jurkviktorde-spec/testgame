package de.deutschland.core.save

import de.deutschland.core.common.GameError
import de.deutschland.core.common.Outcome
import kotlinx.serialization.json.Json
import java.io.ByteArrayInputStream
import java.io.ByteArrayOutputStream
import java.io.DataInputStream
import java.io.DataOutputStream
import java.io.EOFException
import java.io.IOException
import java.security.MessageDigest
import java.util.zip.GZIPInputStream
import java.util.zip.GZIPOutputStream

/**
 * Binary save container:
 * ```
 * magic "DEUTSAV1" | int formatVersion | int headerLength | header (JSON, UTF-8)
 * | int payloadLength | payload (GZIP) | 32 bytes SHA-256 over everything before it
 * ```
 * The trailing checksum detects truncated or partially written files (e.g. power loss mid-write),
 * independent of the atomic-rename protection in [SaveStore].
 */
object SaveFileFormat {
    private val MAGIC = "DEUTSAV1".encodeToByteArray()
    const val FORMAT_VERSION = 1
    private const val CHECKSUM_BYTES = 32
    private const val MAX_SECTION_BYTES = 256 * 1024 * 1024

    private val json = Json { ignoreUnknownKeys = true; encodeDefaults = true }

    fun encode(metadata: SaveMetadata, payload: ByteArray): ByteArray {
        val body = ByteArrayOutputStream()
        DataOutputStream(body).use { out ->
            out.write(MAGIC)
            out.writeInt(FORMAT_VERSION)
            val header = json.encodeToString(SaveMetadata.serializer(), metadata).encodeToByteArray()
            out.writeInt(header.size)
            out.write(header)
            val compressed = gzip(payload)
            out.writeInt(compressed.size)
            out.write(compressed)
        }
        val bytes = body.toByteArray()
        return bytes + sha256(bytes)
    }

    fun readMetadata(bytes: ByteArray): Outcome<SaveMetadata> = decode(bytes, readPayload = false).let { result ->
        when (result) {
            is Outcome.Success -> Outcome.Success(result.value.first)
            is Outcome.Failure -> result
        }
    }

    fun decode(bytes: ByteArray, readPayload: Boolean = true): Outcome<Pair<SaveMetadata, ByteArray>> {
        if (bytes.size < MAGIC.size + CHECKSUM_BYTES + 12) return corrupted("Файл слишком короткий")
        val body = bytes.copyOfRange(0, bytes.size - CHECKSUM_BYTES)
        val checksum = bytes.copyOfRange(bytes.size - CHECKSUM_BYTES, bytes.size)
        if (!MessageDigest.isEqual(sha256(body), checksum)) return corrupted("Контрольная сумма не совпадает")
        return try {
            DataInputStream(ByteArrayInputStream(body)).use { input ->
                val magic = ByteArray(MAGIC.size).also { input.readFully(it) }
                if (!magic.contentEquals(MAGIC)) return corrupted("Не файл сохранения")
                val version = input.readInt()
                if (version > FORMAT_VERSION) {
                    return Outcome.Failure(GameError.Incompatible("Формат сохранения $version новее поддерживаемого"))
                }
                val headerLength = input.readInt()
                if (headerLength !in 1..MAX_SECTION_BYTES) return corrupted("Некорректный заголовок")
                val header = ByteArray(headerLength).also { input.readFully(it) }
                val metadata = json.decodeFromString(SaveMetadata.serializer(), header.decodeToString())
                if (!readPayload) return Outcome.Success(metadata to ByteArray(0))
                val payloadLength = input.readInt()
                if (payloadLength !in 0..MAX_SECTION_BYTES) return corrupted("Некорректная длина данных")
                val compressed = ByteArray(payloadLength).also { input.readFully(it) }
                Outcome.Success(metadata to gunzip(compressed))
            }
        } catch (e: EOFException) {
            corrupted("Файл обрезан")
        } catch (e: IOException) {
            corrupted("Ошибка распаковки: ${e.message}")
        } catch (e: IllegalArgumentException) {
            corrupted("Некорректный заголовок: ${e.message}")
        }
    }

    private fun corrupted(message: String) = Outcome.Failure(GameError.Corrupted(message))

    private fun sha256(bytes: ByteArray): ByteArray = MessageDigest.getInstance("SHA-256").digest(bytes)

    private fun gzip(bytes: ByteArray): ByteArray =
        ByteArrayOutputStream().also { bos -> GZIPOutputStream(bos).use { it.write(bytes) } }.toByteArray()

    private fun gunzip(bytes: ByteArray): ByteArray = GZIPInputStream(ByteArrayInputStream(bytes)).use { it.readBytes() }
}
