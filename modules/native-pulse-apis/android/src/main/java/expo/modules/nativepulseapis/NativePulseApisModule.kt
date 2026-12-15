package expo.modules.nativepulseapis

import android.os.Build
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class NativePulseApisModule : Module() {
    override fun definition() = ModuleDefinition {
        Name("NativePulseApis")

        Events("onChange")

        AsyncFunction("setValueAsync") { value: String ->
            sendEvent(
                "onChange", mapOf(
                    "value" to value
                )
            )
        }

        AsyncFunction("getDeviceInfo") {
            return@AsyncFunction "Android ${Build.VERSION.RELEASE} (${Build.MODEL})"
        }
    }
}
