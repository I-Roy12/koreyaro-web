import crypto from "crypto";

const endpoint = process.env.AGENT_ENDPOINT ?? "http://localhost:3000/api/agent";
const secret = process.env.AGENT_API_SECRET;
const apiKey = process.env.AGENT_API_KEY;

const payload = {
  action: "project.create",
  actor: {
    userId: "00000000-0000-0000-0000-000000000001",
    source: "external_ai_device",
    deviceId: "device-alpha"
  },
  payload: {
    title: "コミュニティイベントを立ち上げる",
    description: "会場選定と運営導線の設計を一緒に進める",
    category: "イベント",
    requiredCommitmentLevel: 8,
    budgetYen: 100000
  }
};

function signBody(rawBody, ts, nonce, signingSecret) {
  const digest = crypto
    .createHmac("sha256", signingSecret)
    .update(`${ts}.${nonce}.${rawBody}`)
    .digest("hex");

  return `v1=${digest}`;
}

async function send(body) {
  const rawBody = JSON.stringify(body);
  const headers = { "content-type": "application/json", "x-agent-client-id": "sample-client" };

  if (apiKey) {
    headers.authorization = `Bearer ${apiKey}`;
  } else if (secret) {
    const ts = String(Math.floor(Date.now() / 1000));
    const nonce = crypto.randomUUID();
    headers["x-agent-timestamp"] = ts;
    headers["x-agent-nonce"] = nonce;
    headers["x-agent-signature"] = signBody(rawBody, ts, nonce, secret);
  } else {
    throw new Error("Set AGENT_API_KEY or AGENT_API_SECRET env var");
  }

  return fetch(endpoint, {
    method: "POST",
    headers,
    body: rawBody
  });
}

const firstRes = await send(payload);
const firstJson = await firstRes.json();
console.log("first response:", firstRes.status, JSON.stringify(firstJson, null, 2));

if (firstRes.status === 409 && firstJson?.error?.code === "CONFIRMATION_REQUIRED") {
  const confirmedPayload = {
    ...payload,
    payload: {
      ...payload.payload,
      confirmed: true,
      confirmationToken: firstJson.confirmation.token
    }
  };

  const secondRes = await send(confirmedPayload);
  const secondJson = await secondRes.json();
  console.log("second response:", secondRes.status, JSON.stringify(secondJson, null, 2));
}
