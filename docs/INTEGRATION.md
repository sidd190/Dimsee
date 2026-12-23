# Dimsee integration decisions

This record tracks the review of the 55 PR heads against the [database-native direction](https://github.com/sidd190/Dimsee/discussions/56). Included means the original head is in the Git history. Adapted means the integration implements the relevant behavior independently or carries forward a subset of the proposal. Each link preserves attribution and the original scope.

| PR | Decision | Reason |
| --- | --- | --- |
| [#111](https://github.com/sidd190/Dimsee/pull/111) | Included | docs: document enrollment and recovery |
| [#112](https://github.com/sidd190/Dimsee/pull/112) | Adapted | Show a separate Mongoose profile with a User reference and an explicit populate projection. Avoid changing a compiled schema. |
| [#113](https://github.com/sidd190/Dimsee/pull/113) | Adapted | Unique component IDs, matching labels and SSR tests integrated. |
| [#116](https://github.com/sidd190/Dimsee/pull/116) | Included | chore: remove stale committed tarball and ignore tgz files |
| [#117](https://github.com/sidd190/Dimsee/pull/117) | Included | fix: deduplicate createdAt in the User model |
| [#118](https://github.com/sidd190/Dimsee/pull/118) | Included | docs: populate CHANGELOG.md with release history |
| [#119](https://github.com/sidd190/Dimsee/pull/119) | Included | docs: add Contributor Covenant v2.1 CODE_OF_CONDUCT.md and link in CONTRIBUTING.md |
| [#120](https://github.com/sidd190/Dimsee/pull/120) | Included | docs: document the /refresh-token endpoint in the README |
| [#121](https://github.com/sidd190/Dimsee/pull/121) | Included | fix: remove import-time side effects in config/passport.js |
| [#122](https://github.com/sidd190/Dimsee/pull/122) | Included | fix(a11y): add accessible labels to AuthForm inputs |
| [#123](https://github.com/sidd190/Dimsee/pull/123) | Included | test: add tests for authMiddleware |
| [#124](https://github.com/sidd190/Dimsee/pull/124) | Included | fix: update /oauth-status to reflect config-object OAuth |
| [#125](https://github.com/sidd190/Dimsee/pull/125) | Included | feat: wire Zod as the single validation source |
| [#126](https://github.com/sidd190/Dimsee/pull/126) | Included | feat: add retro AuthForm theme |
| [#127](https://github.com/sidd190/Dimsee/pull/127) | Adapted | Password visibility and busy-state controls integrated alongside label work. |
| [#128](https://github.com/sidd190/Dimsee/pull/128) | Adapted | Share form, status, logout and password controls through scoped design tokens. |
| [#129](https://github.com/sidd190/Dimsee/pull/129) | Adapted | Glass is available in the scoped form stylesheet. |
| [#130](https://github.com/sidd190/Dimsee/pull/130) | Adapted | Dark theme integrated. |
| [#131](https://github.com/sidd190/Dimsee/pull/131) | Adapted | Sunset theme integrated. |
| [#132](https://github.com/sidd190/Dimsee/pull/132) | Adapted | Terminal theme integrated. |
| [#133](https://github.com/sidd190/Dimsee/pull/133) | Adapted | Neobrutalist theme integrated. |
| [#134](https://github.com/sidd190/Dimsee/pull/134) | Adapted | Pastel theme integrated. |
| [#135](https://github.com/sidd190/Dimsee/pull/135) | Adapted | Monochrome theme integrated. |
| [#136](https://github.com/sidd190/Dimsee/pull/136) | Adapted | Aurora is available in the scoped form stylesheet. |
| [#137](https://github.com/sidd190/Dimsee/pull/137) | Included | docs: add version migration guide MIGRATION.md |
| [#138](https://github.com/sidd190/Dimsee/pull/138) | Adapted | Architecture guide rewritten for the actual session and refresh flow. |
| [#139](https://github.com/sidd190/Dimsee/pull/139) | Adapted | The repository includes Next.js and Vite consumers tested with the packed package. |
| [#140](https://github.com/sidd190/Dimsee/pull/140) | Included | fix(security): stop persisting full user object to localStorage by default |
| [#141](https://github.com/sidd190/Dimsee/pull/141) | Included | fix(security): extend rate limiting to /refresh-token and /set-password |
| [#142](https://github.com/sidd190/Dimsee/pull/142) | Included | chore: raise Node engine floor to >=18 and update CI matrix |
| [#143](https://github.com/sidd190/Dimsee/pull/143) | Adapted | Unified Babel configuration with separate CJS and ESM build outputs. |
| [#144](https://github.com/sidd190/Dimsee/pull/144) | Adapted | Broken browser mapping removed, styles kept as package side effects. |
| [#145](https://github.com/sidd190/Dimsee/pull/145) | Adapted | Backend named imports and CJS exports and frontend bundler entry points checked locally. |
| [#146](https://github.com/sidd190/Dimsee/pull/146) | Adapted | Dependency audit added to CI. |
| [#147](https://github.com/sidd190/Dimsee/pull/147) | Adapted | Shared route schema, minimum length, and bcrypt byte limit. Existing passwords still sign in. |
| [#148](https://github.com/sidd190/Dimsee/pull/148) | Adapted | Production key separation, Bearer support, and middleware coverage. |
| [#149](https://github.com/sidd190/Dimsee/pull/149) | Included | fix(schema): eliminate duplicate index declarations and verify unique index options |
| [#150](https://github.com/sidd190/Dimsee/pull/150) | Adapted | Keep the API instructions and deployment threat boundaries aligned with current login families. The original static model describes an older API. |
| [#151](https://github.com/sidd190/Dimsee/pull/151) | Adapted | The runtime and audit share preset resolution and production validation. Keep password rules on enrollment and preserve legacy sign-in. |
| [#152](https://github.com/sidd190/Dimsee/pull/152) | Adapted | Use an expiring MongoDB allowlist per login. Rotation, replay and sign-out are checked against the same record. |
| [#153](https://github.com/sidd190/Dimsee/pull/153) | Adapted | Installed patched Zod with compatible MongoDB packages and audited the lockfile. |
| [#154](https://github.com/sidd190/Dimsee/pull/154) | Duplicate | Existing email and username uniqueness plus the refresh index cover the intended paths in #149. |
| [#155](https://github.com/sidd190/Dimsee/pull/155) | Included | feat(rbac): implement organization RBAC middleware and membership models |
| [#156](https://github.com/sidd190/Dimsee/pull/156) | Adapted | Use the deployment guide for the server and role-check examples. Avoid a second set of divergent examples. |
| [#157](https://github.com/sidd190/Dimsee/pull/157) | Adapted | Generate dist/llms-full.txt at build time from the maintained package guides. |
| [#158](https://github.com/sidd190/Dimsee/pull/158) | Adapted | Added a concise package-local documentation index. |
| [#159](https://github.com/sidd190/Dimsee/pull/159) | Partly deferred | The index, generated context and code examples ship separately. Defer the standalone MCP server to a separate protocol and lifecycle review. |
| [#160](https://github.com/sidd190/Dimsee/pull/160) | Adapted | Prototype uses generated keys, process-local Express sessions, a startup warning and a production guard. |
| [#161](https://github.com/sidd190/Dimsee/pull/161) | Adapted | Distinct keys included in the configuration audit shipped with #164. |
| [#162](https://github.com/sidd190/Dimsee/pull/162) | Adapted | CORS check included in the bundled audit implementation. |
| [#163](https://github.com/sidd190/Dimsee/pull/163) | Adapted | Human-readable reporter included in the bundled audit. |
| [#164](https://github.com/sidd190/Dimsee/pull/164) | Adapted | JSON reporter, its tests, and package export integrated. |
| [#165](https://github.com/sidd190/Dimsee/pull/165) | Adapted | Keep the transport injectable. Use a fragment and confirmation POST with a single conditional delete. Never print a sign-in URL by default. |
| [#166](https://github.com/sidd190/Dimsee/pull/166) | Included | fix: move LogoutButton hover/disabled styles to CSS |
| [#167](https://github.com/sidd190/Dimsee/pull/167) | Alternative | Create the user and first login in one insert. Rotate via conditional single-document update on standalone and replica set MongoDB. No multi-document transaction required. |
