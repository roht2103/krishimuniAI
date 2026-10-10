const path = require('path');

module.exports = {
  // Resolve the package directory explicitly; Jest 29 does not consistently
  // resolve this scoped package's package.json `main` field on Windows.
  preset: path.dirname(require.resolve('@react-native/jest-preset')),
};
