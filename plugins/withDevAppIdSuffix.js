const { withAppBuildGradle } = require("@expo/config-plugins");

/**
 * Adds `applicationIdSuffix ".dev"` and a distinct "Pulse Dev" app label on
 * the Android `debug` buildType so Metro dev builds and standalone Release APKs
 * can live side-by-side on the same physical device.
 */
function withDevAppIdSuffix(config) {
  return withAppBuildGradle(config, (mod) => {
    let contents = mod.modResults.contents;

    if (!contents.includes('applicationIdSuffix ".dev"')) {
      const target = /buildTypes\s*\{[\s\S]*?debug\s*\{/;
      if (target.test(contents)) {
        contents = contents.replace(
          target,
          (match) =>
            `${match}\n            applicationIdSuffix ".dev"\n            resValue "string", "app_name", "Pulse Dev"`
        );
      }
    }

    mod.modResults.contents = contents;
    return mod;
  });
}

module.exports = withDevAppIdSuffix;
