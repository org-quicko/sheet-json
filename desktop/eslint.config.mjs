// Architecture rules (Bulletproof React): code flows one way, shared -> features -> app.
//   shared  : packages/ui/src/{components,lib,stores}   may not import features or the app
//   feature : packages/ui/src/features/<name>           may not import other features or the app
//   app     : packages/ui/src/app                       reaches a feature only through its public index
import js from "@eslint/js"
import tseslint from "typescript-eslint"

const forbid = (patterns) => ({ "no-restricted-imports": ["error", { patterns }] })

export default tseslint.config(
  { ignores: ["**/dist/**", "**/out/**", "**/node_modules/**", "e2e/**"] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    rules: {
      "@typescript-eslint/no-unused-vars": ["error", { argsIgnorePattern: "^_", varsIgnorePattern: "^_" }],
      "@typescript-eslint/no-explicit-any": "off",
      "no-empty": ["error", { allowEmptyCatch: true }],
      "no-useless-escape": "off",
      "@typescript-eslint/no-unused-expressions": "off",
    },
  },
  {
    files: ["packages/ui/src/{components,lib,stores}/**/*.{ts,tsx}"],
    rules: forbid([
      { group: ["\\#features/*", "**/features/**", "**/app/**"], message: "Shared code must not depend on features or the app shell." },
    ]),
  },
  {
    files: ["packages/ui/src/features/**/*.{ts,tsx}"],
    rules: forbid([
      { group: ["\\#features/*"], message: "Features must not import each other. Lift the shared piece into components/, lib/ or stores/." },
      { group: ["**/app/**", "../../../app/**"], message: "Features must not import the app shell." },
    ]),
  },
  {
    files: ["packages/ui/src/app/**/*.{ts,tsx}"],
    rules: forbid([
      { group: ["**/features/**"], message: "Import a feature through its public index: #features/<name>." },
    ]),
  },
)
