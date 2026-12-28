import js from '@eslint/js'
import globals from 'globals'
import reactHooks from 'eslint-plugin-react-hooks'
import reactRefresh from 'eslint-plugin-react-refresh'

export default [
  { ignores: ['dist'] },
  {
    files: ['**/*.{js,jsx}'],
    languageOptions: {
      ecmaVersion: 2020,
      globals: globals.browser,
      parserOptions: {
        ecmaVersion: 'latest',
        ecmaFeatures: { jsx: true },
        sourceType: 'module',
      },
    },
    plugins: {
      'react-hooks': reactHooks,
      'react-refresh': reactRefresh,
    },
    rules: {
      ...js.configs.recommended.rules,
      ...reactHooks.configs.recommended.rules,
      // no-unused-vars does not count a name as used when it only appears as a
      // JSX tag. Without a JSX-aware plugin the rule is told which names those
      // are: components (capitalised, whether imported, declared or received
      // as a prop such as `icon: Icon`) and framer-motion's `motion`, which is
      // only ever written as <motion.div>.
      'no-unused-vars': [
        'error',
        {
          varsIgnorePattern: '^(motion$|[A-Z_])',
          argsIgnorePattern: '^[A-Z_]',
        },
      ],
      'react-refresh/only-export-components': [
        'warn',
        { allowConstantExport: true },
      ],
    },
  },
  {
    // Build configuration runs in Node, not in the browser.
    files: ['*.config.js'],
    languageOptions: { globals: globals.node },
  },
]
