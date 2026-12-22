package expo.modules.nativepulseapis

import android.content.Context
import android.net.Uri
import android.os.StatFs
import java.io.File
import java.io.FileInputStream
import java.io.FileOutputStream
import java.io.RandomAccessFile
import java.security.MessageDigest
import kotlin.math.ceil

/**
 * Streaming chunked file storage and SHA-256 verification helper.
 * Never loads full files into memory.
 */
class NativeFileStorage(private val context: Context) {
    private val outgoingDir: File
        get() = File(context.filesDir, "pulse_outgoing").apply { mkdirs() }
    private val stagingDir: File
        get() = File(context.filesDir, "pulse_staging").apply { mkdirs() }
    private val receivedDir: File
        get() = File(context.filesDir, "pulse_received").apply { mkdirs() }
    private val chunksDir: File
        get() = File(context.cacheDir, "pulse_chunks").apply { mkdirs() }
    private val incomingTempDir: File
        get() = File(context.cacheDir, "pulse_incoming").apply { mkdirs() }

    private fun sanitizeFileName(raw: String): String {
        val cleaned = raw.replace(Regex("[^a-zA-Z0-9._-]"), "_").trim('_')
        return if (cleaned.isEmpty()) "file" else cleaned.take(96)
    }

    private fun resolveLocalFile(localUri: String): File {
        return if (localUri.startsWith("file://")) {
            File(Uri.parse(localUri).path ?: localUri.removePrefix("file://"))
        } else {
            File(localUri)
        }
    }

    private fun bytesToHex(bytes: ByteArray): String {
        val hex = StringBuilder(bytes.size * 2)
        for (b in bytes) {
            hex.append(String.format("%02x", b))
        }
        return hex.toString()
    }

    private fun computeFileSha256(file: File): String {
        val digest = MessageDigest.getInstance("SHA-256")
        val buffer = ByteArray(64 * 1024)
        FileInputStream(file).use { input ->
            while (true) {
                val read = input.read(buffer)
                if (read <= 0) break
                digest.update(buffer, 0, read)
            }
        }
        return bytesToHex(digest.digest())
    }

    fun prepareOutgoingFile(
        sourceUri: String,
        fileId: String,
        fileName: String,
        chunkSize: Int
    ): Map<String, Any> {
        val safeName = sanitizeFileName(fileName)
        val destFile = File(outgoingDir, "${fileId}_$safeName")
        val uri = Uri.parse(sourceUri)

        val digest = MessageDigest.getInstance("SHA-256")
        val buffer = ByteArray(64 * 1024)
        var totalBytes = 0L

        val inputStream = if (uri.scheme == "content") {
            context.contentResolver.openInputStream(uri)
        } else {
            FileInputStream(resolveLocalFile(sourceUri))
        } ?: throw IllegalStateException("Cannot open source file URI")

        inputStream.use { input ->
            FileOutputStream(destFile).use { output ->
                while (true) {
                    val read = input.read(buffer)
                    if (read <= 0) break
                    output.write(buffer, 0, read)
                    digest.update(buffer, 0, read)
                    totalBytes += read
                }
            }
        }

        val totalChunks = if (totalBytes == 0L) {
            0
        } else {
            ceil(totalBytes.toDouble() / chunkSize.toDouble()).toInt()
        }

        return mapOf(
            "localUri" to "file://${destFile.absolutePath}",
            "fileSize" to totalBytes,
            "checksumSha256" to bytesToHex(digest.digest()),
            "totalChunks" to totalChunks
        )
    }

    fun extractChunk(
        localUri: String,
        fileId: String,
        chunkIndex: Int,
        byteOffset: Long,
        chunkSize: Int
    ): Map<String, Any> {
        val sourceFile = resolveLocalFile(localUri)
        if (!sourceFile.exists()) {
            throw IllegalStateException("Source file no longer exists")
        }

        val chunkFile = File(chunksDir, "${fileId}_${chunkIndex}.part")
        val digest = MessageDigest.getInstance("SHA-256")
        val buffer = ByteArray(minOf(chunkSize, 64 * 1024))
        var bytesCopied = 0

        RandomAccessFile(sourceFile, "r").use { raf ->
            raf.seek(byteOffset)
            FileOutputStream(chunkFile).use { out ->
                while (bytesCopied < chunkSize) {
                    val toRead = minOf(buffer.size, chunkSize - bytesCopied)
                    val read = raf.read(buffer, 0, toRead)
                    if (read <= 0) break
                    out.write(buffer, 0, read)
                    digest.update(buffer, 0, read)
                    bytesCopied += read
                }
            }
        }

        return mapOf(
            "chunkPath" to chunkFile.absolutePath,
            "chunkSize" to bytesCopied,
            "checksumSha256" to bytesToHex(digest.digest())
        )
    }

