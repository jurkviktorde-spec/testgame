package de.deutschland.core.geography

import java.io.File
import java.io.InputStream
import java.security.MessageDigest

object PackIntegrity {
    /** Fast check (existence and size); used on every start. */
    fun quickCheck(manifest: GeoPackManifest, file: File): PackStatus = when {
        !file.isFile -> PackStatus.MISSING_FILE
        file.length() != manifest.sizeBytes -> PackStatus.SIZE_MISMATCH
        else -> PackStatus.OK
    }

    /** Full SHA-256 verification; used on install and on explicit request. Blocking I/O. */
    fun fullCheck(manifest: GeoPackManifest, file: File): PackStatus {
        val quick = quickCheck(manifest, file)
        if (quick != PackStatus.OK) return quick
        return if (file.inputStream().use { sha256(it) } == manifest.sha256) PackStatus.OK else PackStatus.CHECKSUM_MISMATCH
    }

    fun sha256(input: InputStream): String {
        val digest = MessageDigest.getInstance("SHA-256")
        val buffer = ByteArray(DEFAULT_BUFFER)
        while (true) {
            val n = input.read(buffer)
            if (n < 0) break
            digest.update(buffer, 0, n)
        }
        return digest.digest().joinToString("") { "%02x".format(it) }
    }

    private const val DEFAULT_BUFFER = 1 shl 16
}
