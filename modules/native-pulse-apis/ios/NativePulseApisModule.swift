import ExpoModulesCore

public class NativePulseApisModule: Module {
  public func definition() -> ModuleDefinition {
    Name("NativePulseApis")

    Events("onChange")

    AsyncFunction("setValueAsync") { (value: String) in
      self.sendEvent("onChange", [
        "value": value
      ])
    }
  }
}
