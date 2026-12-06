module.exports = {
  moduleFileExtensions: ['js', 'json', 'ts'],
  rootDir: 'test',
  testRegex: '.*\\.e2e-spec\\.ts$',
  transform: {
    '^.+\\.[tj]sx?$': [
      'ts-jest',
      {
        tsconfig: {
          allowJs: true,
          module: 'CommonJS',
          moduleResolution: 'Node',
          target: 'ES2022',
        },
      },
    ],
  },
  // pnpm stores real package files under .pnpm. Transform the sanitizer and
  // its ESM parser dependencies so Jest 29 can load them in its CJS runtime.
  transformIgnorePatterns: [
    '<rootDir>/../../../node_modules/.pnpm/(?!(sanitize-html|htmlparser2|domhandler|domutils|dom-serializer|domelementtype|entities|parse-srcset|postcss-selector-parser)@)',
    'node_modules/(?!.pnpm|sanitize-html|htmlparser2|domhandler|domutils|dom-serializer|domelementtype|entities|parse-srcset|postcss-selector-parser)',
  ],
  testEnvironment: 'node',
  testTimeout: 30000,
};
