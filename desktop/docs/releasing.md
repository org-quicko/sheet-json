# Releasing the desktop app

Installers are built by `.github/workflows/desktop-release.yml` with electron-builder.

## Cut a release

1. In [`desktop/CHANGELOG.md`](../CHANGELOG.md), change `## [Unreleased]` to `## [0.2.0] - <date>` and add a new, empty `## [Unreleased]` section above it. This section becomes the release notes. If it is missing, the release stops before the build.
2. Merge the changes to `main`.
3. Tag the commit and push the tag. The tag sets the app version, so `desktop-v0.2.0` builds version `0.2.0`:
   ```sh
   git tag desktop-v0.2.0
   git push origin desktop-v0.2.0
   ```
4. The workflow builds on Windows, macOS and Linux, attaches the installers and signed checksums to a GitHub Release, publishes it, and updates the `sheet-tools` cask in [org-quicko/homebrew-tap](https://github.com/org-quicko/homebrew-tap). This is the same path as the silo release.

The release stays a draft until all the files are attached. Installed apps see the update when the workflow publishes it, so test the build before you push the tag.

You can also start a release without a tag: Actions, Desktop release, Run workflow, and enter the version (for example `0.2.0`). Run from `main`.

To try the build without publishing (leave the version empty), run the workflow by hand (Actions, Desktop release, Run workflow). The installers are kept as workflow artifacts.

## What gets built

| OS | Files |
| --- | --- |
| Windows | NSIS installer (x64, arm64) and a portable exe (x64) |
| macOS | DMG and zip (arm64, x64) |
| Linux | AppImage (x64, arm64) and deb (x64) |

Files are named `Sheet-Tools-<os>-<arch>.<ext>` with no version, so `https://github.com/org-quicko/sheet-json/releases/latest/download/<file>` always points at the newest release (for example `Sheet-Tools-win-x64.exe`). Build locally for your own OS with `pnpm --filter @sheet-tools/desktop dist` (add `dist:dir` for an unpacked folder).

## Checksums and signatures

After the three builds, the release workflow writes `SHA256SUMS` over every installer and attaches it to the release with two signatures, as the silo release does:

| File | What it is |
| --- | --- |
| `SHA256SUMS.cosign.bundle` | Sigstore keyless signature. The identity is the release workflow's OIDC token, so there is no key to keep. |
| `SHA256SUMS.asc` | GPG signature with the release key. Only when the `GPG_PRIVATE_KEY` secret exists. |

Each installer also gets a build provenance attestation. The release notes show the commands to verify all three.

These are not code signatures: macOS and Windows still treat the apps as unsigned (see below).

## Homebrew

The cask is rendered from `desktop/packaging/homebrew/sheet-tools.rb.tmpl` by `desktop/tools/render-cask.mjs`, with the checksums of the macOS zips from the published `SHA256SUMS`. Edit the template, not the cask in the tap. The render fails, and nothing is committed, if a checksum is missing.

If only the cask update fails (for example, the tap token expired), fix the cause and re-run the failed job of the release run.

## Auto-update

A packaged app checks GitHub Releases at startup, downloads a newer version and offers to restart. It works for the Windows installer, macOS (needs a signed build) and the Linux AppImage. The portable exe and the deb are not updated automatically. Set `SHEET_TOOLS_NO_UPDATE=1` to turn it off.

## Code signing (optional)

Builds are unsigned unless these repository secrets exist. Unsigned apps work, but Windows SmartScreen warns, and macOS only opens them after right-click, Open (and macOS auto-update will not apply).

| Secret | Used for |
| --- | --- |
| `WIN_CSC_LINK`, `WIN_CSC_KEY_PASSWORD` | Windows code-signing certificate (.pfx, as a file URL or base64) and its password |
| `MAC_CSC_LINK`, `MAC_CSC_KEY_PASSWORD` | Apple "Developer ID Application" certificate (.p12, base64) and its password |
| `APPLE_ID`, `APPLE_APP_SPECIFIC_PASSWORD`, `APPLE_TEAM_ID` | macOS notarization |

## Release secrets

| Secret | Used for |
| --- | --- |
| `HOMEBREW_TAP_TOKEN` | A token that can push to `org-quicko/homebrew-tap`. Required for the cask update. |
| `GPG_PRIVATE_KEY`, `GPG_PASSPHRASE` | The release GPG key that signs `SHA256SUMS`. Optional. |
