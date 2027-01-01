import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

const DEFAULT_REPO = "AnmolDotX/pulse-chat";
const DEFAULT_OTA_URL = "https://ota-pulse.zarasana.com/api/publish";
const KEY_ID = "main";
const ALGORITHM = "rsa-v1_5-sha256";
const NO_UPDATE_DIRECTIVE = JSON.stringify({ type: "noUpdateAvailable" });

const MIME_MAP = {
  ".hbc": "application/javascript",
  ".js": "application/javascript",
  ".json": "application/json",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".gif": "image/gif",
  ".svg": "image/svg+xml",
  ".ttf": "font/ttf",
  ".otf": "font/otf",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
  ".wav": "audio/wav",
  ".mp3": "audio/mpeg",
  ".m4a": "audio/mp4",
  ".mp4": "video/mp4",
};

function parseArgs(argv) {
  const args = {};
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (!token.startsWith("--")) continue;
    const key = token.slice(2);
    const next = argv[i + 1];
    if (!next || next.startsWith("--")) {
      args[key] = true;
    } else {
      args[key] = next;
      i += 1;
    }
  }
  return args;
}

function getBase64UrlSha256(buf) {
  return crypto
    .createHash("sha256")
    .update(buf)
    .digest("base64")
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/g, "");
}

function getMd5Hex(buf) {
  return crypto.createHash("md5").update(buf).digest("hex");
}

function getContentType(fileExt) {
  const ext = fileExt.startsWith(".")
    ? fileExt.toLowerCase()
    : `.${fileExt.toLowerCase()}`;
  return MIME_MAP[ext] ?? "application/octet-stream";
}

function signRsaSha256Sfv(bytes, privateKeyPem) {
  const signer = crypto.createSign("RSA-SHA256");
  signer.update(bytes);
  signer.end();
  const sigBase64 = signer.sign(privateKeyPem, "base64");
  // Expo's Android SignatureHeaderInfo.kt parses `sig` as an SFV StringItem (quoted string).
  return `sig="${sigBase64}", keyid="${KEY_ID}", alg="${ALGORITHM}"`;
}

function loadPrivateKey(args) {
  if (args["private-key-file"]) {
    return fs.readFileSync(path.resolve(args["private-key-file"]), "utf8");
  }
  const envKey = process.env.OTA_CODE_SIGNING_PRIVATE_KEY ?? "";
  if (!envKey.trim()) {
    throw new Error(
      "Missing OTA_CODE_SIGNING_PRIVATE_KEY env var (or --private-key-file)"
    );
  }
  return envKey.includes("\\n") ? envKey.replace(/\\n/g, "\n") : envKey;
}

function buildExpoClientExtra() {
  const appJsonPath = path.resolve("app.json");
  if (!fs.existsSync(appJsonPath)) return {};
  const parsed = JSON.parse(fs.readFileSync(appJsonPath, "utf8"));
  const expo = parsed.expo ?? {};
  return {
    name: expo.name,
    slug: expo.slug,
    version: expo.version,
    scheme: expo.scheme,
    userInterfaceStyle: expo.userInterfaceStyle,
    orientation: expo.orientation,
    android: {
      package: expo.android?.package,
      versionCode: expo.android?.versionCode,
    },
    updates: expo.updates,
  };
}

function prepareRelease(args) {
  const distDir = path.resolve(args.dist ?? "dist");
  const outDir = path.resolve(args.out ?? "ota-release-assets");
  const runtimeVersion = args["runtime-version"];
  const releaseTag = args["release-tag"];
  const repo = args.repo ?? DEFAULT_REPO;
  const platform = args.platform ?? "android";

  if (!runtimeVersion || !releaseTag) {
    throw new Error("--prepare requires --runtime-version and --release-tag");
  }

  const metadataPath = path.join(distDir, "metadata.json");
  if (!fs.existsSync(metadataPath)) {
    throw new Error(`Missing ${metadataPath}; run expo export first.`);
  }

  const metadata = JSON.parse(fs.readFileSync(metadataPath, "utf8"));
  const platformMeta = metadata.fileMetadata?.[platform];
  if (!platformMeta) {
    throw new Error(`No ${platform} fileMetadata found in metadata.json`);
  }

  fs.rmSync(outDir, { recursive: true, force: true });
  fs.mkdirSync(outDir, { recursive: true });

  const baseUrl = `https://github.com/${repo}/releases/download/${releaseTag}`;

  const bundleRelPath = platformMeta.bundle;
  const bundleSrcPath = path.join(distDir, bundleRelPath);
  const bundleBuf = fs.readFileSync(bundleSrcPath);
  const bundleExt = path.extname(bundleRelPath) || ".hbc";
  const bundleKey = getMd5Hex(bundleBuf);
  const bundleHash = getBase64UrlSha256(bundleBuf);
  const bundleFlatName = `bundle-${bundleKey}${bundleExt}`;
  fs.writeFileSync(path.join(outDir, bundleFlatName), bundleBuf);

  const launchAsset = {
    hash: bundleHash,
    key: bundleKey,
    fileExtension: bundleExt,
    contentType: "application/javascript",
    url: `${baseUrl}/${bundleFlatName}`,
  };

  const seenNames = new Set([bundleFlatName]);
  const assets = [];

  for (const assetEntry of platformMeta.assets ?? []) {
    const assetSrcPath = path.join(distDir, assetEntry.path);
    const assetBuf = fs.readFileSync(assetSrcPath);
    const ext = assetEntry.ext
      ? assetEntry.ext.startsWith(".")
        ? assetEntry.ext
        : `.${assetEntry.ext}`
      : path.extname(assetEntry.path) || "";
    const key = getMd5Hex(assetBuf);
    const hash = getBase64UrlSha256(assetBuf);
    const flatName = `asset-${key}${ext}`;

    if (!seenNames.has(flatName)) {
      fs.writeFileSync(path.join(outDir, flatName), assetBuf);
      seenNames.add(flatName);
    }

    assets.push({
      hash,
      key,
      fileExtension: ext,
      contentType: getContentType(ext),
      url: `${baseUrl}/${flatName}`,
    });
  }

  const assetManifest = {
    platform,
    runtimeVersion,
    releaseTag,
    repo,
    launchAsset,
    assets,
    extra: {
      expoClient: buildExpoClientExtra(),
    },
  };

  fs.writeFileSync(
    path.join(outDir, "ota-asset-manifest.json"),
    JSON.stringify(assetManifest, null, 2),
    "utf8"
  );

  console.log(
    `[publish-ota] prepared ${seenNames.size} files in ${outDir} for tag ${releaseTag}`
  );
}

