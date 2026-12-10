import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";

const rootDir = path.resolve(import.meta.dirname, "..", "..");

for (const file of fs.readdirSync(rootDir).sort()) {
    if (!file.endsWith(".js")) continue;
    const code = fs.readFileSync(path.join(rootDir, file), "utf8");
    new vm.Script(code, { filename: file });
}
console.log("All root JavaScript files passed syntax validation.");
