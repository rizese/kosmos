const { extractFile, listPackage } = require("@electron/asar");
const { posix: path } = require("node:path");
const ts = require("typescript");

// Resolve relative imports inside the shipped archive only. The checkout can
// contain files that electron-builder omitted from the installer.
function verifyArchive(archive) {
  const entries = new Set(listPackage(archive).map(name => name.slice(1)));
  const read = file => extractFile(archive, file).toString("utf8");
  const pending = new Set([JSON.parse(read("package.json")).main, "dist/desktop/preload.cjs"]);
  for (const file of pending) {
    const { importedFiles } = ts.preProcessFile(read(file), true, true);
    for (const { fileName } of importedFiles) {
      if (!fileName.startsWith(".")) continue;
      const base = path.join(path.dirname(file), fileName);
      const target = [base + ".js", base + ".json", base + "/index.js", base]
        .find(candidate => entries.has(candidate));
      if (!target) throw new Error(`${file} imports ${fileName}, missing from ${archive}`);
      if (!target.endsWith(".json")) pending.add(target);
    }
  }
}

module.exports = { verifyArchive };
if (require.main === module) verifyArchive(process.argv[2]);
