// Runs a per-file npm script on the file named by a Kiro PostFileSave hook.
//
// Usage (from .kiro/hooks/on-save-quality.json):
//   node scripts/hook-file.mjs <npm-script>
//
// Kiro does not substitute `{{filePath}}` in command hooks. It sends the event
// as JSON on STDIN instead, for example:
//   {"hook_event_name":"PostFileSave","cwd":"c:\\workplace\\mateklamar",
//    "file_path":"c:\\workplace\\mateklamar\\app\\page.tsx", ...}
// This script reads `file_path` and runs `npm run <npm-script> -- <file_path>`.
// It forwards the script's output and exit code and never touches the file itself.
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { dirname, join } from "node:path";

const ALLOWED_SCRIPTS = new Set(["format:file", "lint:file"]);

function fail(message) {
  console.error(`[hook-file] ${message}`);
  process.exit(1);
}

function readStdin() {
  return new Promise((resolve, reject) => {
    let raw = "";
    process.stdin.setEncoding("utf8");
    process.stdin.on("data", (chunk) => (raw += chunk));
    process.stdin.on("end", () => resolve(raw));
    process.stdin.on("error", reject);
  });
}

function npmCommand(args) {
  // Run npm through node directly so the file path is never parsed by a shell.
  const npmCli = join(
    dirname(process.execPath),
    "node_modules",
    "npm",
    "bin",
    "npm-cli.js",
  );
  if (existsSync(npmCli))
    return { command: process.execPath, args: [npmCli, ...args], shell: false };
  if (process.platform !== "win32")
    return { command: "npm", args, shell: false };
  // Windows fallback: npm.cmd needs a shell, so refuse characters cmd.exe would interpret.
  if (args.some((arg) => /["%!^]/.test(arg)))
    fail("file path contains characters unsafe for cmd.exe");
  return { command: "npm", args: args.map((arg) => `"${arg}"`), shell: true };
}

const script = process.argv[2];
if (!script || !ALLOWED_SCRIPTS.has(script)) {
  fail(
    `expected one of ${[...ALLOWED_SCRIPTS].join(", ")} as the first argument, got "${script ?? ""}"`,
  );
}

const raw = await readStdin();
let event;
try {
  event = JSON.parse(raw);
} catch {
  fail(`STDIN is not JSON: ${raw.slice(0, 200)}`);
}

const filePath = event?.file_path;
if (typeof filePath !== "string" || filePath.length === 0) {
  fail(`hook event has no file_path: ${raw.slice(0, 200)}`);
}

const { command, args, shell } = npmCommand(["run", script, "--", filePath]);
const result = spawnSync(command, args, {
  stdio: ["ignore", "inherit", "inherit"],
  shell,
});
if (result.error) fail(`could not run npm: ${result.error.message}`);
process.exit(result.status ?? 1);
