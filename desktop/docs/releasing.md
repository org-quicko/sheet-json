# Releasing the desktop app

Installers are built by `.github/workflows/desktop-release.yml` with electron-builder.

## Cut a release

1. Merge the changes to `main`.
2. Tag the commit and push the tag. The tag sets the app version, so `desktop-v0.2.0` builds version `0.2.0`:
   ```sh
   git tag desktop-v0.2.0
   git push origin desktop-v0.2.0
   ```
3. The workflow builds on Windows, macOS and Linux and attaches the installers to a **draft** GitHub Release.
4. Check the draft, then publish it. Installed apps only see an update once the release is published.

You can also start a release without a tag: Actions, Desktop release, Run workflow, and enter the version (for example `0.2.0`). Run from `main`.

To try the build without publishing (leave the version empty), run the workflow by hand (Actions, Desktop release, Run workflow). The installers are kept as workflow artifacts.

## What gets built

| OS | Files |
| --- | --- |
| Windows | NSIS installer (x64, arm64) and a portable exe (x64) |
| macOS | DMG and zip (arm64, x64) |
| Linux | AppImage (x64, arm64) and deb (x64) |

Files are named `Sheet-Tools-<os>-<arch>.<ext>` with no version, so `https://github.com/org-quicko/sheet-json/releases/latest/download/<file>` always points at the newest release (for example `Sheet-Tools-win-x64.exe`). Build locally for your own OS with `pnpm --filter @sheet-tools/desktop dist` (add `dist:dir` for an unpacked folder).

## Auto-update

A packaged app checks GitHub Releases at startup, downloads a newer version and offers to restart. It works for the Windows installer, macOS (needs an Apple certificate) and the Linux AppImage. The portable exe and the deb are not updated automatically. Set `SHEET_TOOLS_NO_UPDATE=1` to turn it off.

## Code signing (optional)

The certificates come from these repository secrets. Without the Windows one, the installers are unsigned and Windows SmartScreen warns.

| Secret | Used for |
| --- | --- |
| `WIN_CSC_LINK`, `WIN_CSC_KEY_PASSWORD` | Windows code-signing certificate (.pfx, as a file URL or base64) and its password |
| `MAC_CSC_LINK`, `MAC_CSC_KEY_PASSWORD` | Apple "Developer ID Application" certificate (.p12, base64) and its password |
| `APPLE_ID`, `APPLE_APP_SPECIFIC_PASSWORD`, `APPLE_TEAM_ID` | macOS notarization |

### macOS without a certificate

When `MAC_CSC_LINK` is empty, the workflow signs the app ad-hoc with the hardened runtime off. A hardened ad-hoc app does not start, because macOS refuses to load Electron Framework.

macOS still blocks the first start of a downloaded app. Try to open it once, then go to System Settings, Privacy & Security, and click **Open Anyway** ([Apple's steps](https://support.apple.com/en-us/102445)). Right-click, Open no longer does this on current macOS. macOS auto-update needs an Apple certificate.

For a local build on a Mac without a certificate, pass the same options. A plain `dist` skips signing, and the app's signature is then broken:

```sh
pnpm --filter @sheet-tools/desktop dist -c.mac.identity=- -c.mac.hardenedRuntime=false
```
