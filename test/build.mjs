import * as esbuild from "esbuild";
import { readdirSync } from "node:fs";

const files = readdirSync("test").filter((f) => f.endsWith(".test.ts"));
if (!files.length) {
  console.error("No test files found");
  process.exit(1);
}

await esbuild.build({
  entryPoints: files.map((f) => `test/${f}`),
  bundle: true,
  platform: "node",
  format: "esm",
  target: "node18",
  outdir: "dist-test",
  external: ["jsdom"],
  logLevel: "warning",
});

console.log(`Built ${files.length} test file(s) to dist-test/`);
