const path = require('path');

// npm may install expo-modules-core inside the expo package. Metro finds it
// there, but Jest only looks at the top level, so point Jest at expo's copy.
const expoModulesCore = require.resolve('expo-modules-core', {
  paths: [path.dirname(require.resolve('expo/package.json'))],
});

module.exports = {
  preset: 'jest-expo',
  moduleNameMapper: {
    '^expo-modules-core$': expoModulesCore,
  },
};
