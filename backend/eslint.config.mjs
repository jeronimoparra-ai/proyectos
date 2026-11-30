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
  // Los tests también pasan por lint con información de tipos. Usan dobles
  // parciales del SDK, así que se mantienen las reglas de tipos activas y solo
  // se relajan a aviso las que dependen de los dobles (no del código de test).
  ...tsPlugin.configs['flat/recommended-type-checked'].map(config => ({
    ...config,
    files: ['**/*.test.ts', 'src/__tests__/**/*.ts'],
  })),
  {
    files: ['**/*.test.ts', 'src/__tests__/**/*.ts'],
    languageOptions: {
      parser: tsParser,
      parserOptions: {
        project: './tsconfig.eslint.json',
        tsconfigRootDir: import.meta.dirname,
      },
    },
    rules: {
      '@typescript-eslint/no-explicit-any': 'warn',
      // Los dobles de prueba devuelven `any` por diseño; con tipos reales esto
      // se convertiría en ruido sin valor de seguridad.
      '@typescript-eslint/no-unsafe-assignment': 'warn',
      '@typescript-eslint/no-unsafe-member-access': 'warn',
      '@typescript-eslint/no-unsafe-argument': 'warn',
      '@typescript-eslint/no-unsafe-call': 'warn',
      '@typescript-eslint/no-unsafe-return': 'warn',
      '@typescript-eslint/unbound-method': 'warn',
      // Los dobles imitan APIs asíncronas: la firma debe ser async aunque el
      // cuerpo no espere nada.
      '@typescript-eslint/require-await': 'warn',
    },
  },
  {
    files: ['src/**/*.ts'],
    ignores: ['**/*.test.ts', 'src/__tests__/**'],
    languageOptions: {
      parser: tsParser,
      parserOptions: {
        project: './tsconfig.json',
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
