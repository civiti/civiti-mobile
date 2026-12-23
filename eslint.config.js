// https://docs.expo.dev/guides/using-eslint/
const { defineConfig } = require('eslint/config');
const expoConfig = require('eslint-config-expo/flat');

module.exports = defineConfig([
  expoConfig,
  {
    ignores: ['dist/*'],
  },
  {
    // expo-router ships its own copy of React Navigation. These imports still
    // bundle, but read a different theme and navigation context.
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['@react-navigation/*'],
              message: 'Import from expo-router/react-navigation or expo-router/js-tabs.',
            },
          ],
        },
      ],
    },
  },
]);
