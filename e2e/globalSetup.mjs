import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

async function waitForUrl(url, timeoutMs = 30_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch {
      // Retry until ready
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`Timed out waiting for E2E service at ${url}`);
}

export default async function globalSetup() {
  const backendProc = spawn(
    process.execPath,
    [path.join(ROOT_DIR, 'backend', 'tests', 'helpers', 'e2eServer.mjs')],
    {
      cwd: ROOT_DIR,
      stdio: 'ignore',
      detached: false,
      windowsHide: true,
    }
  );

  const viteBin = path.join(ROOT_DIR, 'frontend', 'node_modules', 'vite', 'bin', 'vite.js');
  const frontendProc = spawn(
    process.execPath,
    [viteBin, '--port', '5178', '--strictPort'],
    {
      cwd: path.join(ROOT_DIR, 'frontend'),
      env: { ...process.env, VITE_API_PROXY_TARGET: 'http://localhost:5058' },
      stdio: 'ignore',
      detached: false,
      windowsHide: true,
    }
  );

  try {
    await waitForUrl('http://localhost:5058/api/v1/health', 30_000);
    await waitForUrl('http://localhost:5178', 30_000);
  } catch (err) {
    try {
      frontendProc.kill('SIGKILL');
    } catch {
      // ignore
    }
    try {
      backendProc.kill('SIGKILL');
    } catch {
      // ignore
    }
    throw err;
  }

  return async function globalTeardown() {
    try {
      await fetch('http://localhost:5058/api/v1/e2e/shutdown', { method: 'POST' });
    } catch {
      // ignore if already stopped
    }
    try {
      frontendProc.kill('SIGKILL');
    } catch {
      // ignore
    }
    try {
      backendProc.kill('SIGKILL');
    } catch {
      // ignore
    }
  };
}
