// The strict lint of the ordering batch (D401): typescript-eslint's strictTypeChecked and stylisticTypeChecked with
// type information from each folder's tsconfig.json (which extends tsconfig.ordering.json), plus eslint-plugin-svelte's
// recommended rules. It lints ORDERING_PATHS only: the rest of the repo keeps its own conventions, unlinted.
// `npm run lint` (tools/lint/main.ts) runs it over ORDERING_PATHS with no warnings allowed, then the strict tsc.
import js from '@eslint/js';
import { defineConfig, globalIgnores } from 'eslint/config';
import svelte from 'eslint-plugin-svelte';
import globals from 'globals';
import tseslint from 'typescript-eslint';
import svelteConfig from './apps/show/svelte.config.js';

/**
 * The batch's folders and files, relative to the repo. A new ordering folder or file goes here, and nowhere else: the
 * lint, the strict type check and their scope all follow this list. A folder needs a tsconfig.json extending
 * tsconfig.ordering.json (typed lint rules and the strict tsc read it).
 */
export const ORDERING_PATHS = [
  'packages/comandes',
  'tools/comandes-mock',
  'tools/comandes-sync',
  'tools/lint',
  'apps/cloud/src/ordering',
  'apps/player/ordering',
  'apps/admin/ordering',
  'eslint.config.js',
];

const isFile = (entry) => /\.(js|ts|svelte)$/.test(entry);
const filesUnder = (entry, pattern) => (isFile(entry) ? [entry] : [`${entry}/**/${pattern}`]);
const scope = (pattern, paths = ORDERING_PATHS) => paths.flatMap((entry) => filesUnder(entry, pattern));

/** Code that runs in Node: the mock, the lint runner, this file, and the client's tests. */
const NODE_FILES = [
  ...scope('*.{js,ts}', ['tools/comandes-mock', 'tools/comandes-sync', 'tools/lint', 'eslint.config.js']),
  'packages/comandes/**/*.test.ts',
];
/** Code that runs in browsers: the player's and Admin's ordering screens, and the client (also in Workers and Node). */
const WEB_FILES = scope('*.{js,ts,svelte}', ['apps/player/ordering', 'apps/admin/ordering', 'packages/comandes']);

export default defineConfig(
  // Outside the batch: never linted, and never walked (data/ and legacy/ are large).
  globalIgnores(['**/node_modules/', 'data/', 'legacy/', 'temp/', '**/dist/', '**/.venv/']),
  {
    name: 'ordering/linter-options',
    linterOptions: { reportUnusedDisableDirectives: 'error', reportUnusedInlineConfigs: 'error' },
  },
  {
    name: 'ordering/strict',
    files: scope('*.{js,ts,svelte}'),
    extends: [
      js.configs.recommended,
      tseslint.configs.strictTypeChecked,
      tseslint.configs.stylisticTypeChecked,
      svelte.configs.recommended,
    ],
    languageOptions: {
      ecmaVersion: 'latest',
      sourceType: 'module',
      parserOptions: {
        projectService: true,
        tsconfigRootDir: import.meta.dirname,
        extraFileExtensions: ['.svelte'],
      },
    },
    rules: {
      // No casts: types come from Zod parses at the boundaries (`as const` stays allowed).
      '@typescript-eslint/consistent-type-assertions': ['error', { assertionStyle: 'never' }],
      // Every switch over a union names every member; a `default` doesn't stand in for them.
      '@typescript-eslint/switch-exhaustiveness-check': [
        'error',
        { considerDefaultExhaustiveForUnions: false, requireDefaultForNonUnion: true },
      ],
      // Conditions are booleans: `x !== null`, `s !== ''`, `n > 0`, never a bare string or number.
      '@typescript-eslint/strict-boolean-expressions': [
        'error',
        { allowString: false, allowNumber: false, allowNullableObject: true },
      ],
      '@typescript-eslint/explicit-module-boundary-types': 'error',
      // `_name` marks a binding left out on purpose (a rest sibling, an unused parameter).
      '@typescript-eslint/no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_', ignoreRestSiblings: true },
      ],
      '@typescript-eslint/consistent-type-imports': ['error', { fixStyle: 'inline-type-imports' }],
      '@typescript-eslint/no-import-type-side-effects': 'error',
      '@typescript-eslint/require-array-sort-compare': 'error',
      '@typescript-eslint/prefer-readonly': 'error',
      // node:test's test(), describe() and hooks return promises the runner awaits.
      '@typescript-eslint/no-floating-promises': [
        'error',
        { allowForKnownSafeCalls: [{ from: 'package', package: 'node:test', name: ['test', 'it', 'describe', 'suite', 'before', 'after', 'beforeEach', 'afterEach'] }] },
      ],
      eqeqeq: ['error', 'always'],
      'no-restricted-imports': [
        'error',
        { paths: [{ name: 'svelte/store', message: 'Svelte 5 runes only ($state, $derived, $effect): no stores.' }] },
      ],
    },
  },
  {
    // Svelte components and runes modules (`*.svelte.ts`): svelte-eslint-parser, with TypeScript's parser inside.
    name: 'ordering/svelte-parser',
    files: [...scope('*.svelte'), ...scope('*.svelte.ts')],
    languageOptions: {
      parserOptions: { parser: tseslint.parser, svelteConfig },
    },
  },
  {
    name: 'ordering/svelte',
    files: scope('*.svelte'),
    rules: {
      // TypeScript checks names (svelte-check); ESLint's own check doesn't know types.
      'no-undef': 'off',
      'svelte/block-lang': ['error', { enforceScriptPresent: false, script: ['ts'], style: null }],
      'svelte/button-has-type': 'error',
      'svelte/require-each-key': 'error',
      'svelte/no-target-blank': 'error',
    },
  },
  {
    name: 'ordering/web',
    files: WEB_FILES,
    ignores: ['packages/comandes/**/*.test.ts'],
    languageOptions: { globals: globals.browser },
    rules: {
      // zod/mini keeps the player's bundle small (packages/comandes/README.md › Zod).
      'no-restricted-imports': [
        'error',
        {
          paths: [
            { name: 'svelte/store', message: 'Svelte 5 runes only ($state, $derived, $effect): no stores.' },
            { name: 'zod', message: "Use 'zod/mini': it's about 18 KB (gzip) smaller in the player." },
          ],
          patterns: [{ group: ['node:*'], message: 'Browser code: no Node modules.' }],
        },
      ],
    },
  },
  {
    name: 'ordering/client-runs-everywhere',
    files: ['packages/comandes/**/*.ts'],
    ignores: ['packages/comandes/**/*.test.ts'],
    rules: {
      // The client runs in browsers, Workers and Node: web-platform APIs only.
      'no-restricted-globals': [
        'error',
        ...['window', 'document', 'navigator', 'localStorage', 'sessionStorage', 'location', 'process', 'Buffer'].map(
          (name) => ({ name, message: 'packages/comandes runs in browsers, Workers and Node: web-platform APIs only.' }),
        ),
      ],
    },
  },
  {
    name: 'ordering/node',
    files: NODE_FILES,
    languageOptions: { globals: globals.node },
  },
  {
    name: 'ordering/plain-js',
    files: scope('*.js'),
    extends: [tseslint.configs.disableTypeChecked],
  },
);