async function publishManifestPayload({ assetManifest, privateKeyPem, publishUrl, publishSecret }) {
  if (!publishSecret) {
    throw new Error("Missing OTA_PUBLISH_SECRET env var");
  }

  const id = crypto.randomUUID();
  const createdAt = new Date().toISOString();

  const manifest = {
    id,
    createdAt,
    runtimeVersion: assetManifest.runtimeVersion,
    launchAsset: assetManifest.launchAsset,
    assets: assetManifest.assets,
    metadata: {},
    extra: assetManifest.extra ?? {},
  };

  const manifestBytes = Buffer.from(JSON.stringify(manifest), "utf8");
  const manifestSignature = signRsaSha256Sfv(manifestBytes, privateKeyPem);
  const noUpdateSignature = signRsaSha256Sfv(
    Buffer.from(NO_UPDATE_DIRECTIVE, "utf8"),
    privateKeyPem
  );

  const body = {
    runtimeVersion: assetManifest.runtimeVersion,
    id,
    createdAt,
    releaseTag: assetManifest.releaseTag ?? null,
    manifestBytesBase64: manifestBytes.toString("base64"),
    manifestSignature,
    noUpdateSignature,
  };

  const res = await fetch(publishUrl, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      authorization: `Bearer ${publishSecret}`,
    },
    body: JSON.stringify(body),
  });

  const text = await res.text();
  if (!res.ok) {
    throw new Error(`Publish failed (${res.status}): ${text}`);
  }

  console.log(`[publish-ota] published update ${id} -> ${text}`);
}

async function main() {
  const args = parseArgs(process.argv.slice(2));

  if (args["print-no-update-sig"]) {
    const privateKeyPem = loadPrivateKey(args);
    const sig = signRsaSha256Sfv(
      Buffer.from(NO_UPDATE_DIRECTIVE, "utf8"),
      privateKeyPem
    );
    console.log(sig);
    return;
  }

  if (args.prepare) {
    prepareRelease(args);
    return;
  }

  if (args.publish) {
    const outDir = path.resolve(args.out ?? "ota-release-assets");
    const assetManifestPath = path.join(outDir, "ota-asset-manifest.json");
    if (!fs.existsSync(assetManifestPath)) {
      throw new Error(`Missing ${assetManifestPath}; run --prepare first.`);
    }
    const assetManifest = JSON.parse(
      fs.readFileSync(assetManifestPath, "utf8")
    );
    const privateKeyPem = loadPrivateKey(args);
    await publishManifestPayload({
      assetManifest,
      privateKeyPem,
      publishUrl: args["publish-url"] ?? DEFAULT_OTA_URL,
      publishSecret: process.env.OTA_PUBLISH_SECRET ?? "",
    });
    return;
  }

  if (args["rollback-tag"]) {
    const tag = String(args["rollback-tag"]).trim();
    const repo = args.repo ?? DEFAULT_REPO;
    const url = `https://github.com/${repo}/releases/download/${encodeURIComponent(tag)}/ota-asset-manifest.json`;
    console.log(`[publish-ota] fetching rollback asset manifest from ${url}`);
    const res = await fetch(url);
    if (!res.ok) {
      throw new Error(
        `Could not download ota-asset-manifest.json from release '${tag}' (${res.status})`
      );
    }
    const assetManifest = await res.json();
    const privateKeyPem = loadPrivateKey(args);
    await publishManifestPayload({
      assetManifest: { ...assetManifest, releaseTag: tag },
      privateKeyPem,
      publishUrl: args["publish-url"] ?? DEFAULT_OTA_URL,
      publishSecret: process.env.OTA_PUBLISH_SECRET ?? "",
    });
    return;
  }

  console.error(
    "Usage:\n" +
      "  node scripts/publish-ota.mjs --prepare --runtime-version <fp> --release-tag <tag>\n" +
      "  node scripts/publish-ota.mjs --publish\n" +
      "  node scripts/publish-ota.mjs --rollback-tag <previous-tag>\n" +
      "  node scripts/publish-ota.mjs --print-no-update-sig --private-key-file <path>"
  );
  process.exit(1);
}

main().catch((err) => {
  console.error(`[publish-ota] ERROR: ${err.message}`);
  process.exit(1);
});
