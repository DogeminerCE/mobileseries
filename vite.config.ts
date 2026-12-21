import { comparison } from "./scripts/local-comparison";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";
import { existsSync } from "node:fs";
// Supply licensed webfonts outside source control before starting Vite.
export default defineConfig({
  plugins: [
    react(),
    {
      name: "local-font-comparison",
      apply: "serve",
      transformIndexHtml() {
        if (process.env.ROY_TRIAL === "1" && process.env.VITE_ROY_DEMO === "1")
          return [{ tag: "style", injectTo: "body", children: comparison() }];
      },
    },
    {
      name: "optional-competition-type",
      transformIndexHtml() {
        return ["Regular", "Italic"].flatMap((face) => {
          const file = "fonts/HeadingNowVariable-" + face + ".woff2";
          if (!existsSync("public/" + file)) return [];
          return [
            {
              tag: "style",
              children: `@font-face{font-family:HeadingNow;src:url("/${file}") format("woff2");font-weight:100 900;font-stretch:50% 200%;font-style:${face === "Italic" ? "italic" : "normal"};font-display:optional;ascent-override:93%;descent-override:23%;line-gap-override:0%}`,
            },
          ];
        });
      },
    },
  ],
  server: {
    fs: {
      deny: [
        ".env",
        ".env.*",
        "*.{crt,pem}",
        "**/.git/**",
        "**/.royale-runtime/**",
        "**/*Trial*.ttf",
      ],
    },
  },
  envDir: process.env.ROY_ENV_DIR || ".",
});
