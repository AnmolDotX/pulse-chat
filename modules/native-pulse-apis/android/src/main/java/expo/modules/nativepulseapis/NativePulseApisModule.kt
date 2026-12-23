package expo.modules.nativepulseapis

import android.bluetooth.BluetoothManager
import android.content.Context
import android.content.Intent
import android.content.res.Configuration
import android.location.LocationManager
import android.net.wifi.WifiManager
import android.os.Build
import android.provider.Settings
import androidx.core.location.LocationManagerCompat
import expo.modules.kotlin.Promise
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class NativePulseApisModule : Module() {
    private var connectionManager: NearbyConnectionManager? = null
    private var fileStorage: NativeFileStorage? = null
    private val identityManager = KeystoreIdentityManager()

    private fun getOrCreateFileStorage(): NativeFileStorage {
        val existing = fileStorage
        if (existing != null) return existing
        val context = appContext.reactContext
            ?: throw IllegalStateException("React context is not available")
        val created = NativeFileStorage(context)
        fileStorage = created
        return created
    }

    private fun getOrCreateManager(): NearbyConnectionManager {
        val existing = connectionManager
        if (existing != null) return existing
        val context = appContext.reactContext
            ?: throw IllegalStateException("React context is not available")
        val created = NearbyConnectionManager(context) { name, body ->
            sendEvent(name, body)
        }
        connectionManager = created
        return created
    }

    override fun definition() = ModuleDefinition {
        Name("NativePulseApis")

        Events(
            "onChange",
            "onEndpointFound",
            "onEndpointLost",
            "onConnectionInitiated",
            "onConnectionResult",
            "onDisconnected",
            "onPayloadReceived",
            "onFilePayloadReceived",
            "onNetworkError"
        )

        OnDestroy {
            connectionManager?.stopAllEndpoints()
            connectionManager = null
            appContext.reactContext?.let { PulseTransferForegroundService.stop(it) }
        }

        AsyncFunction("setValueAsync") { value: String ->
            sendEvent("onChange", mapOf("value" to value))
        }

        AsyncFunction("getDeviceInfo") {
            return@AsyncFunction "Android ${Build.VERSION.RELEASE} (${Build.MODEL})"
        }

        Function("getSystemTheme") {
            val context = appContext.reactContext ?: return@Function "light"
            val nightModeFlags =
                context.resources.configuration.uiMode and Configuration.UI_MODE_NIGHT_MASK
            return@Function if (nightModeFlags == Configuration.UI_MODE_NIGHT_YES) "dark" else "light"
        }

        AsyncFunction("getRadioStatus") {
            val context = appContext.reactContext
                ?: throw IllegalStateException("React context is not available")
            val btManager = context.getSystemService(Context.BLUETOOTH_SERVICE) as? BluetoothManager
            val wifiManager = context.applicationContext.getSystemService(Context.WIFI_SERVICE) as? WifiManager
            val locationManager = context.getSystemService(Context.LOCATION_SERVICE) as? LocationManager

            return@AsyncFunction mapOf(
                "bluetoothEnabled" to (btManager?.adapter?.isEnabled == true),
                "wifiEnabled" to (wifiManager?.isWifiEnabled == true),
                "locationEnabled" to (locationManager != null && LocationManagerCompat.isLocationEnabled(locationManager))
            )
        }

        AsyncFunction("requestEnableBluetooth") {
            val activity = appContext.currentActivity
                ?: throw IllegalStateException("Current activity is not available")
            val intent = Intent(android.bluetooth.BluetoothAdapter.ACTION_REQUEST_ENABLE)
            activity.startActivity(intent)
        }

        AsyncFunction("openWifiSettings") {
            val activity = appContext.currentActivity
                ?: throw IllegalStateException("Current activity is not available")
            val action = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                Settings.Panel.ACTION_WIFI
            } else {
                Settings.ACTION_WIFI_SETTINGS
            }
            activity.startActivity(Intent(action))
        }

        AsyncFunction("openLocationSettings") {
            val activity = appContext.currentActivity
                ?: throw IllegalStateException("Current activity is not available")
            activity.startActivity(Intent(Settings.ACTION_LOCATION_SOURCE_SETTINGS))
        }

        AsyncFunction("ensureIdentityKeyPair") {
            return@AsyncFunction identityManager.ensureIdentityKeyPair()
        }

        AsyncFunction("hasIdentityKeyPair") {
            return@AsyncFunction identityManager.hasIdentityKeyPair()
        }

        AsyncFunction("signData") { data: String ->
            return@AsyncFunction identityManager.signData(data)
        }

        AsyncFunction("verifySignature") { publicKeyBase64: String, data: String, signatureBase64: String ->
            return@AsyncFunction identityManager.verifySignature(
                publicKeyBase64,
                data,
                signatureBase64
            )
        }

        AsyncFunction("initialize") { serviceId: String ->
            return@AsyncFunction getOrCreateManager().initialize(serviceId)
        }

        AsyncFunction("startAdvertising") { endpointName: String, promise: Promise ->
            getOrCreateManager().startAdvertising(endpointName, promise)
        }

        AsyncFunction("stopAdvertising") {
            connectionManager?.stopAdvertising()
        }

        AsyncFunction("startDiscovery") { promise: Promise ->
            getOrCreateManager().startDiscovery(promise)
        }

        AsyncFunction("stopDiscovery") {
            connectionManager?.stopDiscovery()
        }

        AsyncFunction("requestConnection") { endpointId: String, localName: String, promise: Promise ->
            getOrCreateManager().requestConnection(endpointId, localName, promise)
        }

        AsyncFunction("acceptConnection") { endpointId: String, promise: Promise ->
            getOrCreateManager().acceptConnection(endpointId, promise)
        }

        AsyncFunction("rejectConnection") { endpointId: String, promise: Promise ->
            getOrCreateManager().rejectConnection(endpointId, promise)
        }

        AsyncFunction("sendBytes") { endpointId: String, payload: String, promise: Promise ->
            getOrCreateManager().sendBytes(endpointId, payload, promise)
        }

        AsyncFunction("sendFile") { endpointId: String, filePath: String, promise: Promise ->
            getOrCreateManager().sendFile(endpointId, filePath, promise)
        }

        AsyncFunction("cancelPayload") { payloadId: String, promise: Promise ->
            val numericId = payloadId.toLongOrNull()
                ?: throw IllegalArgumentException("Invalid payloadId: $payloadId")
            getOrCreateManager().cancelPayload(numericId, promise)
        }

        AsyncFunction("prepareOutgoingFile") { sourceUri: String, fileId: String, fileName: String, chunkSize: Int ->
            return@AsyncFunction getOrCreateFileStorage().prepareOutgoingFile(
                sourceUri,
                fileId,
                fileName,
                chunkSize
            )
        }

        AsyncFunction("extractChunk") { localUri: String, fileId: String, chunkIndex: Int, byteOffset: Double, chunkSize: Int ->
            return@AsyncFunction getOrCreateFileStorage().extractChunk(
                localUri,
                fileId,
                chunkIndex,
                byteOffset.toLong(),
                chunkSize
            )
        }

        AsyncFunction("verifyAndWriteIncomingChunk") { fileId: String, tempChunkPath: String, byteOffset: Double, expectedSha256: String ->
            return@AsyncFunction getOrCreateFileStorage().verifyAndWriteIncomingChunk(
                fileId,
                tempChunkPath,
                byteOffset.toLong(),
                expectedSha256
            )
        }

        AsyncFunction("finalizeReceivedFile") { fileId: String, fileName: String, expectedFullSha256: String ->
            return@AsyncFunction getOrCreateFileStorage().finalizeReceivedFile(
                fileId,
                fileName,
                expectedFullSha256
            )
        }

        AsyncFunction("deleteFileArtifacts") { fileId: String ->
            getOrCreateFileStorage().deleteFileArtifacts(fileId)
        }

        AsyncFunction("getAvailableStorageBytes") {
            return@AsyncFunction getOrCreateFileStorage().getAvailableStorageBytes().toDouble()
        }

        AsyncFunction("getPulseStorageUsageBytes") {
            return@AsyncFunction getOrCreateFileStorage().getPulseStorageUsageBytes()
                .mapValues { it.value.toDouble() }
        }

        AsyncFunction("cleanupOrphanedTempFiles") { activeFileIds: List<String> ->
            return@AsyncFunction getOrCreateFileStorage().cleanupOrphanedTempFiles(activeFileIds)
                .toDouble()
        }

        AsyncFunction("startTransferForegroundService") { title: String, subtitle: String, progress: Int ->
            appContext.reactContext?.let {
                PulseTransferForegroundService.startOrUpdate(it, title, subtitle, progress)
            }
        }

        AsyncFunction("updateTransferForegroundService") { title: String, subtitle: String, progress: Int ->
            appContext.reactContext?.let {
                PulseTransferForegroundService.startOrUpdate(it, title, subtitle, progress)
            }
        }

        AsyncFunction("stopTransferForegroundService") {
            appContext.reactContext?.let {
                PulseTransferForegroundService.stop(it)
            }
        }

        AsyncFunction("disconnect") { endpointId: String ->
            connectionManager?.disconnect(endpointId)
        }

        AsyncFunction("stopAllEndpoints") {
            connectionManager?.stopAllEndpoints()
        }
    }
}
