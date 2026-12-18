// https://docs.expo.dev/guides/using-eslint/
const { defineConfig } = require('eslint/config');
const expoConfig = require('eslint-config-expo/flat');

module.exports = defineConfig([
  expoConfig,
  {
    ignores: ['dist/*'],
  },
  {
    rules: {
      // Data is fetched in useEffect across every screen (standard RN pattern);
      // the set-state-in-effect rule produces false positives for async loaders.
      'react-hooks/set-state-in-effect': 'off',
      // Event handlers legitimately use Date.now()/Math.random() for IDs.
      'react-hooks/purity': 'off',
    },
  },
]);
