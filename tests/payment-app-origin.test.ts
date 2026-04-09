import assert from "node:assert/strict";
import test from "node:test";
import { resolvePaymentAppOrigin } from "../lib/payments/app-url";

type EnvSnapshot = Record<string, string | undefined>;

const ENV_KEYS = ["NEXT_PUBLIC_APP_URL", "APP_BASE_URL"] as const;

function runWithEnv(overrides: Partial<EnvSnapshot>, run: () => void) {
  const env = process.env as Record<string, string | undefined>;
  const before: EnvSnapshot = {};
  for (const key of ENV_KEYS) {
    before[key] = env[key];
  }

  try {
    for (const key of ENV_KEYS) {
      const value = overrides[key];
      if (typeof value === "string") {
        env[key] = value;
      } else {
        delete env[key];
      }
    }
    run();
  } finally {
    for (const key of ENV_KEYS) {
      const value = before[key];
      if (typeof value === "string") {
        env[key] = value;
      } else {
        delete env[key];
      }
    }
  }
}

test("resolvePaymentAppOrigin uses configured NEXT_PUBLIC_APP_URL when valid", () => {
  runWithEnv({ NEXT_PUBLIC_APP_URL: "https://app.koreyaro.example" }, () => {
    const request = new Request("http://192.168.0.21:3000/api/advice/sessions/s1/checkout");
    const origin = resolvePaymentAppOrigin(request);
    assert.equal(origin, "https://app.koreyaro.example");
  });
});

test("resolvePaymentAppOrigin falls back to request origin when configured host is wildcard", () => {
  runWithEnv({ NEXT_PUBLIC_APP_URL: "http://0.0.0.0:3000" }, () => {
    const request = new Request("http://192.168.0.21:3000/api/advice/sessions/s1/checkout");
    const origin = resolvePaymentAppOrigin(request);
    assert.equal(origin, "http://192.168.0.21:3000");
  });
});

test("resolvePaymentAppOrigin prefers request origin on mobile when configured host is localhost", () => {
  runWithEnv({ NEXT_PUBLIC_APP_URL: "http://localhost:3000" }, () => {
    const request = new Request("http://192.168.0.21:3000/api/advice/sessions/s1/checkout");
    const origin = resolvePaymentAppOrigin(request);
    assert.equal(origin, "http://192.168.0.21:3000");
  });
});

test("resolvePaymentAppOrigin uses request origin when configured app url is malformed", () => {
  runWithEnv({ NEXT_PUBLIC_APP_URL: "not-a-url" }, () => {
    const request = new Request("http://192.168.0.21:3000/api/advice/sessions/s1/checkout");
    const origin = resolvePaymentAppOrigin(request);
    assert.equal(origin, "http://192.168.0.21:3000");
  });
});

test("resolvePaymentAppOrigin uses forwarded host when request url host is wildcard", () => {
  runWithEnv({}, () => {
    const request = new Request("http://0.0.0.0:3000/api/advice/sessions/s1/checkout", {
      headers: {
        "x-forwarded-host": "192.168.0.21:3000",
        "x-forwarded-proto": "http"
      }
    });
    const origin = resolvePaymentAppOrigin(request);
    assert.equal(origin, "http://192.168.0.21:3000");
  });
});

test("resolvePaymentAppOrigin ignores wildcard host header and uses origin header", () => {
  runWithEnv({}, () => {
    const request = new Request("http://0.0.0.0:3000/api/advice/sessions/s1/checkout", {
      headers: {
        host: "0.0.0.0:3000",
        origin: "http://192.168.0.21:3000"
      }
    });
    const origin = resolvePaymentAppOrigin(request);
    assert.equal(origin, "http://192.168.0.21:3000");
  });
});

test("resolvePaymentAppOrigin falls back to referer when host and origin are unavailable", () => {
  runWithEnv({}, () => {
    const request = new Request("http://0.0.0.0:3000/api/advice/sessions/s1/checkout", {
      headers: {
        host: "0.0.0.0:3000",
        referer: "http://192.168.0.21:3000/advice/new?type=ai"
      }
    });
    const origin = resolvePaymentAppOrigin(request);
    assert.equal(origin, "http://192.168.0.21:3000");
  });
});
