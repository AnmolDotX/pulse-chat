const { withAppBuildGradle } = require("@expo/config-plugins");

/**
 * Configures Android release signing from Gradle project properties
 * (supplied via ORG_GRADLE_PROJECT_MYAPP_UPLOAD_* env vars in CI or gradle.properties).
 * Falls back to `signingConfigs.debug` locally when no upload keystore is configured.
 */
function withReleaseSigning(config) {
  return withAppBuildGradle(config, (mod) => {
    let contents = mod.modResults.contents;

    if (!contents.includes("MYAPP_UPLOAD_STORE_FILE")) {
      const signingDebugBlock = /signingConfigs\s*\{[\s\S]*?debug\s*\{[\s\S]*?\}/;
      if (signingDebugBlock.test(contents)) {
        contents = contents.replace(
          signingDebugBlock,
          (match) => `${match}
        release {
            if (project.hasProperty('MYAPP_UPLOAD_STORE_FILE')) {
                storeFile file(MYAPP_UPLOAD_STORE_FILE)
                storePassword MYAPP_UPLOAD_STORE_PASSWORD
                keyAlias MYAPP_UPLOAD_KEY_ALIAS
                keyPassword MYAPP_UPLOAD_KEY_PASSWORD
            }
        }`
        );
      }

      const releaseSigningLine =
        /(buildTypes\s*\{[\s\S]*?\brelease\s*\{[\s\S]*?)signingConfig\s+signingConfigs\.debug/;
      if (releaseSigningLine.test(contents)) {
        contents = contents.replace(
          releaseSigningLine,
          `$1signingConfig project.hasProperty('MYAPP_UPLOAD_STORE_FILE') ? signingConfigs.release : signingConfigs.debug`
        );
      }
    }

    mod.modResults.contents = contents;
    return mod;
  });
}

module.exports = withReleaseSigning;