    fun verifyAndWriteIncomingChunk(
        fileId: String,
        tempChunkPath: String,
        byteOffset: Long,
        expectedSha256: String
    ): Boolean {
        val tempFile = resolveLocalFile(tempChunkPath)
        if (!tempFile.exists()) return false

        return try {
            val actualSha256 = computeFileSha256(tempFile)
            if (!actualSha256.equals(expectedSha256, ignoreCase = true)) {
                return false
            }

            val stagingFile = File(stagingDir, "$fileId.tmp")
            val buffer = ByteArray(64 * 1024)

            RandomAccessFile(stagingFile, "rw").use { raf ->
                raf.seek(byteOffset)
                FileInputStream(tempFile).use { input ->
                    while (true) {
                        val read = input.read(buffer)
                        if (read <= 0) break
                        raf.write(buffer, 0, read)
                    }
                }
            }
            true
        } finally {
            if (tempFile.exists()) {
                tempFile.delete()
            }
        }
    }

    fun finalizeReceivedFile(
        fileId: String,
        fileName: String,
        expectedFullSha256: String
    ): Map<String, Any> {
        val stagingFile = File(stagingDir, "$fileId.tmp")
        if (!stagingFile.exists()) {
            return mapOf("verified" to false, "localUri" to "")
        }

        val actualSha256 = computeFileSha256(stagingFile)
        if (!actualSha256.equals(expectedFullSha256, ignoreCase = true)) {
            stagingFile.delete()
            return mapOf("verified" to false, "localUri" to "")
        }

        val safeName = sanitizeFileName(fileName)
        val destFile = File(receivedDir, "${fileId}_$safeName")
        if (destFile.exists()) {
            destFile.delete()
        }

        val moved = stagingFile.renameTo(destFile)
        if (!moved) {
            FileInputStream(stagingFile).use { input ->
                FileOutputStream(destFile).use { output ->
                    input.copyTo(output)
                }
            }
            stagingFile.delete()
        }

        return mapOf(
            "verified" to true,
            "localUri" to "file://${destFile.absolutePath}"
        )
    }

    fun deleteFileArtifacts(fileId: String) {
        val stagingFile = File(stagingDir, "$fileId.tmp")
        if (stagingFile.exists()) stagingFile.delete()

        outgoingDir.listFiles()?.forEach { file ->
            if (file.name.startsWith("${fileId}_")) file.delete()
        }
        chunksDir.listFiles()?.forEach { file ->
            if (file.name.startsWith("${fileId}_")) file.delete()
        }
        receivedDir.listFiles()?.forEach { file ->
            if (file.name.startsWith("${fileId}_")) file.delete()
        }
        incomingTempDir.listFiles()?.forEach { file ->
            if (file.name.startsWith("${fileId}_")) file.delete()
        }
    }

    private fun directorySizeBytes(dir: File): Long {
        var total = 0L
        dir.listFiles()?.forEach { file ->
            total += if (file.isDirectory) directorySizeBytes(file) else file.length()
        }
        return total
    }

    fun getAvailableStorageBytes(): Long {
        return try {
            val stat = StatFs(context.filesDir.absolutePath)
            stat.availableBytes
        } catch (_: Exception) {
            Long.MAX_VALUE
        }
    }

    fun getPulseStorageUsageBytes(): Map<String, Long> {
        val outgoing = directorySizeBytes(outgoingDir)
        val staging = directorySizeBytes(stagingDir)
        val received = directorySizeBytes(receivedDir)
        val chunks = directorySizeBytes(chunksDir)
        val incomingTemp = directorySizeBytes(incomingTempDir)
        val total = outgoing + staging + received + chunks + incomingTemp

        return mapOf(
            "outgoing" to outgoing,
            "staging" to staging,
            "received" to received,
            "chunks" to chunks,
            "incomingTemp" to incomingTemp,
            "total" to total
        )
    }

    fun cleanupOrphanedTempFiles(activeFileIds: List<String>): Long {
        val activeSet = activeFileIds.toSet()
        var reclaimed = 0L

        fun matchesAnyActive(name: String): Boolean {
            return activeSet.any { id ->
                name == "$id.tmp" || name.startsWith("${id}_")
            }
        }

        val dirsToPrune = listOf(stagingDir, chunksDir, incomingTempDir)
        for (dir in dirsToPrune) {
            dir.listFiles()?.forEach { file ->
                if (!matchesAnyActive(file.name)) {
                    val size = file.length()
                    if (file.delete()) {
                        reclaimed += size
                    }
                }
            }
        }

        return reclaimed
    }
}
