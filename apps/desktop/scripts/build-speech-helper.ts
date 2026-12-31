import { execFileSync } from 'node:child_process';

// Builds the universal (Intel and Apple silicon) speech helper the Mac app ships, so people do not need Swift.
// Only a Mac can build it, and only the Mac app carries it (electron-builder.yml, `mac.extraResources`).
if (process.platform === 'darwin') execFileSync('jini-voice-build-speech-helper', ['build/speech-helper'], { stdio: 'inherit' });
