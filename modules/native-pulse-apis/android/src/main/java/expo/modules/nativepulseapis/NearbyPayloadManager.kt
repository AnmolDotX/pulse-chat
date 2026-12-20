package expo.modules.nativepulseapis

import android.content.Context
import android.os.ParcelFileDescriptor
import com.google.android.gms.nearby.connection.ConnectionsClient
import com.google.android.gms.nearby.connection.Payload
import com.google.android.gms.nearby.connection.PayloadCallback
import com.google.android.gms.nearby.connection.PayloadTransferUpdate
import expo.modules.kotlin.Promise
import java.io.File
import java.io.FileOutputStream
import java.nio.charset.StandardCharsets
import java.util.concurrent.ConcurrentHashMap

/**
 * Handles Nearby Connections byte and file payload transmission and reception.
 */
class NearbyPayloadManager(
    private val context: Context,
    private val onEvent: (name: String, body: Map<String, Any?>) -> Unit
) {
    private val incomingFilePayloads = ConcurrentHashMap<Long, Payload>()

    private val incomingDir: File
        get() = File(context.cacheDir, "pulse_incoming").apply { mkdirs() }

    val payloadCallback = object : PayloadCallback() {
        override fun onPayloadReceived(endpointId: String, payload: Payload) {
            when (payload.type) {
                Payload.Type.BYTES -> {
                    val bytes = payload.asBytes() ?: return
                    val text = String(bytes, StandardCharsets.UTF_8)
                    onEvent(
                        "onPayloadReceived",
                        mapOf(
                            "endpointId" to endpointId,
                            "payloadId" to payload.id.toString(),
                            "data" to text
                        )
                    )
                }

                Payload.Type.FILE -> {
                    incomingFilePayloads[payload.id] = payload
                }

                else -> Unit
            }
        }

        override fun onPayloadTransferUpdate(endpointId: String, update: PayloadTransferUpdate) {
            if (update.status == PayloadTransferUpdate.Status.SUCCESS) {
                val payload = incomingFilePayloads.remove(update.payloadId) ?: return
                val pfd = payload.asFile()?.asParcelFileDescriptor() ?: return
                val destFile = File(incomingDir, "${update.payloadId}.part")

                try {
                    ParcelFileDescriptor.AutoCloseInputStream(pfd).use { input ->
                        FileOutputStream(destFile).use { output ->
                            input.copyTo(output)
                        }
                    }
                    onEvent(
                        "onFilePayloadReceived",
                        mapOf(
                            "endpointId" to endpointId,
                            "payloadId" to update.payloadId.toString(),
                            "tempPath" to destFile.absolutePath,
                            "size" to destFile.length()
                        )
                    )
                } catch (e: Exception) {
                    if (destFile.exists()) destFile.delete()
                    onEvent(
                        "onNetworkError",
                        mapOf(
                            "code" to "FILE_RECEIVE_FAILED",
                            "message" to (e.message ?: "Failed to read incoming file payload")
                        )
                    )
                }
            } else if (
                update.status == PayloadTransferUpdate.Status.FAILURE ||
                update.status == PayloadTransferUpdate.Status.CANCELED
            ) {
                incomingFilePayloads.remove(update.payloadId)
            }
        }
    }

    fun sendBytes(
        client: ConnectionsClient,
        endpointId: String,
        data: String,
        promise: Promise
    ) {
        val bytes = data.toByteArray(StandardCharsets.UTF_8)
        val payload = Payload.fromBytes(bytes)
        client.sendPayload(endpointId, payload)
            .addOnSuccessListener {
                promise.resolve(payload.id.toString())
            }
            .addOnFailureListener { error ->
                promise.reject("SEND_BYTES_FAILED", error.message ?: "Failed to send payload", error)
            }
    }

    fun sendFile(
        client: ConnectionsClient,
        endpointId: String,
        filePath: String,
        promise: Promise
    ) {
        val cleanPath = filePath.removePrefix("file://")
        val file = File(cleanPath)
        if (!file.exists()) {
            promise.reject("SEND_FILE_FAILED", "Chunk file does not exist: $cleanPath", null)
            return
        }

        try {
            val payload = Payload.fromFile(file)
            client.sendPayload(endpointId, payload)
                .addOnSuccessListener {
                    promise.resolve(payload.id.toString())
                }
                .addOnFailureListener { error ->
                    promise.reject("SEND_FILE_FAILED", error.message ?: "Failed to send file payload", error)
                }
        } catch (error: Exception) {
            promise.reject("SEND_FILE_FAILED", error.message ?: "Failed to open file payload", error)
        }
    }

    fun cancelPayload(
        client: ConnectionsClient,
        payloadId: Long,
        promise: Promise
    ) {
        incomingFilePayloads.remove(payloadId)
        client.cancelPayload(payloadId)
            .addOnSuccessListener { promise.resolve(null) }
            .addOnFailureListener { error ->
                promise.reject("CANCEL_PAYLOAD_FAILED", error.message ?: "Failed to cancel payload", error)
            }
    }
}
