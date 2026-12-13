import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
process.chdir(fileURLToPath(new URL("..", import.meta.url)));

// ZOUBA_DEMO_PRODUCTS=0: a new store starts with no demo products.
// (tests/api.test.mjs covers the default, where the 12 demos are added.)
test("ZOUBA_DEMO_PRODUCTS=0 starts a new store, in a new data folder, with no products", async () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), "zouba-demo-"));
  const child = spawn(process.execPath, ["tools/dev-api.mjs"], {
    env: {
      ...process.env,
      // A folder that does not exist yet, as on a new host.
      ZOUBA_DEV_DB: path.join(dir, "zouba-data", "test.sqlite"),
      PORT: "5090",
      ZOUBA_DEMO_PRODUCTS: "0",
    },
    stdio: "ignore",
  });
  try {
    let r;
    for (let i = 0; i < 80 && !r?.ok; i++) {
      r = await fetch("http://127.0.0.1:5090/api/products").catch(() => null);
      if (!r?.ok) await new Promise((done) => setTimeout(done, 100));
    }
    assert.ok(r?.ok, "API starts");
    const data = await r.json();
    assert.equal(data.total, 0);
    assert.deepEqual(data.items, []);
  } finally {
    child.kill();
    rmSync(dir, { recursive: true, force: true });
  }
});
