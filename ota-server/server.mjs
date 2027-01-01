import crypto from "node:crypto";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";

const PORT = Number.parseInt(process.env.PORT ?? "4101", 10);
const DATA_DIR = path.resolve(process.env.DATA_DIR ?? "/data");
const PUBLISH_SECRET = process.env.OTA_PUBLISH_SECRET ?? "";
const FALLBACK_NO_UPDATE_SIGNATURE =
  process.env.OTA_NO_UPDATE_SIGNATURE ?? "";

const MAX_PUBLISH_BYTES = 1024 * 1024; // 1 MB
const RUNTIME_VERSION_RE = /^[a-zA-Z0-9._-]{1,128}$/;
const NO_UPDATE_DIRECTIVE = JSON.stringify({ type: "noUpdateAvailable" });
const BOUNDARY = "pulse-ota-boundary";

fs.mkdirSync(DATA_DIR, { recursive: true });

function isValidRuntimeVersion(value) {
  return typeof value === "string" && RUNTIME_VERSION_RE.test(value);
}

function resolveManifestPath(runtimeVersion) {
  if (!isValidRuntimeVersion(runtimeVersion)) return null;
  const candidate = path.resolve(DATA_DIR, `${runtimeVersion}.json`);
  if (!candidate.startsWith(DATA_DIR + path.sep)) return null;
  return candidate;
}

function timingSafeBearerMatch(authHeader) {
  if (!PUBLISH_SECRET || typeof authHeader !== "string") return false;
  if (!authHeader.startsWith("Bearer ")) return false;
  const provided = authHeader.slice("Bearer ".length).trim();
  if (!provided) return false;
  const a = crypto.createHash("sha256").update(provided).digest();
  const b = crypto.createHash("sha256").update(PUBLISH_SECRET).digest();
  return crypto.timingSafeEqual(a, b);
}

function sendJson(res, statusCode, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(statusCode, {
    "content-type": "application/json; charset=utf-8",
    "content-length": Buffer.byteLength(body),
    "cache-control": "no-store",
  });
  res.end(body);
}

function sendMultipartPart(res, { name, body, signature }) {
  const bodyBuf = Buffer.isBuffer(body) ? body : Buffer.from(body, "utf8");
  const lines = [
    `--${BOUNDARY}`,
    `content-disposition: form-data; name="${name}"`,
    "content-type: application/json; charset=utf-8",
  ];
  if (signature) {
    lines.push(`expo-signature: ${signature}`);
  }
  const head = Buffer.from(lines.join("\r\n") + "\r\n\r\n", "utf8");
  const tail = Buffer.from(`\r\n--${BOUNDARY}--\r\n`, "utf8");
  const payload = Buffer.concat([head, bodyBuf, tail]);

  res.writeHead(200, {
    "expo-protocol-version": "1",
    "expo-sfv-version": "0",
    "cache-control": "private, max-age=0",
    "content-type": `multipart/mixed; boundary=${BOUNDARY}`,
    "content-length": payload.length,
  });
  res.end(payload);
}

function readJsonBody(req, maxBytes) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;

    req.on("data", (chunk) => {
      total += chunk.length;
      if (total > maxBytes) {
        reject(new Error("PAYLOAD_TOO_LARGE"));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });

    req.on("end", () => {
      try {
        const raw = Buffer.concat(chunks).toString("utf8");
        resolve(JSON.parse(raw));
      } catch {
        reject(new Error("INVALID_JSON"));
      }
    });

    req.on("error", reject);
  });
}

function loadManifestRecord(runtimeVersion) {
  const filePath = resolveManifestPath(runtimeVersion);
  if (!filePath || !fs.existsSync(filePath)) return null;
  try {
    return JSON.parse(fs.readFileSync(filePath, "utf8"));
  } catch {
    return null;
  }
}

