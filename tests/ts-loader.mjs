import { register } from 'node:module';
import { pathToFileURL } from 'node:url';

const loaderCode = `
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const rootDir = ${JSON.stringify(process.cwd())};

export async function resolve(specifier, context, nextResolve) {
  let target = specifier;
  if (specifier.startsWith('@/')) {
    target = pathToFileURL(path.join(rootDir, 'src', specifier.slice(2))).href;
  } else if (specifier === 'next/server' || specifier === 'next/headers' || specifier === 'next/navigation') {
    target = specifier + '.js';
  }

  if (
    (target.startsWith('./') || target.startsWith('../') || target.startsWith('file://')) &&
    !target.endsWith('.ts') &&
    !target.endsWith('.tsx') &&
    !target.endsWith('.js') &&
    !target.endsWith('.mjs') &&
    !target.endsWith('.json')
  ) {
    try {
      const resolvedUrl = target.startsWith('file://')
        ? new URL(target)
        : new URL(target, context.parentURL);
      const fsPath = fileURLToPath(resolvedUrl);
      if (fs.existsSync(fsPath + '.ts')) {
        return nextResolve(resolvedUrl.href + '.ts', context);
      }
      if (fs.existsSync(path.join(fsPath, 'index.ts'))) {
        return nextResolve(pathToFileURL(path.join(fsPath, 'index.ts')).href, context);
      }
    } catch {
      // fall through to default resolve
    }
  }

  return nextResolve(target, context);
}
`;

register(`data:text/javascript;base64,${Buffer.from(loaderCode, 'utf8').toString('base64')}`, pathToFileURL('./'));
