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
    export const StyleSheet = { create: (s) => s, absoluteFill: {}, absoluteFillObject: {} };
    export const useColorScheme = () => 'light';
    export const Linking = { openURL: async () => true, openSettings: async () => {}, canOpenURL: async () => true };
    export const Share = { share: async () => ({ action: 'sharedAction' }) };
    export const AppState = { currentState: 'active', addEventListener: () => ({ remove: () => {} }) };
    export const AccessibilityInfo = {
      isReduceMotionEnabled: async () => false,
      addEventListener: () => ({ remove: () => {} }),
    };
    export const UIManager = { setLayoutAnimationEnabledExperimental: () => {} };
    export const LayoutAnimation = {
      configureNext: () => {},
      Presets: { easeInEaseOut: {} },
    };
    export const View = (p) => React.createElement('div', p, p.children);
    export const ScrollView = (p) => React.createElement('div', p, p.children);
    export const FlatList = (p) =>
      React.createElement(
        'div',
        null,
        p.ListHeaderComponent || null,
        Array.isArray(p.data) ? p.data.map((item, idx) => p.renderItem({ item, index: idx })) : null,
        p.ListFooterComponent || null
      );
    export const KeyboardAvoidingView = (p) => React.createElement('div', p, p.children);
    export const Modal = (p) => p.visible ? React.createElement('div', { 'data-modal': 'true' }, p.children) : null;
    export const Text = (p) => React.createElement('span', p, p.children);
    export const TouchableOpacity = (p) => React.createElement('button', p, p.children);
    export const Pressable = (p) => React.createElement('button', p, p.children);
    export const ActivityIndicator = () => React.createElement('span', { 'data-loading': 'true' });
    export const TextInput = (p) => React.createElement('input', p);
    export const Switch = (p) => React.createElement('input', { type: 'checkbox', checked: Boolean(p.value) });
    export const RefreshControl = (p) => React.createElement('div', p);
    export const Alert = { alert: () => {} };
    class AnimVal {
      constructor(v) { this.val = v; }
      setValue(v) { this.val = v; }
    }
    export const Animated = {
      Value: AnimVal,
      View: (p) => React.createElement('div', p, p.children),
      timing: () => ({ start: (cb) => cb?.({ finished: true }) }),
      spring: () => ({ start: (cb) => cb?.({ finished: true }) }),
      parallel: () => ({ start: (cb) => cb?.({ finished: true }) }),
      sequence: () => ({ start: (cb) => cb?.({ finished: true }) }),
      loop: () => ({ start: () => {}, stop: () => {} }),
    };
    export const Easing = { inOut: (f) => f, ease: (t) => t };
  `,
  'react-native-safe-area-context': `
    import React from 'react';
    export const SafeAreaProvider = (p) => React.createElement(React.Fragment, null, p.children);
    export const SafeAreaView = (p) => React.createElement('div', p, p.children);
    export const useSafeAreaInsets = () => ({ top: 24, bottom: 16, left: 0, right: 0 });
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
  'react-native-svg': `
    import React from 'react';
    const Svg = (p) => React.createElement('svg', p, p.children);
    export default Svg;
    export const Path = (p) => React.createElement('path', p, p.children);
    export const Rect = (p) => React.createElement('rect', p, p.children);
    export const Circle = (p) => React.createElement('circle', p, p.children);
    export const Line = (p) => React.createElement('line', p, p.children);
    export const Polyline = (p) => React.createElement('polyline', p, p.children);
    export const Polygon = (p) => React.createElement('polygon', p, p.children);
    export const G = (p) => React.createElement('g', p, p.children);
  `,
  'expo-router': `
    import React from 'react';
    export const Redirect = ({ href }) =>
      React.createElement('div', { 'data-redirect': typeof href === 'string' ? href : JSON.stringify(href) });
    export const router = { push: () => {}, replace: () => {}, back: () => {} };
    export const useRouter = () => router;
    export const useLocalSearchParams = () => ({});
    export const useFocusEffect = () => {};
    export const useSegments = () => ['shared', 'farmers'];
    export const usePathname = () => '/shared/farmers';
    export const Stack = Object.assign(
      (p) => React.createElement('div', { 'data-stack': 'true' }, p.children),
      { Screen: () => null }
    );
  `,
  '@react-native-async-storage/async-storage': `
    const store = new Map();
    export default {
      getItem: async (k) => (store.has(k) ? store.get(k) : null),
      setItem: async (k, v) => { store.set(k, String(v)); },
      removeItem: async (k) => { store.delete(k); },
    };
  `,
  'react-native-maps': `
    import React from 'react';
    const MapView = (p) => React.createElement('div', { 'data-map': 'true', 'data-map-type': p.mapType || 'standard' }, p.children);
    export default MapView;
    export const Marker = (p) => React.createElement('div', { 'data-marker': p.title || 'pin' }, p.children);
    export const Polyline = () => React.createElement('div', { 'data-polyline': 'true' });
    export const Circle = () => React.createElement('div', { 'data-circle': 'true' });
    export const UrlTile = () => React.createElement('div', { 'data-tile': 'true' });
  `,
  '@react-native-community/netinfo': `
    export default {
      addEventListener: () => () => {},
    };
  `,
  'expo-location': `
    export const Accuracy = { High: 4, Balanced: 3 };
    export const requestForegroundPermissionsAsync = async () => ({ status: 'granted' });
    export const getForegroundPermissionsAsync = async () => ({ status: 'granted' });
    export const requestBackgroundPermissionsAsync = async () => ({ status: 'denied' });
    export const hasStartedLocationUpdatesAsync = async () => false;
    export const stopLocationUpdatesAsync = async () => {};
    export const startLocationUpdatesAsync = async () => {};
    export const getCurrentPositionAsync = async () => ({
      coords: { latitude: 9.032, longitude: 38.746, accuracy: 12 },
      timestamp: Date.now(),
    });
    export const watchPositionAsync = async () => ({ remove: () => {} });
  `,
  'expo-task-manager': `
    export const isTaskDefined = () => true;
    export const defineTask = () => {};
  `,
  'expo-image-picker': `
    export const requestMediaLibraryPermissionsAsync = async () => ({ granted: true });
    export const requestCameraPermissionsAsync = async () => ({ granted: true });
    export const launchImageLibraryAsync = async () => ({ canceled: true, assets: [] });
    export const launchCameraAsync = async () => ({ canceled: true, assets: [] });
  `,
  'expo-web-browser': `
    export const maybeCompleteAuthSession = () => {};
    export const openBrowserAsync = async () => ({ type: 'cancel' });
    export const openAuthSessionAsync = async () => ({ type: 'cancel' });
    export const dismissBrowser = async () => {};
  `,
  'expo-crypto': `
    export const randomUUID = () => '00000000-0000-4000-8000-000000000000';
    export const getRandomBytesAsync = async (n) => new Uint8Array(n);
  `,
  'expo-linking': `
    export const createURL = (path = '') => 'agrimarket:///' + String(path).replace(/^\\/+/, '');
    export const openURL = async () => {};
    export const canOpenURL = async () => true;
    export const addEventListener = () => ({ remove: () => {} });
    export const getInitialURL = async () => null;
  `,
  'expo-auth-session/providers/google': `
    export const useIdTokenAuthRequest = () => [null, null, async () => ({ type: 'cancel' })];
  `,
  'socket.io-client': `
    let lastSocket = null;
    export function __getLastMockSocket() { return lastSocket; }
    export function io(url, opts) {
      const listeners = new Map();
      const ioListeners = new Map();
      const emitted = [];
      const sock = {
        url,
        auth: opts?.auth ? { ...opts.auth } : {},
        connected: true,
        emitted,
        io: {
          on(ev, fn) {
            if (!ioListeners.has(ev)) ioListeners.set(ev, new Set());
            ioListeners.get(ev).add(fn);
          },
        },
        on(ev, fn) {
          if (!listeners.has(ev)) listeners.set(ev, new Set());
          listeners.get(ev).add(fn);
        },
        once(ev, fn) {
          const wrap = (...args) => {
            sock.off(ev, wrap);
            fn(...args);
          };
          sock.on(ev, wrap);
        },
        off(ev, fn) {
          listeners.get(ev)?.delete(fn);
        },
        removeAllListeners() {
          listeners.clear();
          ioListeners.clear();
        },
        connect() {
          sock.connected = true;
        },
        disconnect() {
          sock.connected = false;
        },
        emit(ev, payload, cb) {
          emitted.push({ ev, payload });
          if (typeof cb === 'function') cb({ ok: true });
        },
        async trigger(ev, arg) {
          for (const fn of Array.from(listeners.get(ev) || [])) {
            await fn(arg);
          }
        },
      };
      lastSocket = sock;
      return sock;
    }
  `,
};

const MOCK_URLS = new Map(
  Object.keys(MOCK_MODULES).map((name) => [
    name,
    pathToFileURL(path.join(MOCK_DIR, `${name.replaceAll('/', '__')}.mjs`)).href,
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
