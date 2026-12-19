const fs = require("fs");
const path = require("path");

if (process.platform !== "win32") {
  console.log("[patch-next-windows-standalone] non-Windows, skipped.");
  process.exit(0);
}

function patchFile(filePath, fsRef) {
  if (!fs.existsSync(filePath)) {
    return "missing";
  }

  const original = fs.readFileSync(filePath, "utf8");
  if (original.includes(`${fsRef}.realpath(tracedFilePath)`)) {
    return "already-patched";
  }

  const target = `await ${fsRef}.symlink(symlink, fileOutputPath);`;
  const replacement = [
    `const realPath = await ${fsRef}.realpath(tracedFilePath);`,
    `                        const realStats = await ${fsRef}.stat(realPath);`,
    "                        if (realStats.isDirectory()) {",
    `                            await ${fsRef}.cp(realPath, fileOutputPath, {`,
    "                                recursive: true",
    "                            });",
    "                        } else {",
    `                            await ${fsRef}.copyFile(realPath, fileOutputPath);`,
    "                        }",
  ].join("\n");

  if (!original.includes(target)) {
    throw new Error(`Cannot find Next standalone symlink code in ${filePath}`);
  }

  fs.writeFileSync(filePath, original.replace(target, replacement));
  return "patched";
}

const nextRoot = path.dirname(require.resolve("next/package.json"));
const results = [
  patchFile(path.join(nextRoot, "dist", "build", "utils.js"), "_fs.promises"),
  patchFile(path.join(nextRoot, "dist", "esm", "build", "utils.js"), "fs"),
];

console.log(`[patch-next-windows-standalone] ${results.join(", ")}`);
