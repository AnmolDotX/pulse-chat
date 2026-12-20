package expo.modules.nativepulseapis

import android.content.Context
import com.google.android.gms.nearby.Nearby
import com.google.android.gms.nearby.connection.AdvertisingOptions
import com.google.android.gms.nearby.connection.ConnectionInfo
import com.google.android.gms.nearby.connection.ConnectionLifecycleCallback
import com.google.android.gms.nearby.connection.ConnectionResolution
import com.google.android.gms.nearby.connection.ConnectionsClient
import com.google.android.gms.nearby.connection.ConnectionsStatusCodes
import com.google.android.gms.nearby.connection.DiscoveredEndpointInfo
import com.google.android.gms.nearby.connection.DiscoveryOptions
import com.google.android.gms.nearby.connection.EndpointDiscoveryCallback
import com.google.android.gms.nearby.connection.Strategy
import expo.modules.kotlin.Promise

/**
 * Owns the Google Nearby Connections SDK lifecycle: advertising, discovery, and peer connections.
 */
class NearbyConnectionManager(
    context: Context,
    private val onEvent: (name: String, body: Map<String, Any?>) -> Unit
) {
    private val connectionsClient: ConnectionsClient = Nearby.getConnectionsClient(context)
    private val payloadManager = NearbyPayloadManager(context, onEvent)

    private var serviceId: String = "com.zarasana.pulsechat"
    private val strategy = Strategy.P2P_CLUSTER

    fun initialize(serviceId: String): Boolean {
        this.serviceId = serviceId
        return true
    }

    private val endpointDiscoveryCallback = object : EndpointDiscoveryCallback() {
        override fun onEndpointFound(endpointId: String, info: DiscoveredEndpointInfo) {
            onEvent(
                "onEndpointFound",
                mapOf(
                    "endpointId" to endpointId,
                    "endpointName" to info.endpointName,
                    "serviceId" to info.serviceId
                )
            )
        }

        override fun onEndpointLost(endpointId: String) {
            onEvent(
                "onEndpointLost",
                mapOf("endpointId" to endpointId)
            )
        }
    }

    private val connectionLifecycleCallback = object : ConnectionLifecycleCallback() {
        override fun onConnectionInitiated(endpointId: String, info: ConnectionInfo) {
            onEvent(
                "onConnectionInitiated",
                mapOf(
                    "endpointId" to endpointId,
                    "endpointName" to info.endpointName,
                    "authenticationDigits" to info.authenticationDigits,
                    "isIncomingConnection" to info.isIncomingConnection
                )
            )
        }

        override fun onConnectionResult(endpointId: String, result: ConnectionResolution) {
            val statusCode = result.status.statusCode
            val status = when (statusCode) {
                ConnectionsStatusCodes.STATUS_OK -> "CONNECTED"
                ConnectionsStatusCodes.STATUS_CONNECTION_REJECTED -> "REJECTED"
                else -> "ERROR"
            }
            onEvent(
                "onConnectionResult",
                mapOf(
                    "endpointId" to endpointId,
                    "status" to status,
                    "statusCode" to statusCode
                )
            )
        }

        override fun onDisconnected(endpointId: String) {
            onEvent(
                "onDisconnected",
                mapOf("endpointId" to endpointId)
            )
        }
    }

    fun startAdvertising(endpointName: String, promise: Promise) {
        val options = AdvertisingOptions.Builder().setStrategy(strategy).build()
        connectionsClient.startAdvertising(
            endpointName,
            serviceId,
            connectionLifecycleCallback,
            options
        )
            .addOnSuccessListener { promise.resolve(null) }
            .addOnFailureListener { e ->
                emitError("START_ADVERTISING_FAILED", e)
                promise.reject("START_ADVERTISING_FAILED", e.message, e)
            }
    }

    fun stopAdvertising() {
        connectionsClient.stopAdvertising()
    }

    fun startDiscovery(promise: Promise) {
        val options = DiscoveryOptions.Builder().setStrategy(strategy).build()
        connectionsClient.startDiscovery(
            serviceId,
            endpointDiscoveryCallback,
            options
        )
            .addOnSuccessListener { promise.resolve(null) }
            .addOnFailureListener { e ->
                emitError("START_DISCOVERY_FAILED", e)
                promise.reject("START_DISCOVERY_FAILED", e.message, e)
            }
    }

    fun stopDiscovery() {
        connectionsClient.stopDiscovery()
    }

    fun requestConnection(endpointId: String, localEndpointName: String, promise: Promise) {
        connectionsClient.requestConnection(
            localEndpointName,
            endpointId,
            connectionLifecycleCallback
        )
            .addOnSuccessListener { promise.resolve(null) }
            .addOnFailureListener { e ->
                emitError("REQUEST_CONNECTION_FAILED", e)
                promise.reject("REQUEST_CONNECTION_FAILED", e.message, e)
            }
    }

    fun acceptConnection(endpointId: String, promise: Promise) {
        connectionsClient.acceptConnection(endpointId, payloadManager.payloadCallback)
            .addOnSuccessListener { promise.resolve(null) }
            .addOnFailureListener { e ->
                emitError("ACCEPT_CONNECTION_FAILED", e)
                promise.reject("ACCEPT_CONNECTION_FAILED", e.message, e)
            }
    }

    fun rejectConnection(endpointId: String, promise: Promise) {
        connectionsClient.rejectConnection(endpointId)
            .addOnSuccessListener { promise.resolve(null) }
            .addOnFailureListener { e ->
                emitError("REJECT_CONNECTION_FAILED", e)
                promise.reject("REJECT_CONNECTION_FAILED", e.message, e)
            }
    }

    fun sendBytes(endpointId: String, payload: String, promise: Promise) {
        payloadManager.sendBytes(connectionsClient, endpointId, payload, promise)
    }

    fun sendFile(endpointId: String, filePath: String, promise: Promise) {
        payloadManager.sendFile(connectionsClient, endpointId, filePath, promise)
    }

    fun cancelPayload(payloadId: Long, promise: Promise) {
        payloadManager.cancelPayload(connectionsClient, payloadId, promise)
    }

    fun disconnect(endpointId: String) {
        connectionsClient.disconnectFromEndpoint(endpointId)
    }

    fun stopAllEndpoints() {
        connectionsClient.stopAdvertising()
        connectionsClient.stopDiscovery()
        connectionsClient.stopAllEndpoints()
    }

    private fun emitError(code: String, error: Exception) {
        onEvent(
            "onNetworkError",
            mapOf(
                "code" to code,
                "message" to (error.message ?: "Unknown Nearby error")
            )
        )
    }
}
