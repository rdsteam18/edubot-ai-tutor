import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";

const rootDir = path.resolve(import.meta.dirname, "..");
const files = fs.readdirSync(rootDir).filter(f => f.endsWith(".js")).sort();

if (files.length === 0) {
    console.error(`No JavaScript files found in ${rootDir}`);
    process.exit(1);
}

for (const file of files) {
    new vm.Script(fs.readFileSync(path.join(rootDir, file), "utf8"), { filename: file });
}
console.log(`All ${files.length} root JavaScript files passed syntax validation.`);
