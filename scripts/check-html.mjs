import { readFileSync } from "node:fs";
import vm from "node:vm";

const html = readFileSync(new URL("../public/index.html", import.meta.url), "utf8");
const scripts = [...html.matchAll(/<script>([\\s\\S]*?)<\\/script>/g)];
if (scripts.length === 0) throw new Error("Aucun script JavaScript trouvé dans public/index.html");
for (let i = 0; i < scripts.length; i++) {
  new vm.Script(scripts[i][1], { filename: "public/index.html#script-" + (i + 1) });
}
console.log("HTML inline JavaScript syntax OK (" + scripts.length + " scripts)");
