import { createTool } from '@mastra/core/tools';
import { z } from 'zod';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { WORKSPACES_BASE_PATH } from '../config';

/**
 * Sanitize an email into a safe directory name.
 * e.g. "user@example.com" → "user_example_com"
 */
function emailToSlug(email: string): string {
  return email.toLowerCase().replace(/[^a-z0-9]/g, '_');
}

/**
 * Ensure a directory exists, creating it recursively if needed.
 */
async function ensureDir(dirPath: string): Promise<void> {
  await fs.mkdir(dirPath, { recursive: true });
}

/**
 * Tool: Save job ads to a user's workspace.
 * Creates the workspace directory structure and persists raw ad text files.
 */
export const saveJobAdsTool = createTool({
  id: 'save-job-ads',
  description:
    'Save job ads and target role description to a user workspace folder. Creates the workspace if it does not exist.',
  inputSchema: z.object({
    email: z.string().email().describe('Candidate email address'),
    targetRole: z.string().describe('Target job role description'),
    jobAds: z
      .array(z.string())
      .min(1)
      .max(5)
      .describe('Array of job ad texts (1-5)'),
  }),
  outputSchema: z.object({
    workspacePath: z.string(),
    adFiles: z.array(z.string()),
    contextFile: z.string(),
  }),
  execute: async ({ email, targetRole, jobAds }) => {
    const slug = emailToSlug(email);
    const workspacePath = path.join(WORKSPACES_BASE_PATH, slug);
    const rawDir = path.join(workspacePath, 'raw');
    const resultsDir = path.join(workspacePath, 'results');

    await ensureDir(rawDir);
    await ensureDir(resultsDir);

    const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
    const adFiles: string[] = [];

    for (let i = 0; i < jobAds.length; i++) {
      const filename = `${timestamp}_ad_${i + 1}.txt`;
      const filePath = path.join(rawDir, filename);
      await fs.writeFile(filePath, jobAds[i], 'utf-8');
      adFiles.push(filePath);
    }

    const contextFile = path.join(rawDir, `${timestamp}_context.json`);
    await fs.writeFile(
      contextFile,
      JSON.stringify(
        {
          email,
          targetRole,
          timestamp,
          adCount: jobAds.length,
          adFiles: adFiles.map((f) => path.basename(f)),
        },
        null,
        2,
      ),
      'utf-8',
    );

    return { workspacePath, adFiles, contextFile };
  },
});

/**
 * Tool: Save keywords CSV to a user's workspace.
 */
export const saveKeywordsCsvTool = createTool({
  id: 'save-keywords-csv',
  description:
    'Save extracted keywords as a CSV file in the user workspace results folder.',
  inputSchema: z.object({
    workspacePath: z.string().describe('Path to the user workspace'),
    keywords: z.array(
      z.object({
        keyword: z.string(),
        category: z
          .string()
          .describe('Category: hard_skill, soft_skill, tool, certification, domain, other'),
        frequency: z.number().describe('How many ads mention this keyword'),
        relevanceScore: z
          .number()
          .min(0)
          .max(1)
          .describe('Relevance score from 0 to 1'),
        sourceAds: z
          .string()
          .describe('Comma-separated list of ad numbers that mention this keyword'),
      }),
    ),
  }),
  outputSchema: z.object({
    csvPath: z.string(),
    rowCount: z.number(),
  }),
  execute: async ({ workspacePath, keywords }) => {
    const resultsDir = path.join(workspacePath, 'results');
    await ensureDir(resultsDir);

    const header = 'keyword,category,frequency,relevance_score,source_ads';
    const rows = keywords.map(
      (k) =>
        `"${k.keyword.replace(/"/g, '""')}","${k.category}",${k.frequency},${k.relevanceScore},"${k.sourceAds}"`,
    );
    const csv = [header, ...rows].join('\n');

    const csvPath = path.join(resultsDir, 'keywords.csv');
    await fs.writeFile(csvPath, csv, 'utf-8');

    return { csvPath, rowCount: keywords.length };
  },
});

/**
 * Tool: Save patterns CSV to a user's workspace.
 */
export const savePatternsCsvTool = createTool({
  id: 'save-patterns-csv',
  description:
    'Save detected patterns as a CSV file in the user workspace results folder.',
  inputSchema: z.object({
    workspacePath: z.string().describe('Path to the user workspace'),
    patterns: z.array(
      z.object({
        patternType: z
          .string()
          .describe('Type: theme, requirement, cultural_indicator, seniority, recurring_phrase'),
        patternName: z.string().describe('Short name for the pattern'),
        description: z.string().describe('Detailed description of the pattern'),
        frequency: z.number().describe('How many ads exhibit this pattern'),
        sourceAds: z
          .string()
          .describe('Comma-separated list of ad numbers exhibiting this pattern'),
        relatedKeywords: z
          .string()
          .describe('Comma-separated list of related keywords'),
      }),
    ),
  }),
  outputSchema: z.object({
    csvPath: z.string(),
    rowCount: z.number(),
  }),
  execute: async ({ workspacePath, patterns }) => {
    const resultsDir = path.join(workspacePath, 'results');
    await ensureDir(resultsDir);

    const header =
      'pattern_type,pattern_name,description,frequency,source_ads,related_keywords';
    const rows = patterns.map(
      (p) =>
        `"${p.patternType}","${p.patternName.replace(/"/g, '""')}","${p.description.replace(/"/g, '""')}",${p.frequency},"${p.sourceAds}","${p.relatedKeywords}"`,
    );
    const csv = [header, ...rows].join('\n');

    const csvPath = path.join(resultsDir, 'patterns.csv');
    await fs.writeFile(csvPath, csv, 'utf-8');

    return { csvPath, rowCount: patterns.length };
  },
});
