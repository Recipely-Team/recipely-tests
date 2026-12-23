// @ts-check
import js from '@eslint/js';
import playwright from 'eslint-plugin-playwright';
import tseslint from 'typescript-eslint';

/**
 * Lint: typescript-eslint's recommended rules and Playwright's own plugin (missing awaits,
 * focused or skipped tests left behind, waits on fixed timeouts) for the specs.
 */
export default tseslint.config(
  { ignores: ['node_modules/**', 'playwright-report/**', 'test-results/**', 'artifacts/**', 'maestro/**'] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ['tests/**/*.ts'],
    ...playwright.configs['flat/recommended'],
  },
  {
    files: ['tests/**/*.ts'],
    rules: {
      // Live specs skip themselves without their env flag and branch on what the server answers:
      // that is the design (gated specs), not a forgotten `.skip`.
      'playwright/no-skipped-test': 'off',
      'playwright/no-conditional-in-test': 'off',
      'playwright/no-conditional-expect': 'off',
      // Existing waits on live pages; changing them changes timing against real servers, so they
      // stay visible as warnings and are fixed one spec at a time.
      'playwright/no-networkidle': 'warn',
      'playwright/prefer-web-first-assertions': 'warn',
    },
  },
  {
    rules: {
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_' }],
      eqeqeq: 'error',
      // The reporters strip ANSI colour codes, which start with the ESC control character.
      'no-control-regex': 'off',
    },
    linterOptions: { reportUnusedDisableDirectives: 'off' },
  },
);
