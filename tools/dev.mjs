import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
const backend = spawn(
  process.execPath,
  [fileURLToPath(new URL("./dev-api.mjs", import.meta.url))],
  { stdio: "inherit", env: process.env },
);
const frontend = spawn(
  process.execPath,
  [
    fileURLToPath(
      new URL("../apps/web/node_modules/vite/bin/vite.js", import.meta.url),
    ),
    "--host",
    "0.0.0.0",
  ],
  { stdio: "inherit", env: process.env },
);
function stop() {
  backend.kill();
  frontend.kill();
}
process.on("SIGINT", () => {
  stop();
  process.exit(0);
});
process.on("SIGTERM", () => {
  stop();
  process.exit(0);
});
backend.on("exit", (code) => {
  frontend.kill();
  process.exit(code || 0);
});
frontend.on("exit", (code) => {
  backend.kill();
  process.exit(code || 0);
});
