package expo.modules.nativepulseapis

import com.google.android.gms.nearby.connection.ConnectionsClient
import com.google.android.gms.nearby.connection.Payload
import com.google.android.gms.nearby.connection.PayloadCallback
import com.google.android.gms.nearby.connection.PayloadTransferUpdate
import expo.modules.kotlin.Promise
import java.nio.charset.StandardCharsets

/**
 * Handles Nearby Connections byte payload transmission and reception.
 */
class NearbyPayloadManager(
    private val onEvent: (name: String, body: Map<String, Any?>) -> Unit
) {
    val payloadCallback = object : PayloadCallback() {
        override fun onPayloadReceived(endpointId: String, payload: Payload) {
            if (payload.type == Payload.Type.BYTES) {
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
        }

        override fun onPayloadTransferUpdate(endpointId: String, update: PayloadTransferUpdate) {
            // Byte payloads arrive atomically; file/stream progress will be handled in Stage 4.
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
}
