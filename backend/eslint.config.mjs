import tsPlugin from '@typescript-eslint/eslint-plugin';
import tsParser from '@typescript-eslint/parser';

export default [
  {
    ignores: ['dist/**', 'node_modules/**', 'vitest.config.*'],
  },
  ...tsPlugin.configs['flat/recommended-type-checked'].map(config => ({
    ...config,
    files: ['src/**/*.ts'],
    ignores: ['**/*.test.ts', 'src/__tests__/**'],
  })),
  // Tests use partial SDK doubles and are outside the production TypeScript project.
  ...tsPlugin.configs['flat/recommended'].map(config => ({
    ...config,
    files: ['**/*.test.ts', 'src/__tests__/**/*.ts'],
  })),
  {
    files: ['**/*.test.ts', 'src/__tests__/**/*.ts'],
    rules: { '@typescript-eslint/no-explicit-any': 'warn' },
  },
  {
    files: ['src/**/*.ts'],
    ignores: ['**/*.test.ts', 'src/__tests__/**'],
    languageOptions: {
      parser: tsParser,
      parserOptions: {
        project: './tsconfig.eslint.json',
        tsconfigRootDir: import.meta.dirname,
      },
    },
    rules: {
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_' }],
      '@typescript-eslint/explicit-function-return-type': 'off',
      '@typescript-eslint/no-explicit-any': 'warn',
      'no-console': ['warn', { allow: ['warn', 'error'] }],
    },
  },
];
