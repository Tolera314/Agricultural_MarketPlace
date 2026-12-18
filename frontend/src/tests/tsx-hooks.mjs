import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import ts from 'typescript';

const SRC_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

async function tryResolveTs(basePath) {
  const candidates = [
    basePath,
    `${basePath}.ts`,
    `${basePath}.tsx`,
    `${basePath}.mjs`,
    `${basePath}.js`,
    path.join(basePath, 'index.ts'),
    path.join(basePath, 'index.tsx'),
  ];
  for (const cand of candidates) {
    try {
      const stat = await fs.stat(cand);
      if (stat.isFile()) return cand;
    } catch {
      // Try next extension
    }
  }
  return null;
}

export async function resolve(specifier, context, nextResolve) {
  if (specifier.endsWith('.css')) {
    return { shortCircuit: true, url: 'data:text/javascript,export default {};' };
  }

  if (
    specifier === 'next/dynamic' ||
    specifier === 'next/link' ||
    specifier === 'next/image' ||
    specifier === 'next/navigation'
  ) {
    return nextResolve(`${specifier}.js`, context);
  }

  if (specifier.startsWith('@/')) {
    const abs = path.join(SRC_ROOT, specifier.slice(2));
    const found = await tryResolveTs(abs);
    if (found) {
      return { shortCircuit: true, url: pathToFileURL(found).href };
    }
  }

  if (specifier.startsWith('./') || specifier.startsWith('../')) {
    const parentPath = context.parentURL ? path.dirname(fileURLToPath(context.parentURL)) : SRC_ROOT;
    const abs = path.resolve(parentPath, specifier);
    const found = await tryResolveTs(abs);
    if (found) {
      return { shortCircuit: true, url: pathToFileURL(found).href };
    }
  }

  return nextResolve(specifier, context);
}

export async function load(url, context, nextLoad) {
  if (url.endsWith('.ts') || url.endsWith('.tsx')) {
    const filePath = fileURLToPath(url);
    const source = await fs.readFile(filePath, 'utf8');
    const out = ts.transpileModule(source, {
      fileName: filePath,
      compilerOptions: {
        module: ts.ModuleKind.ESNext,
        target: ts.ScriptTarget.ES2022,
        jsx: ts.JsxEmit.ReactJSX,
        esModuleInterop: true,
      },
    });
    return {
      shortCircuit: true,
      format: 'module',
      source: out.outputText,
    };
  }
  return nextLoad(url, context);
}
