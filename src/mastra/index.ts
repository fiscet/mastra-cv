import { Mastra } from '@mastra/core/mastra';
import { PinoLogger } from '@mastra/loggers';
import { LibSQLStore } from '@mastra/libsql';
import { Observability, DefaultExporter, CloudExporter, SensitiveDataFilter } from '@mastra/observability';
import { Workspace, LocalFilesystem } from '@mastra/core/workspace';
import { WORKSPACES_BASE_PATH } from './config';
import { jobAnalysisWorkflow } from './workflows/job-analysis-workflow';
import { keywordExtractorAgent } from './agents/keyword-extractor-agent';
import { patternDetectorAgent } from './agents/pattern-detector-agent';

const workspace = new Workspace({
  filesystem: new LocalFilesystem({
    basePath: WORKSPACES_BASE_PATH,
  }),
});

export const mastra = new Mastra({
  workflows: { jobAnalysisWorkflow },
  agents: { keywordExtractorAgent, patternDetectorAgent },
  workspace,
  storage: new LibSQLStore({
    id: 'mastra-storage',
    url: 'file:./mastra.db',
  }),
  logger: new PinoLogger({
    name: 'Mastra',
    level: 'info',
  }),
  observability: new Observability({
    configs: {
      default: {
        serviceName: 'mastra-cv',
        exporters: [
          new DefaultExporter(),
          new CloudExporter(),
        ],
        spanOutputProcessors: [
          new SensitiveDataFilter(),
        ],
      },
    },
  }),
});
