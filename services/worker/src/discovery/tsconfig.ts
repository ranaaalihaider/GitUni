import fs from "node:fs";
import path from "node:path";
import { builtinModules } from "node:module";
import ts from "typescript";

export interface ParsedTsConfig {
  readonly dir: string;
  readonly baseUrl: string;
  readonly explicitBaseUrl?: boolean;
  readonly paths: Readonly<Record<string, readonly string[]>>;
  readonly strict: boolean;
  readonly warnings: readonly string[];
}

export interface ModuleResolution {
  readonly kind: "internal" | "external" | "builtin" | "unresolved";
  readonly targetPath: string | null;
  readonly packageName: string | null;
}

const NODE_BUILTINS = new Set<string>([
  ...builtinModules,
  ...builtinModules.map((m) => `node:${m}`),
]);

const TRY_EXTENSIONS = [".ts", ".tsx", ".js", ".jsx", ".mjs", "/index.ts", "/index.tsx", "/index.js", "/index.jsx", "/index.mjs"];

function readJsonFile(absPath: string): Record<string, unknown> | null {
  try {
    const raw = fs.readFileSync(absPath, "utf8");
    const parsed = ts.parseConfigFileTextToJson(absPath, raw);
    return (parsed.config as Record<string, unknown>) ?? null;
  } catch {
    return null;
  }
}

function configBase(dir: string, opts: Record<string, unknown>, base: ParsedTsConfig): string {
  if (typeof opts.baseUrl === "string") return path.posix.join(dir, opts.baseUrl);
  if (base.explicitBaseUrl || (!opts.paths && Object.keys(base.paths).length)) return base.baseUrl;
  return dir;
}

export function loadTsConfig(repoRoot: string, relConfigPath: string, depth = 0): ParsedTsConfig {
  const dir = path.posix.dirname(relConfigPath) === "." ? "" : path.posix.dirname(relConfigPath);
  const abs = path.join(repoRoot, relConfigPath);
  const json = readJsonFile(abs);
  const warnings: string[] = [];
  if (!json || depth > 5) {
    return { dir, baseUrl: dir, paths: {}, strict: false, warnings };
  }
  let base: ParsedTsConfig = { dir, baseUrl: dir, paths: {}, strict: false, warnings: [] };
  const extField = typeof json.extends === "string" ? json.extends : null;
  if (extField) {
    if (extField.startsWith(".")) {
      const parentRel = path.posix.normalize(path.posix.join(dir, extField.endsWith(".json") ? extField : `${extField}.json`));
      if (!parentRel.startsWith("../") && fs.existsSync(path.join(repoRoot, parentRel))) {
        base = loadTsConfig(repoRoot, parentRel, depth + 1);
      }
    } else {
      warnings.push(`TSCONFIG_EXTENDS_EXTERNAL:${extField}`);
    }
  }
  const opts = (json.compilerOptions as Record<string, unknown> | undefined) ?? {};
  const explicitBaseUrl = typeof opts.baseUrl === "string" || base.explicitBaseUrl === true;
  // Without baseUrl, paths are relative to the config that declares them.
  const rawBaseUrl = configBase(dir, opts, base);
  const rawPaths = (opts.paths as Record<string, string[]> | undefined) ?? {};
  const strict = typeof opts.strict === "boolean" ? opts.strict : base.strict;
  return {
    dir,
    baseUrl: rawBaseUrl === "." ? "" : rawBaseUrl,
    explicitBaseUrl,
    paths: opts.paths ? rawPaths : base.paths,
    strict,
    warnings: [...base.warnings, ...warnings],
  };
}

