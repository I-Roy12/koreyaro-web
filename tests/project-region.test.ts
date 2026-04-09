import assert from "node:assert/strict";
import test from "node:test";

const regionsModule = (await import("../lib/projects/regions")) as typeof import("../lib/projects/regions");
const { isSupportedRegion, normalizeRegionInput } = regionsModule;

const projectStoreModule = (await import("../lib/projects/mock-project-store")) as typeof import("../lib/projects/mock-project-store");
const { createProject, listProjects } = projectStoreModule;

const { GET } = (await import("../app/api/projects/route")) as {
  GET: (request: Request) => Promise<Response>;
};

type EnvPatch = Record<string, string | undefined>;

type GlobalWithProjectStore = typeof globalThis & {
  __koreyaroProjectStore?: Map<string, unknown>;
};

function resetProjectStore(): void {
  delete (globalThis as GlobalWithProjectStore).__koreyaroProjectStore;
}

async function withEnv(patch: EnvPatch, run: () => Promise<void> | void): Promise<void> {
  const previous: EnvPatch = {};
  for (const [key, value] of Object.entries(patch)) {
    previous[key] = process.env[key];
    if (value === undefined) {
      delete process.env[key];
      continue;
    }
    process.env[key] = value;
  }

  try {
    await run();
  } finally {
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) {
        delete process.env[key];
      } else {
        process.env[key] = value;
      }
    }
  }
}

test("normalizeRegionInput trims and handles empty input", () => {
  assert.equal(normalizeRegionInput(" 東京都 "), "東京都");
  assert.equal(normalizeRegionInput("  "), undefined);
  assert.equal(normalizeRegionInput(undefined), undefined);
});

test("isSupportedRegion validates prefectures only", () => {
  assert.equal(isSupportedRegion("東京都"), true);
  assert.equal(isSupportedRegion("火星県"), false);
});

test("createProject stores 未設定 when region is omitted", async () => {
  await withEnv(
    {
      NEXT_PUBLIC_SUPABASE_URL: undefined,
      SUPABASE_SERVICE_ROLE_KEY: undefined
    },
    async () => {
      resetProjectStore();
      const created = await createProject({
        title: "region default check",
        summary: "region omitted",
        requiredCommitmentLevel: 5
      });
      assert.equal(created.region, "未設定");

      const filtered = await listProjects({ region: "未設定" });
      assert.equal(filtered.some((project) => project.id === created.id), true);
    }
  );
});

test("createProject sanitizes unsupported region to 未設定", async () => {
  await withEnv(
    {
      NEXT_PUBLIC_SUPABASE_URL: undefined,
      SUPABASE_SERVICE_ROLE_KEY: undefined
    },
    async () => {
      resetProjectStore();
      const created = await createProject({
        title: "invalid region check",
        summary: "invalid region",
        region: "火星県",
        requiredCommitmentLevel: 4
      });
      assert.equal(created.region, "未設定");
    }
  );
});

test("GET /api/projects returns 400 for unsupported region query", async () => {
  const response = await GET(new Request("http://localhost:3000/api/projects?region=%E7%81%AB%E6%98%9F%E7%9C%8C"));
  assert.equal(response.status, 400);
  const payload = (await response.json()) as { error?: { code?: string } };
  assert.equal(payload.error?.code, "VALIDATION_ERROR");
});

test("GET /api/projects filters by supported region", async () => {
  const response = await GET(new Request("http://localhost:3000/api/projects?region=%E6%9D%B1%E4%BA%AC%E9%83%BD"));
  assert.equal(response.status, 200);
  const payload = (await response.json()) as { items: Array<{ region: string }> };
  assert.equal(payload.items.length > 0, true);
  assert.equal(payload.items.every((item) => item.region === "東京都"), true);
});

test("GET /api/projects accepts region=all as no filter", async () => {
  const response = await GET(new Request("http://localhost:3000/api/projects?region=all"));
  assert.equal(response.status, 200);
  const payload = (await response.json()) as { items: unknown[] };
  assert.equal(payload.items.length > 1, true);
});
