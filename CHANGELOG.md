# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

## [0.7.0] - 2026-12-24

Read [MIGRATION.md](MIGRATION.md) before upgrading from 0.6.x. This release needs Node 22 or newer.

### Added
- `prototype`, `production` and `scale` presets that refuse unsafe settings at startup.
- `npx dimsee audit` and `app.audit()` to check a configuration.
- Passkeys, authenticator codes with recovery codes, single-use email links and email verification.
- Organizations with owner, admin and member roles, invitations and `requireRole`.
- One login record per device on the user document, with refresh token rotation and replay detection.
- Attempt limits shared through MongoDB in the `scale` preset.
- TypeScript types, server-side rendering builds and an MCP server for the docs.
- More AuthForm themes, for fourteen in total.

### Changed
- Express 5, Mongoose 9, bcryptjs 3 and Zod 4.
- New passwords need at least 12 characters. Existing passwords keep working.
- Accounts are no longer linked because their email addresses match.
- React reads the session from `/me` and no longer writes the user to browser storage.
- `axios` 1.23 or newer is a peer dependency.

### Added
- Issue templates and pull request templates (`.github/`).
- `VISION.md` detailing project direction, roadmap, and preset philosophy.

### Fixed
- Environment variables and secret keys documentation in `.env.example`.
- Repository name placeholder in documentation.

## [0.6.9] - 2026-11-12

### Changed
- Package revitalization: repaired build breakage, improved project hygiene, and refreshed documentation.

## [0.6.8] - 2025-06-27

### Added
- Direct export of `User` model from package backend.
- Rate limiting middleware on `/signin` and `/signup` endpoints with accompanying tests.

### Fixed
- Added argument passing in `authMiddleware`.
- Ensured valid `expiresIn` is always passed to `jwt.sign` in signin route.

## [0.6.4] - 2025-06-17

### Added
- Re-added refresh token support and rotation logic.

### Fixed
- Fixed JWT issuance in cookie after local signup and signin (closes #4).

## [0.6.2] - 2025-06-13

### Added
- Added `readmeFilename` to `package.json` to ensure README inclusion in published packages.
- Streamlined cookie setting and added cookie support for local signups.

## [0.6.1] - 2025-06-13

### Changed
- Cleaned up documentation and removed preconfigured auth mentions.
- Enhanced README guides and updated component styles.

## [0.6.0] - 2025-06-07

### Added
- Conditional OAuth buttons for Google and GitHub in `AuthForm`.
