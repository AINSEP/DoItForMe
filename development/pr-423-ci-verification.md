# PR #423 verification

The source audit at `30b09684` identified 39 desktop packages moved from dependencies to devDependencies. Searching for the package names in tracked JavaScript, TypeScript and CSS, including import specifier strings and lazy imports, found application references in renderer code and the calendar React plugin. The desktop main, web host, preload and worker sources had no matching package names.

The frozen pnpm 10.33.2 install passed on Node 24 for the branch and `origin/main`. The required system-package setup step could not use privileged APT in this environment. Debian's Xvfb package extracted into the workspace and passed a test launch with the installed libraries. FFmpeg was already installed. Playwright Chromium 159 download returned HTTP 403, so browser tests use the installed Chromium 156.0.8078.79.