function tryResolveInSet(candidate: string, fileSet: ReadonlySet<string>): string | null {
  const norm = path.posix.normalize(candidate).replace(/^\.\//, "");
  // TypeScript extension substitution for emitted JS specifiers.
  if (/\.jsx?$/.test(norm)) {
    for (const ext of [".ts", ".tsx", ".js", ".jsx"]) {
      const source = norm.replace(/\.jsx?$/, ext);
      if (fileSet.has(source)) return source;
    }
  }
  if (fileSet.has(norm)) return norm;
  for (const ext of TRY_EXTENSIONS) {
    const withExt = `${norm}${ext}`;
    if (fileSet.has(withExt)) return withExt;
  }
  return null;
}

function matchPathAlias(
  specifier: string,
  config: ParsedTsConfig,
  fileSet: ReadonlySet<string>
): string | null {
  const patterns = Object.entries(config.paths).sort(([a], [b]) =>
    (b === specifier ? Infinity : b.indexOf("*")) - (a === specifier ? Infinity : a.indexOf("*")));
  for (const [pattern, targets] of patterns) {
    const starIdx = pattern.indexOf("*");
    let wildcard = "";
    let matched = false;
    if (starIdx === -1) {
      matched = specifier === pattern;
    } else {
      const prefix = pattern.slice(0, starIdx);
      const suffix = pattern.slice(starIdx + 1);
      if (specifier.startsWith(prefix) && specifier.endsWith(suffix)) {
        matched = true;
        wildcard = specifier.slice(prefix.length, specifier.length - suffix.length);
      }
    }
    if (!matched) continue;
    if (!Array.isArray(targets)) continue;
    for (const target of targets) {
      if (typeof target !== "string") continue;
      const replaced = target.replace("*", wildcard);
      const joined = config.baseUrl ? path.posix.join(config.baseUrl, replaced) : replaced;
      const hit = tryResolveInSet(joined, fileSet);
      if (hit) return hit;
    }
  }
  return null;
}

export function extractExternalPackageName(specifier: string): string {
  if (specifier.startsWith("@")) {
    const parts = specifier.split("/");
    return parts.length >= 2 ? `${parts[0]}/${parts[1]}` : specifier;
  }
  return specifier.split("/")[0] ?? specifier;
}

export function findOwningTsConfig(
  relFilePath: string,
  tsConfigs: readonly ParsedTsConfig[]
): ParsedTsConfig | null {
  let best: ParsedTsConfig | null = null;
  for (const cfg of tsConfigs) {
    const matches = cfg.dir === "" || relFilePath === cfg.dir || relFilePath.startsWith(`${cfg.dir}/`);
    if (matches && (!best || cfg.dir.length > best.dir.length)) {
      best = cfg;
    }
  }
  return best;
}

export function resolveImportSpecifier(ctx: {
  readonly fromFile: string;
  readonly specifier: string;
  readonly fileSet: ReadonlySet<string>;
  readonly tsConfigs: readonly ParsedTsConfig[];
  readonly workspaceEntries: ReadonlyMap<string, string>;
}): ModuleResolution {
  const spec = ctx.specifier.trim();
  if (NODE_BUILTINS.has(spec) || spec.startsWith("node:")) {
    return { kind: "builtin", targetPath: null, packageName: spec.replace(/^node:/, "") };
  }
  if (spec.startsWith(".")) {
    const fromDir = path.posix.dirname(ctx.fromFile);
    const joined = fromDir === "." ? spec : path.posix.join(fromDir, spec);
    const hit = tryResolveInSet(joined, ctx.fileSet);
    return hit
      ? { kind: "internal", targetPath: hit, packageName: null }
      : { kind: "unresolved", targetPath: null, packageName: null };
  }
  const owningCfg = findOwningTsConfig(ctx.fromFile, ctx.tsConfigs);
  if (owningCfg) {
    const aliasHit = matchPathAlias(spec, owningCfg, ctx.fileSet);
    if (aliasHit) return { kind: "internal", targetPath: aliasHit, packageName: null };
    if (owningCfg.explicitBaseUrl) {
      const hit = tryResolveInSet(path.posix.join(owningCfg.baseUrl, spec), ctx.fileSet);
      if (hit) return { kind: "internal", targetPath: hit, packageName: null };
    }
    if (Object.keys(owningCfg.paths).some((p) => spec.startsWith(p.split("*")[0] ?? "\0") && p.startsWith("@/"))) {
      return { kind: "unresolved", targetPath: null, packageName: null };
    }
  }
  const pkgName = extractExternalPackageName(spec);
  const wsEntry = ctx.workspaceEntries.get(pkgName);
  if (wsEntry) {
    const sub = spec === pkgName ? wsEntry : path.posix.join(path.posix.dirname(wsEntry), spec.slice(pkgName.length + 1));
    const hit = tryResolveInSet(sub, ctx.fileSet);
    if (hit) return { kind: "internal", targetPath: hit, packageName: null };
  }
  return { kind: "external", targetPath: null, packageName: pkgName };
}
