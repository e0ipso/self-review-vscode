import ts from 'typescript-eslint';
export default [
  ...ts.configs.recommended,
  { files: ['**/*.cjs'], rules: { '@typescript-eslint/no-require-imports': 'off' } },
];
