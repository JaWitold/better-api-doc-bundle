# Changelog

The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), versions follow [SemVer](https://semver.org/).

## Unreleased

## 1.1.0 - 2026-12-16

### Changed

- `symfony/process` is now optional, so production installs can leave it out. `better-api-doc:changes` is available only when it is
  installed: if the command is gone after the update, run `composer require --dev symfony/process`.

## 1.0.0 - 2026-12-16

### Added

- Docs page for NelmioApiDocBundle's Swagger UI: light and dark theme, phone layout, Ctrl+K search, filters with shareable URLs,
  favorites, request history with compare and restore, live request body check, copy as TypeScript.
- Sign-in form with automatic token renewal for APIs with an HTTP bearer scheme.
- `better-api-doc:changes` command for the New, Updated and Deprecated markers.
- OpenAPI 3.0 and 3.1.
