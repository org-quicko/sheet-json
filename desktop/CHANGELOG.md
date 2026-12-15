# Changelog

All changes to the Sheet Tools desktop app are recorded in this file. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

The release workflow uses the section of the released version as the release notes. To release:

1. Change `## [Unreleased]` to `## [<version>] - <date>` and add a new, empty `## [Unreleased]` section above it.
2. Merge the change to `main`.
3. Push the tag `desktop-v<version>`.

If the version has no section, the release stops before the build.

## [Unreleased]

### Added

- `SHA256SUMS` for all installers, signed with Sigstore and with the release GPG key, and build provenance for each installer.
- The Homebrew cask `org-quicko/tap/sheet-tools`. The release updates it.

### Changed

- The release workflow publishes the release. Before, a person published the draft.
- The release notes come from this file.

## [2026.12.15] - 2026-12-13

### Added

- The first release of the Sheet Tools desktop app for Windows, macOS and Linux.
- A keyboard-first workbench to edit sheet-json data. The schema follows the data and is saved next to it.
- A local MCP server with 34 tools for files, schemas and workbooks.
- A full-window Welcome screen with a demo that plays by itself.
- Automatic updates from GitHub Releases for the Windows installer, signed macOS builds and the Linux AppImage.
- The sheet-json logo in the apps.

### Changed

- The app includes only the English Chromium language packs. This makes it approximately 40 MB smaller on disk.
