const { execFileSync } = require("node:child_process");
const fs = require("node:fs");
const { createHash } = require("node:crypto");
const git = (...args) =>
  execFileSync("git", args, { maxBuffer: 64 * 1024 * 1024 });
const trusted = new Set([
  "ee930dd6d1cd980c6faea4df28ca626703cd50a48f9b46583e98d5aebb3f1abc",
  "401ef2a9be0cada3ec46200d235e2a31dcc880b78d54edac42288626fabf1160",
  "1b3d33780fd951f6cf547adfc4de0b6692bd1397492ae6053f5e90ca3d618220",
  "756d73693373122a9e0b38e35f6d7d42ee2ad8d2c373fb94919b7a6da01370a9",
  "d63de74ee5ad92cd506c8dd0f795e84bd084aea8eef90173b5d2464096c5fa4a",
  "e3a28eade21a900c7155a247757f4b2834c07bb7ef07ad7efa55cebaac1e8f5e",
]);
const commercial = new Set((process.env.LICENSED_FONT_SHA256 || "").split(","));
function check(name, buf, build) {
  const hash = createHash("sha256").update(buf).digest("hex");
  const isFont =
    /\.(woff2?|ttf|otf|ttc|eot)$/i.test(name) ||
    ["wOFF", "wOF2", "OTTO", "ttcf", "\x00\x01\x00\x00"].includes(
      buf.subarray(0, 4).toString("latin1"),
    );
  if (
    isFont &&
    !trusted.has(hash) &&
    !(build && buf.subarray(0, 4).toString() === "wOF2" && commercial.has(hash))
  )
    throw Error("Unapproved font: " + name);
  if (
    /headingnowtrial/i.test(name) ||
    buf.includes(Buffer.from("HeadingNowTrial", "utf16le")) ||
    buf.includes(Buffer.from("HeadingNowTrial", "utf16le").swap16()) ||
    /data:font\/[^;]+;base64,/i.test(buf.toString("latin1"))
  )
    throw Error("Possible embedded trial font: " + name);
}
if (fs.existsSync(".git")) {
  for (const name of git("ls-files", "-z")
    .toString()
    .split("\0")
    .filter(Boolean))
    check(name, git("show", ":" + name), false);
}
if (process.argv.includes("--dist")) {
  for (const name of fs.readdirSync("dist", { recursive: true })) {
    const path = "dist/" + name;
    if (fs.statSync(path).isFile()) check(path, fs.readFileSync(path), true);
  }
}
