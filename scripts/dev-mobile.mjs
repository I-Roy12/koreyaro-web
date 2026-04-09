import { spawn } from "node:child_process";
import net from "node:net";
import os from "node:os";

const DEFAULT_PORTS = [3000, 3001, 3002];

function canListen(port) {
  return new Promise((resolve) => {
    const server = net.createServer();
    server.unref();
    server.once("error", () => resolve(false));
    server.listen({ host: "0.0.0.0", port }, () => {
      server.close(() => resolve(true));
    });
  });
}

async function pickPort() {
  const envPort = Number.parseInt(process.env.PORT ?? "", 10);
  const ports = Number.isFinite(envPort) ? [envPort, ...DEFAULT_PORTS.filter((port) => port !== envPort)] : DEFAULT_PORTS;

  for (const port of ports) {
    if (await canListen(port)) {
      return port;
    }
  }

  return 0;
}

function pickLanAddress() {
  const interfaces = os.networkInterfaces();
  for (const iface of Object.values(interfaces)) {
    if (!iface) continue;
    for (const address of iface) {
      if (address.family === "IPv4" && !address.internal) {
        return address.address;
      }
    }
  }
  return null;
}

async function main() {
  const port = await pickPort();
  const lanAddress = pickLanAddress();
  const shownPort = port === 0 ? "(auto)" : String(port);

  console.log(`[dev:mobile] starting on port ${shownPort}`);
  if (lanAddress) {
    console.log(`[dev:mobile] mobile URL: http://${lanAddress}:${shownPort}`);
  }

  const child = spawn(
    process.execPath,
    ["./node_modules/next/dist/bin/next", "dev", "--hostname", "0.0.0.0", "--port", String(port)],
    {
      stdio: "inherit",
      env: process.env
    }
  );

  child.once("exit", (code, signal) => {
    if (signal) {
      process.kill(process.pid, signal);
      return;
    }
    process.exit(code ?? 1);
  });
}

void main();
