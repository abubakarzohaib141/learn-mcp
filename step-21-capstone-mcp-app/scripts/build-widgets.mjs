import { mkdir, readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const directory = new URL("../", import.meta.url);
const css = await readFile(new URL("widgets/style.css", directory), "utf8");
const views = { orders: "Orders table", sales: "Sales chart", orderForm: "Order entry form", report: "Report status", dashboard: "Sales dashboard", inventory: "Inventory dashboard" };
const { outputFiles } = await build({
  absWorkingDir: fileURLToPath(directory),
  entryPoints: ["widgets/index.tsx"],
  bundle: true,
  minify: true,
  legalComments: "inline",
  target: "es2022",
  jsx: "automatic",
  write: false,
  format: "iife",
  define: { "process.env.NODE_ENV": '"production"' }
});
const js = outputFiles[0].text.replace(/<\/script/gi, "<\\/script");
const templates = Object.fromEntries(Object.entries(views).map(([view, title]) => {
  const head = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title}</title><style>`;
  const body = `</style></head><body><div id="root" data-view="${view}"></div><script>`;
  const bytes = Buffer.byteLength(head + css + body + js + "</script></body></html>");
  console.log(`${title}: ${Math.ceil(bytes / 1024)} KiB uncompressed`);
  return [view, { head, body }];
}));
await mkdir(new URL("dist/", directory), { recursive: true });
const review = await readFile(new URL("skills/monthly-sales-review/SKILL.md", directory), "utf8");
await writeFile(new URL("dist/monthly-review.ts", directory), `export const monthlyReview = ${JSON.stringify(review)};\n`);
await writeFile(new URL("dist/widget-html.ts", directory),
  `const css = ${JSON.stringify(css)};\nconst js = ${JSON.stringify(js)};\n` +
  `const templates = ${JSON.stringify(templates)} as const;\n` +
  'export function widgetHtml(view: keyof typeof templates) {\n' +
  '  const { head, body } = templates[view];\n' +
  '  return head + css + body + js + "</script></body></html>";\n}\n');

