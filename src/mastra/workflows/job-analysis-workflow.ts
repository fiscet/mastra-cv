import { createWorkflow, createStep } from '@mastra/core/workflows';
import { z } from 'zod';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { WORKSPACES_BASE_PATH } from '../config';

function emailToSlug(email: string): string {
  return email.toLowerCase().replace(/[^a-z0-9]/g, '_');
}

async function ensureDir(dirPath: string): Promise<void> {
  await fs.mkdir(dirPath, { recursive: true });
}

/**
 * Step 1: Save the raw job ads and context to the user's workspace.
 */
const saveAdsStep = createStep({
  id: 'save-ads',
  description: 'Save job ads and target role to the user workspace',
  inputSchema: z.object({
    email: z.string().email(),
    targetRole: z.string(),
    jobAds: z.array(z.string()).min(1).max(5),
  }),
  outputSchema: z.object({
    workspacePath: z.string(),
    email: z.string(),
    targetRole: z.string(),
    jobAds: z.array(z.string()),
    adCount: z.number(),
  }),
  execute: async ({ inputData }) => {
    const slug = emailToSlug(inputData.email);
    const workspacePath = path.join(WORKSPACES_BASE_PATH, slug);
    const rawDir = path.join(workspacePath, 'raw');
    const resultsDir = path.join(workspacePath, 'results');

    await ensureDir(rawDir);
    await ensureDir(resultsDir);

    const timestamp = new Date().toISOString().replace(/[:.]/g, '-');

    for (let i = 0; i < inputData.jobAds.length; i++) {
      const filename = `${timestamp}_ad_${i + 1}.txt`;
      const filePath = path.join(rawDir, filename);
      await fs.writeFile(filePath, inputData.jobAds[i], 'utf-8');
    }

    const contextFile = path.join(rawDir, `${timestamp}_context.json`);
    await fs.writeFile(
      contextFile,
      JSON.stringify(
        {
          email: inputData.email,
          targetRole: inputData.targetRole,
          timestamp,
          adCount: inputData.jobAds.length,
        },
        null,
        2,
      ),
      'utf-8',
    );

    return {
      workspacePath,
      email: inputData.email,
      targetRole: inputData.targetRole,
      jobAds: inputData.jobAds,
      adCount: inputData.jobAds.length,
    };
  },
});

/**
 * Step 2: Extract keywords using the KeywordExtractorAgent.
 */
const extractKeywordsStep = createStep({
  id: 'extract-keywords',
  description: 'Use the KeywordExtractorAgent to extract and save keywords from job ads',
  inputSchema: z.object({
    workspacePath: z.string(),
    email: z.string(),
    targetRole: z.string(),
    jobAds: z.array(z.string()),
    adCount: z.number(),
  }),
  outputSchema: z.object({
    workspacePath: z.string(),
    email: z.string(),
    targetRole: z.string(),
    jobAds: z.array(z.string()),
    adCount: z.number(),
    keywordsExtracted: z.boolean(),
  }),
  execute: async ({ inputData, mastra }) => {
    const agent = mastra?.getAgent('keywordExtractorAgent');
    if (!agent) {
      throw new Error('KeywordExtractorAgent not found');
    }

    const adsText = inputData.jobAds
      .map((ad, i) => `--- JOB AD ${i + 1} ---\n${ad}\n`)
      .join('\n');

    const prompt = `Analyze these ${inputData.adCount} job ads for the target role "${inputData.targetRole}" and call the save-keywords-csv tool with workspacePath="${inputData.workspacePath}" and the extracted keywords array.

${adsText}

IMPORTANT: Call the save-keywords-csv tool NOW with the keywords. Do not list them in text.`;

    await agent.generate(prompt, { maxSteps: 10 });

    // Verify the CSV was actually created
    const keywordsCsvPath = path.join(inputData.workspacePath, 'results', 'keywords.csv');
    try {
      await fs.access(keywordsCsvPath);
    } catch {
      throw new Error(
        `KeywordExtractorAgent did not create keywords.csv at ${keywordsCsvPath}`,
      );
    }

    return {
      workspacePath: inputData.workspacePath,
      email: inputData.email,
      targetRole: inputData.targetRole,
      jobAds: inputData.jobAds,
      adCount: inputData.adCount,
      keywordsExtracted: true,
    };
  },
});

/**
 * Step 3: Detect patterns using the PatternDetectorAgent.
 */
const detectPatternsStep = createStep({
  id: 'detect-patterns',
  description: 'Use the PatternDetectorAgent to detect and save patterns from job ads',
  inputSchema: z.object({
    workspacePath: z.string(),
    email: z.string(),
    targetRole: z.string(),
    jobAds: z.array(z.string()),
    adCount: z.number(),
    keywordsExtracted: z.boolean(),
  }),
  outputSchema: z.object({
    workspacePath: z.string(),
    keywordsCsvPath: z.string(),
    patternsCsvPath: z.string(),
    success: z.boolean(),
  }),
  execute: async ({ inputData, mastra }) => {
    const agent = mastra?.getAgent('patternDetectorAgent');
    if (!agent) {
      throw new Error('PatternDetectorAgent not found');
    }

    const adsText = inputData.jobAds
      .map((ad, i) => `--- JOB AD ${i + 1} ---\n${ad}\n`)
      .join('\n');

    const prompt = `Analyze these ${inputData.adCount} job ads for the target role "${inputData.targetRole}" and call the save-patterns-csv tool with workspacePath="${inputData.workspacePath}" and the detected patterns array.

${adsText}

IMPORTANT: Call the save-patterns-csv tool NOW with the patterns. Do not list them in text.`;

    await agent.generate(prompt, { maxSteps: 10 });

    // Verify the CSV was actually created
    const patternsCsvPath = path.join(inputData.workspacePath, 'results', 'patterns.csv');
    try {
      await fs.access(patternsCsvPath);
    } catch {
      throw new Error(
        `PatternDetectorAgent did not create patterns.csv at ${patternsCsvPath}`,
      );
    }

    return {
      workspacePath: inputData.workspacePath,
      keywordsCsvPath: path.join(inputData.workspacePath, 'results', 'keywords.csv'),
      patternsCsvPath,
      success: true,
    };
  },
});

/**
 * The main job analysis workflow.
 * Input: email, targetRole, jobAds[]
 * Output: workspace path and CSV file paths
 */
const jobAnalysisWorkflow = createWorkflow({
  id: 'job-analysis-workflow',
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
    keywordsCsvPath: z.string(),
    patternsCsvPath: z.string(),
    success: z.boolean(),
  }),
})
  .then(saveAdsStep)
  .then(extractKeywordsStep)
  .then(detectPatternsStep);

jobAnalysisWorkflow.commit();

export { jobAnalysisWorkflow };
