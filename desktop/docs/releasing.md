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
4. Check the draft, then publish it. Installed apps only see an update once the release is published. Publishing also updates the Homebrew cask (see below).

You can also start a release without a tag: Actions, Desktop release, Run workflow, and enter the version (for example `0.2.0`). Run from `main`.

To try the build without publishing (leave the version empty), run the workflow by hand (Actions, Desktop release, Run workflow). The installers are kept as workflow artifacts.

## What gets built

| OS | Files |
| --- | --- |
| Windows | NSIS installer (x64, arm64) and a portable exe (x64) |
| macOS | DMG and zip (arm64, x64) |
| Linux | AppImage (x64, arm64) and deb (x64) |

Files are named `Sheet-Tools-<os>-<arch>.<ext>` with no version, so `https://github.com/org-quicko/sheet-json/releases/latest/download/<file>` (for example `Sheet-Tools-win-x64.exe`) points at the newest desktop release only while that is the latest release. The library releases share this repository: when one of them is the latest, these links give 404, and app auto-update, which reads the latest release, can fail too. The Homebrew cask is not affected, because it uses its exact tag. Build locally for your own OS with `pnpm --filter @sheet-tools/desktop dist` (add `dist:dir` for an unpacked folder).

## Homebrew

Mac users can install the app from the `org-quicko/homebrew-tap` tap:

```sh
brew install --cask org-quicko/tap/sheet-tools
brew upgrade --cask sheet-tools
```

Publishing a desktop release as a full release, or changing a desktop prerelease to a full release, runs the `homebrew` job of the Desktop release workflow. It downloads the two published DMG files, takes their checksums, writes `Casks/sheet-tools.rb` in the tap with `desktop/packaging/render-cask.mjs` from `desktop/packaging/homebrew/sheet-tools.rb.tmpl`, and pushes it. The job runs only for a release that has `Sheet-Tools-mac-arm64.dmg` and is not a prerelease, so library releases do not touch the tap.

It needs the repository secret `HOMEBREW_TAP_TOKEN`, the token silo uses to push to the tap.

If the job failed, fix the cause (for example, add the secret), then open its run under Actions and choose Re-run failed jobs. A re-run uses the workflow and template from the release tag, so a fix to either one takes effect from the next release.

Re-run only the job of the newest desktop release. The job writes the version of its own release, so a re-run for an older one puts the cask back, and `brew upgrade` then downgrades users. Publishing an older draft after a newer one does the same.

The cask does not remove the quarantine flag, so an app installed or upgraded with Homebrew must be allowed like a downloaded one (see [macOS without a certificate](#macos-without-a-certificate)). Once releases are signed and notarized, remove that note from the cask template and add `auto_updates true` to it, because the app then updates itself.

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
