# PR #423 verification

The source audit at `30b09684` identified 39 desktop packages moved from dependencies to devDependencies. Searching for the package names in tracked JavaScript, TypeScript and CSS, including import specifier strings and lazy imports, found application references in renderer code and the calendar React plugin. The desktop main, web host, preload and worker sources had no matching package names.

The frozen pnpm 10.33.2 install passed on Node 24 for the branch and `origin/main`. The required system-package setup step could not use privileged APT in this environment. Debian's Xvfb package extracted into the workspace and passed a test launch with the installed libraries. FFmpeg was already installed. Playwright Chromium 159 download returned HTTP 403, so browser tests use the installed Chromium 156.0.8078.79.

## Linux package smoke

Both revisions passed the Linux x64 unpacked build and package command, the ASAR dependency check, and the Xvfb boot check. The boot check observed the packaged renderer window and verified that Electron stayed up.

| Revision | `app.asar` bytes |
| --- | ---: |
| PR branch (`30b09684`) | 340,613,053 |
| `origin/main` (`d310d51f`) | 419,192,131 |
| Branch minus main | −78,579,078 (−18.75%) |

The 1,525 packaged non-renderer application and workspace JavaScript files had no matching package references. The 125 emitted JavaScript files in the packaged agent plugins and browser companion also had no matches. All 39 moved packages were absent as standalone ASAR dependencies. No dependency needed to move back.

## Chromium fallback

The first coverage run hit six browser launch failures in the page layout, segmented hover and workbook limit test files. These tests use Playwright's default launch path, so the `DIFM_CHROMIUM_PATH` override alone did not reach them. The local Playwright cache paths for Chromium and Chromium Headless Shell now point to installed Debian Chromium. All three test files passed unchanged when rerun with that fallback.
