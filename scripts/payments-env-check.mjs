import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const REQUIRED_KEYS = ["STRIPE_SECRET_KEY", "STRIPE_WEBHOOK_SECRET", "NEXT_PUBLIC_APP_URL"];
const DEFAULT_PORT = process.env.PORT && Number.isFinite(Number(process.env.PORT)) ? Number(process.env.PORT) : 3000;
const ENV_FILE = path.resolve(process.cwd(), ".env.local");

function parseEnvFile(content) {
  const lines = content.split(/\r?\n/);
  const map = new Map();

  for (const raw of lines) {
    const line = raw.trim();
    if (!line || line.startsWith("#")) continue;

    const index = line.indexOf("=");
    if (index <= 0) continue;

    const key = line.slice(0, index).trim();
    let value = line.slice(index + 1).trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }
    map.set(key, value);
  }

  return map;
}

function toRedactedState(value) {
  if (value === undefined) return "missing";
  if (value.trim().length === 0) return "empty";
  if (/replace-me|xxx|your-domain|example/i.test(value)) return "placeholder";
  return "set";
}

function pickLanAddress() {
  const interfaces = os.networkInterfaces();
  for (const list of Object.values(interfaces)) {
    if (!list) continue;
    for (const address of list) {
      if (address.family !== "IPv4" || address.internal) continue;
      if (address.address.startsWith("169.254.")) continue;
      return address.address;
    }
  }
  return null;
}

function upsertEnvValue(content, key, value) {
  const lines = content.split(/\r?\n/);
  let replaced = false;
  const nextLines = lines.map((raw) => {
    const line = raw.trim();
    if (!line || line.startsWith("#")) return raw;
    const index = line.indexOf("=");
    if (index <= 0) return raw;
    const currentKey = line.slice(0, index).trim();
    if (currentKey !== key) return raw;
    replaced = true;
    return `${key}=${value}`;
  });

  if (!replaced) {
    if (nextLines.length > 0 && nextLines[nextLines.length - 1] !== "") {
      nextLines.push("");
    }
    nextLines.push(`${key}=${value}`);
  }

  return `${nextLines.join("\n")}\n`;
}

function printStatusRow(key, state) {
  const icon = state === "set" ? "OK" : "NG";
  console.log(`- ${icon} ${key}: ${state}`);
}

function main() {
  const shouldFixAppUrl = process.argv.includes("--fix-app-url");
  const lanAddress = pickLanAddress();
  const recommendedAppUrl = lanAddress ? `http://${lanAddress}:${DEFAULT_PORT}` : `http://localhost:${DEFAULT_PORT}`;

  if (!fs.existsSync(ENV_FILE)) {
    console.error(`.env.local が見つかりません: ${ENV_FILE}`);
    process.exit(1);
  }

  let envContent = fs.readFileSync(ENV_FILE, "utf8");
  let envMap = parseEnvFile(envContent);

  const currentAppUrl = envMap.get("NEXT_PUBLIC_APP_URL");
  const appUrlState = toRedactedState(currentAppUrl);
  const shouldUpdateAppUrl = appUrlState !== "set" || currentAppUrl !== recommendedAppUrl;
  if (shouldFixAppUrl && shouldUpdateAppUrl) {
    envContent = upsertEnvValue(envContent, "NEXT_PUBLIC_APP_URL", recommendedAppUrl);
    fs.writeFileSync(ENV_FILE, envContent, "utf8");
    envMap = parseEnvFile(envContent);
    console.log(`NEXT_PUBLIC_APP_URL を設定しました: ${recommendedAppUrl}`);
  }

  const states = REQUIRED_KEYS.map((key) => [key, toRedactedState(envMap.get(key))]);
  const hasBlocking = states.some(([, state]) => state !== "set");

  console.log("決済環境キーの状態:");
  for (const [key, state] of states) {
    printStatusRow(key, state);
  }

  if (hasBlocking) {
    console.log("");
    console.log("次にやること:");
    console.log("1. .env.local に実値を設定");
    console.log("2. サーバー再起動 (`npm run dev:mobile`)");
    console.log("3. `/payments/setup` で再確認");
    console.log("");
    console.log("推奨 NEXT_PUBLIC_APP_URL:");
    console.log(`- ${recommendedAppUrl}`);
    process.exit(1);
  }

  if (!shouldFixAppUrl && currentAppUrl && currentAppUrl !== recommendedAppUrl) {
    console.log("");
    console.log("補足:");
    console.log(`- 現在の NEXT_PUBLIC_APP_URL: ${currentAppUrl}`);
    console.log(`- 推奨（この端末の起動ポート）: ${recommendedAppUrl}`);
    console.log("- ポート不一致で戻り先URLがずれる場合は `PORT=<port> npm run payments:check:fix-url` を実行してください。");
  }

  console.log("");
  console.log("決済環境キーは揃っています。");
}

main();
