import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const projectRoot = process.cwd();

function resolveAliasPath(specifier) {
  const suffix = specifier.slice(2);
  const base = path.join(projectRoot, suffix);
  const candidates = [
    base,
    `${base}.ts`,
    `${base}.tsx`,
    `${base}.js`,
    `${base}.mjs`,
    path.join(base, "index.ts"),
    path.join(base, "index.tsx"),
    path.join(base, "index.js"),
    path.join(base, "index.mjs")
  ];

  return candidates.find((candidate) => fs.existsSync(candidate));
}

function resolveWithExtensions(basePath) {
  const candidates = [
    basePath,
    `${basePath}.ts`,
    `${basePath}.tsx`,
    `${basePath}.js`,
    `${basePath}.mjs`,
    path.join(basePath, "index.ts"),
    path.join(basePath, "index.tsx"),
    path.join(basePath, "index.js"),
    path.join(basePath, "index.mjs")
  ];

  return candidates.find((candidate) => fs.existsSync(candidate));
}

export async function resolve(specifier, context, nextResolve) {
  if (specifier === "next/server") {
    return nextResolve("next/server.js", context);
  }

  if (specifier === "next/headers") {
    return nextResolve("next/headers.js", context);
  }

  if (specifier.startsWith("@/")) {
    const resolved = resolveAliasPath(specifier);
    if (!resolved) {
      throw new Error(`Unable to resolve alias: ${specifier}`);
    }

    return {
      url: pathToFileURL(resolved).href,
      shortCircuit: true
    };
  }

  if (
    (specifier.startsWith("./") || specifier.startsWith("../") || specifier.startsWith("/")) &&
    !path.extname(specifier)
  ) {
    const parentPath = context.parentURL ? fileURLToPath(context.parentURL) : path.join(projectRoot, "index.js");
    const basePath = specifier.startsWith("/")
      ? path.join(projectRoot, specifier.slice(1))
      : path.resolve(path.dirname(parentPath), specifier);
    const resolved = resolveWithExtensions(basePath);

    if (resolved) {
      return {
        url: pathToFileURL(resolved).href,
        shortCircuit: true
      };
    }
  }

  return nextResolve(specifier, context);
}
