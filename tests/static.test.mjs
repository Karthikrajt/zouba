import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
const dir = mkdtempSync(path.join(os.tmpdir(), "zouba-static-"));
writeFileSync(path.join(dir, "index.html"), "<title>shop</title>");
const child = spawn(process.execPath, ["tools/dev-api.mjs"], {
  cwd: fileURLToPath(new URL("..", import.meta.url)),
  env: { ...process.env, ZOUBA_DEV_DB: path.join(dir, "test.sqlite"), ZOUBA_STATIC_DIR: dir, PORT: "5087" },
  stdio: "ignore",
});
/** Sends the path exactly as written; fetch() would tidy up malformed ones. */
const status = (p) =>
  new Promise((resolve, reject) =>
    http
      .get({ host: "127.0.0.1", port: 5087, path: p, agent: false }, (res) => {
        res.resume();
        resolve(res.statusCode);
      })
      .on("error", reject),
  );
await test("malformed addresses get an error and leave the shop running", async () => {
  try {
    for (let i = 0; ; i++) {
      try {
        assert.equal(await status("/"), 200);
        break;
      } catch (e) {
        if (i >= 80) throw e;
        await new Promise((r) => setTimeout(r, 100));
      }
    }
    for (const p of ["/%", "/%E0%A4%A", "//", "/uploads/%", "/api/%", "/api/admin/categories/%"]) {
      const code = await status(p);
      assert.ok(code >= 400, `${p} answered ${code}`);
      assert.equal(await status("/"), 200, `still running after ${p}`);
    }
    assert.equal(await status("/products/a%20b"), 200);
  } finally {
    child.kill();
    rmSync(dir, { recursive: true, force: true });
  }
});
