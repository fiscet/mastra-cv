import path from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * Resolve the workspace base path to an absolute path.
 * Uses WORKSPACE_PATH env var if set, otherwise resolves relative to the project root.
 * This avoids issues with `mastra dev` and `mastra start` changing cwd.
 */
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const projectRoot = path.resolve(__dirname, '../..');

export const WORKSPACES_BASE_PATH =
  process.env.WORKSPACE_PATH || path.join(projectRoot, 'workspaces');