function writeManifestRecordAtomic(runtimeVersion, record) {
  const filePath = resolveManifestPath(runtimeVersion);
  if (!filePath) {
    throw new Error("INVALID_RUNTIME_VERSION");
  }
  const tmpPath = `${filePath}.${crypto.randomUUID()}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(record), "utf8");
  fs.renameSync(tmpPath, filePath);
}

function handleGetManifest(req, res) {
  const runtimeVersion = req.headers["expo-runtime-version"];
  const platform = req.headers["expo-platform"];
  const currentUpdateId = req.headers["expo-current-update-id"];

  if (!isValidRuntimeVersion(runtimeVersion)) {
    sendJson(res, 400, { error: "Missing or invalid expo-runtime-version" });
    return;
  }

  if (platform && platform !== "android" && platform !== "ios") {
    sendJson(res, 400, { error: "Unsupported expo-platform" });
    return;
  }

  const record = loadManifestRecord(runtimeVersion);
  const noUpdateSig =
    record?.noUpdateSignature || FALLBACK_NO_UPDATE_SIGNATURE || null;

  if (
    !record ||
    typeof record.manifestBytesBase64 !== "string" ||
    (typeof currentUpdateId === "string" && currentUpdateId === record.id)
  ) {
    sendMultipartPart(res, {
      name: "directive",
      body: NO_UPDATE_DIRECTIVE,
      signature: noUpdateSig,
    });
    return;
  }

  const manifestBytes = Buffer.from(record.manifestBytesBase64, "base64");
  sendMultipartPart(res, {
    name: "manifest",
    body: manifestBytes,
    signature: record.manifestSignature ?? null,
  });
}

async function handlePublish(req, res) {
  if (!PUBLISH_SECRET) {
    sendJson(res, 503, { error: "OTA_PUBLISH_SECRET is not configured" });
    return;
  }

  if (!timingSafeBearerMatch(req.headers.authorization)) {
    sendJson(res, 401, { error: "Unauthorized" });
    return;
  }

  let body;
  try {
    body = await readJsonBody(req, MAX_PUBLISH_BYTES);
  } catch (err) {
    const code = err?.message === "PAYLOAD_TOO_LARGE" ? 413 : 400;
    sendJson(res, code, { error: err?.message ?? "Bad request" });
    return;
  }

  const {
    runtimeVersion,
    id,
    createdAt,
    manifestBytesBase64,
    manifestSignature,
    noUpdateSignature,
    releaseTag,
  } = body ?? {};

  if (!isValidRuntimeVersion(runtimeVersion)) {
    sendJson(res, 400, { error: "Invalid runtimeVersion" });
    return;
  }
  if (typeof id !== "string" || id.length < 8 || id.length > 128) {
    sendJson(res, 400, { error: "Invalid update id" });
    return;
  }
  if (typeof manifestBytesBase64 !== "string" || !manifestBytesBase64) {
    sendJson(res, 400, { error: "Missing manifestBytesBase64" });
    return;
  }
  if (typeof manifestSignature !== "string" || !manifestSignature.includes('sig="')) {
    sendJson(res, 400, { error: "Missing or invalid manifestSignature" });
    return;
  }

  let decoded;
  try {
    decoded = JSON.parse(
      Buffer.from(manifestBytesBase64, "base64").toString("utf8")
    );
  } catch {
    sendJson(res, 400, { error: "manifestBytesBase64 is not valid JSON" });
    return;
  }

  if (decoded.id !== id || decoded.runtimeVersion !== runtimeVersion) {
    sendJson(res, 400, {
      error: "Manifest id/runtimeVersion mismatch with publish metadata",
    });
    return;
  }

  const record = {
    id,
    runtimeVersion,
    createdAt: typeof createdAt === "string" ? createdAt : decoded.createdAt,
    releaseTag: typeof releaseTag === "string" ? releaseTag : null,
    manifestBytesBase64,
    manifestSignature,
    noUpdateSignature:
      typeof noUpdateSignature === "string" && noUpdateSignature.includes('sig="')
        ? noUpdateSignature
        : FALLBACK_NO_UPDATE_SIGNATURE || null,
    publishedAt: new Date().toISOString(),
  };

  writeManifestRecordAtomic(runtimeVersion, record);

  sendJson(res, 200, {
    ok: true,
    id: record.id,
    runtimeVersion: record.runtimeVersion,
    releaseTag: record.releaseTag,
  });
}

const server = http.createServer((req, res) => {
  const url = new URL(req.url ?? "/", `http://${req.headers.host ?? "localhost"}`);

  if (req.method === "GET" && url.pathname === "/health") {
    sendJson(res, 200, { ok: true });
    return;
  }

  if (req.method === "GET" && url.pathname === "/api/manifest") {
    handleGetManifest(req, res);
    return;
  }

  if (req.method === "POST" && url.pathname === "/api/publish") {
    void handlePublish(req, res);
    return;
  }

  sendJson(res, 404, { error: "Not found" });
});

server.listen(PORT, "0.0.0.0", () => {
  console.log(`[pulse-ota] listening on :${PORT}, dataDir=${DATA_DIR}`);
});
