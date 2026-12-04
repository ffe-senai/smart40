// Empacota os Web Components do ui-kit (dist/ui-kit/elements.js) com o React dentro, depois do tsc.
// Com "showcase", copia o bundle e a página de demonstração para docs/ui-kit (GitHub Pages).
import { build } from "esbuild";
import { copyFile, mkdir } from "node:fs/promises";

if (process.argv[2] === "showcase") {
  await mkdir("docs/ui-kit", { recursive: true });
  await copyFile("dist/ui-kit/elements.js", "docs/ui-kit/elements.js");
  await copyFile("examples/ui-kit.html", "docs/ui-kit/index.html");
  console.log("docs/ui-kit pronto");
} else {
  const result = await build({
    entryPoints: ["src/ui-kit/elements.ts"],
    outfile: "dist/ui-kit/elements.js",
    bundle: true,
    format: "esm",
    target: "es2022",
    minify: true,
    sourcemap: true,
    jsx: "automatic",
    define: { "process.env.NODE_ENV": '"production"' },
    legalComments: "linked",
    metafile: true,
  });
  const bytes = Object.values(result.metafile.outputs).find((o) => o.entryPoint)?.bytes ?? 0;
  console.log(`dist/ui-kit/elements.js: ${(bytes / 1024).toFixed(0)} KB (com React)`);
}
