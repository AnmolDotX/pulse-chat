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
    private val identityManager = KeystoreIdentityManager()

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
            "onNetworkError"
        )

        OnDestroy {
            connectionManager?.stopAllEndpoints()
            connectionManager = null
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

        AsyncFunction("disconnect") { endpointId: String ->
            connectionManager?.disconnect(endpointId)
        }

        AsyncFunction("stopAllEndpoints") {
            connectionManager?.stopAllEndpoints()
        }
    }
}
