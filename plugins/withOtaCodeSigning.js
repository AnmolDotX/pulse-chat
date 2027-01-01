const fs = require("fs");
const path = require("path");

const CERT_RELATIVE_PATH = "./certs/ota-cert.pem";

/**
 * Enables `expo-updates` end-to-end RSA-SHA256 code signing automatically
 * whenever `certs/ota-cert.pem` exists in the repo.
 * Keeps local prebuilds unblocked before the user generates the cert,
 * while CI enforces `test -f certs/ota-cert.pem` before building releases.
 */
function withOtaCodeSigning(config) {
  const certPath = path.join(
    config._internal?.projectRoot ?? process.cwd(),
    "certs",
    "ota-cert.pem"
  );

  if (fs.existsSync(certPath)) {
    return {
      ...config,
      updates: {
        ...(config.updates ?? {}),
        codeSigningCertificate: CERT_RELATIVE_PATH,
        codeSigningMetadata: {
          keyid: "main",
          alg: "rsa-v1_5-sha256",
        },
      },
    };
  }

  return config;
}

module.exports = withOtaCodeSigning;
