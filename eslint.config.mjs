import { FlatCompat } from "@eslint/eslintrc";

const compat = new FlatCompat({
  baseDirectory: import.meta.dirname
});

const config = [
  {
    ignores: [
      ".next/**",
      ".worktrees/**",
      "next-env.d.ts",
      "node_modules/**",
      "functions/lib/**",
      "deployment/functions/lib/**",
      "deployment/functions/domain/dist/**",
      "packages/domain/dist/**",
      "playwright-report/**",
      "test-results/**"
    ]
  },
  ...compat.extends("next/core-web-vitals", "next/typescript")
];

export default config;
