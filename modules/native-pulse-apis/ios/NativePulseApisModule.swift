import ExpoModulesCore
import UIKit

public class NativePulseApisModule: Module {
  public func definition() -> ModuleDefinition {
    Name("NativePulseApis")

    Events("onChange")

    AsyncFunction("setValueAsync") { (value: String) in
      self.sendEvent("onChange", [
        "value": value
      ])
    }

    AsyncFunction("getDeviceInfo") { () -> String in
      let device = UIDevice.current
      return "\(device.systemName) \(device.systemVersion) (\(device.model))"
    }

    Function("getSystemTheme") { () -> String in
      let style = UIScreen.main.traitCollection.userInterfaceStyle
      return style == .dark ? "dark" : "light"
    }
  }
}
