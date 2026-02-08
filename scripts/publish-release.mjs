import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';

const rootDir = process.cwd();
const rootPackageJsonPath = path.join(rootDir, 'package.json');

if (!existsSync(rootPackageJsonPath)) {
  throw new Error(`Cannot find root package.json at ${rootPackageJsonPath}`);
}

const rootPackageJson = JSON.parse(readFileSync(rootPackageJsonPath, 'utf8'));
const workspacePatterns = readWorkspacePatterns(rootPackageJson);
const workspaceDirs = resolveWorkspaceDirs(workspacePatterns, rootDir);

if (workspaceDirs.length === 0) {
  throw new Error('No workspace directories found. Check root package.json `workspaces`.');
}

const token =
  process.env.NPM_CONFIG_TOKEN ??
  process.env.NPM_TOKEN ??
  process.env.NODE_AUTH_TOKEN;

if (!token) {
  throw new Error(
    'Missing npm auth token. Set one of NPM_TOKEN, NPM_CONFIG_TOKEN, or NODE_AUTH_TOKEN.'
  );
}

process.env.NPM_CONFIG_TOKEN = token;
process.env.NODE_AUTH_TOKEN = token;

let published = 0;
let skipped = 0;

for (const workspaceDir of workspaceDirs) {
  const packageJsonPath = path.join(workspaceDir, 'package.json');

  if (!existsSync(packageJsonPath)) {
    continue;
  }

  const packageJson = JSON.parse(readFileSync(packageJsonPath, 'utf8'));

  if (packageJson.private) {
    continue;
  }

  const packageName = packageJson.name;
  const packageVersion = packageJson.version;

  if (!packageName || !packageVersion) {
    throw new Error(`Missing name/version in ${packageJsonPath}`);
  }

  if (isVersionPublished(packageName, packageVersion)) {
    console.log(`Skipping ${packageName}@${packageVersion} (already published).`);
    skipped += 1;
    continue;
  }

  console.log(`Publishing ${packageName}@${packageVersion}...`);
  execFileSync('bun', ['publish', '--access', 'public'], {
    cwd: workspaceDir,
    stdio: 'inherit',
    env: process.env,
  });
  published += 1;
}

console.log(`Publish complete. published=${published} skipped=${skipped}`);

function readWorkspacePatterns(rootPackage) {
  if (Array.isArray(rootPackage.workspaces)) {
    return rootPackage.workspaces;
  }

  if (Array.isArray(rootPackage.workspaces?.packages)) {
    return rootPackage.workspaces.packages;
  }

  return [];
}

function resolveWorkspaceDirs(patterns, root) {
  const dirs = new Set();

  for (const pattern of patterns) {
    if (pattern.endsWith('/*')) {
      const baseDir = path.join(root, pattern.slice(0, -2));
      if (!existsSync(baseDir)) {
        continue;
      }

      for (const entry of readdirSync(baseDir, { withFileTypes: true })) {
        if (entry.isDirectory()) {
          dirs.add(path.join(baseDir, entry.name));
        }
      }
      continue;
    }

    dirs.add(path.join(root, pattern));
  }

  return [...dirs];
}

function isVersionPublished(name, version) {
  try {
    execFileSync('npm', ['view', `${name}@${version}`, 'version'], {
      stdio: 'pipe',
      encoding: 'utf8',
    });
    return true;
  } catch {
    return false;
  }
}
