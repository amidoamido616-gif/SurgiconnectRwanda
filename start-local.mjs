import { spawn, spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { setTimeout as wait } from "node:timers/promises";
const python = resolve(
  process.env.USERPROFILE,
  ".cache/codex-runtimes/codex-primary-runtime/dependencies/python/python.exe",
);
const running = [];
const url = "http://localhost:5173/";
async function ready(address, api = false) {
  try {
    const response = await fetch(address, {
      signal: AbortSignal.timeout(3000),
    });
    return (
      response.ok &&
      (api
        ? (await response.json()).demo === true
        : (await response.text()).includes("SurgiConnect"))
    );
  } catch {
    return false;
  }
}
function launch(program, args, env = process.env) {
  const child = spawn(program, args, {
    stdio: "inherit",
    env,
    windowsHide: true,
  });
  running.push(child);
  child.on("error", (e) => {
    console.error(e.message);
    process.exit(1);
  });
  child.on("exit", (code) => {
    console.log("Server stopped");
    process.exit(code || 0);
  });
}
process.on("exit", () => running.forEach((p) => p.kill()));
process.on("SIGINT", () => process.exit(0));
async function currentAPI(origin) {
  try {
    const response = await fetch(origin + "api/v1/locations/", {
      signal: AbortSignal.timeout(3000),
    });
    return response.ok && (await response.json()).includes("Kigali");
  } catch {
    return false;
  }
}
const origin = "http://127.0.0.1:8000/";
if (
  (await ready(origin + "api/v1/public/", true)) &&
  !(await currentAPI(origin))
) {
  console.error(
    "An older Django server is running on port 8000. Close its training window and start again.",
  );
  process.exit(1);
}
if (!(await ready(origin + "api/v1/public/", true))) {
  const executable = existsSync(python) ? python : "python";
  const env = {
    ...process.env,
    DEMO_MODE: "1",
    USE_SQLITE: "1",
    LOCAL_MAIL_PREVIEW: "1",
    PORTAL_URL: url,
    PYTHONPATH: [resolve(".venv/django-runtime"), resolve(".venv/checks")].join(
      ";",
    ),
  };
  for (const args of [["migrate", "--noinput"], ["seed_demo"]]) {
    const result = spawnSync(executable, ["backend/manage.py", ...args], {
      stdio: "inherit",
      env,
      windowsHide: true,
    });
    if (result.status !== 0) process.exit(1);
  }
  launch(executable, ["backend/manage.py", "deliver_alerts", "--watch"], env);
  launch(
    executable,
    ["backend/manage.py", "runserver", "127.0.0.1:8000", "--noreload"],
    env,
  );
}
if (!(await ready(url)))
  launch(process.execPath, [
    "node_modules/vite/bin/vite.js",
    "--host",
    "127.0.0.1",
    "--port",
    "5173",
    "--strictPort",
  ]);
for (let i = 0; i < 60; i++) {
  await wait(1000);
  if (
    (await ready(url)) &&
    (await ready(url + "api/v1/public/", true)) &&
    (await currentAPI(url))
  ) {
    console.log(
      "SurgiConnect training site ready:",
      url,
      "Keep this window open.",
    );
    if (!process.argv.includes("--no-browser"))
      spawn("explorer.exe", [url], { windowsHide: true });
    break;
  }
  if (i === 59) {
    console.error("Startup timed out. Check the server messages above.");
    process.exit(1);
  }
}
