// The app imports the same color engine and wording as the website, straight from the repo:
//   ../engine/color.mjs, ../site/lib/{ids,words,schemes,names,index-client}.js
// So Metro watches the repo root, and resolves packages only from this folder's node_modules.
const { getDefaultConfig } = require("expo/metro-config");
const path = require("path");

const root = path.resolve(__dirname, "..");
const config = getDefaultConfig(__dirname);

config.watchFolders = [root];
config.resolver.nodeModulesPaths = [path.resolve(__dirname, "node_modules")];
if (!config.resolver.sourceExts.includes("mjs")) config.resolver.sourceExts.push("mjs");

// Keep the rest of the repo's heavy folders out of the file map.
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const sep = "[\\\\/]";
const skip = ["node_modules", "site/node_modules", "site/.next", "site/shots", "test-photos", "mockup", "web", "docs", "data", "mobile/dist", "mobile/shots"];
const block = skip.map((p) => new RegExp("^" + esc(root) + sep + p.split("/").map(esc).join(sep) + sep + ".*"));
const prev = config.resolver.blockList;
config.resolver.blockList = [...(Array.isArray(prev) ? prev : prev ? [prev] : []), ...block];

module.exports = config;
