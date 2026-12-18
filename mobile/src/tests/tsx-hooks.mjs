import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import ts from 'typescript';

const SRC_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const MOCK_DIR = path.join(SRC_ROOT, 'tests', '__virtual_mocks__');

const MOCK_MODULES = {
  'react-native': `
    import React from 'react';
    export const Platform = { OS: 'android' };
    export const StyleSheet = { create: (s) => s };
    export const View = (p) => React.createElement('div', p, p.children);
    export const Text = (p) => React.createElement('span', p, p.children);
    export const TouchableOpacity = (p) => React.createElement('button', p, p.children);
    export const Pressable = (p) => React.createElement('button', p, p.children);
    export const ActivityIndicator = () => React.createElement('span', { 'data-loading': 'true' });
    export const TextInput = (p) => React.createElement('input', p);
    export const Alert = { alert: () => {} };
  `,
  'expo-secure-store': `
    const store = new Map();
    export async function getItemAsync(k) { return store.has(k) ? store.get(k) : null; }
    export async function setItemAsync(k, v) { store.set(k, String(v)); }
    export async function deleteItemAsync(k) { store.delete(k); }
  `,
  'expo-image': `
    import React from 'react';
    export const Image = ({ source, ...rest }) =>
      React.createElement('img', { src: source?.uri || '', ...rest });
  `,
  '@expo/vector-icons': `
    import React from 'react';
    export const Ionicons = ({ name }) =>
      React.createElement('span', { 'data-icon': name });
  `,
  'expo-router': `
    import React from 'react';
    export const Redirect = ({ href }) =>
      React.createElement('div', { 'data-redirect': typeof href === 'string' ? href : JSON.stringify(href) });
    export const router = { push: () => {}, replace: () => {}, back: () => {} };
    export const useRouter = () => router;
    export const useLocalSearchParams = () => ({});
  `,
};

const MOCK_URLS = new Map(
  Object.keys(MOCK_MODULES).map((name) => [
    name,
    pathToFileURL(path.join(MOCK_DIR, `${name.replace('/', '__')}.mjs`)).href,
  ])
);

const URL_TO_MOCK = new Map(
  Array.from(MOCK_URLS.entries()).map(([name, url]) => [url, MOCK_MODULES[name]])
);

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
  if (MOCK_URLS.has(specifier)) {
    return { shortCircuit: true, url: MOCK_URLS.get(specifier) };
  }

  if (specifier.startsWith('./') || specifier.startsWith('../')) {
    const parentPath = context.parentURL
      ? path.dirname(fileURLToPath(context.parentURL))
      : SRC_ROOT;
    const abs = path.resolve(parentPath, specifier);
    const found = await tryResolveTs(abs);
    if (found) {
      return { shortCircuit: true, url: pathToFileURL(found).href };
    }
  }

  return nextResolve(specifier, context);
}

export async function load(url, context, nextLoad) {
  if (URL_TO_MOCK.has(url)) {
    return {
      shortCircuit: true,
      format: 'module',
      source: URL_TO_MOCK.get(url),
    };
  }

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
