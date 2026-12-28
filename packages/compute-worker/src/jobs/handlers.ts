import type {
  MaintenanceJobRequest,
  MaintenanceJobResult,
  MaintenanceProgress,
  AccountExportJobRequest,
  AccountExportJobResult,
  AccountExportProgress,
  ModelDownloadJobRequest,
  ModelDownloadJobResult,
  DocumentTranslationJobRequest,
  DocumentTranslationJobResult,
  DocumentTranslationProgress,
  DocumentConversionJobRequest,
  DocumentConversionJobResult,
  DocumentConversionProgress,
  DocumentPreviewJobRequest,
  DocumentPreviewJobResult,
  PdfLayoutJobRequest,
  PdfLayoutJobResult,
  TtsPlaybackExportArtifactRequest,
  TtsPlaybackExportArtifactResult,
  TtsPlaybackExportProgress,
  TtsPlaybackJobRequest,
  TtsPlaybackJobResult,
  TtsPlaybackPlanJobRequest,
  TtsPlaybackPlanJobResult,
  TtsPlaybackProgress,
} from '../operations/contracts';
import type { JobAttempt, JobExecution } from '../operations/types';
import { createAccountExportHandler } from './account-export';
import type { PdfLayoutJobContext } from './context';
import { createDocumentConversionHandler } from './document-conversion';
import { createDocumentPreviewHandler } from './document-preview';
import { createPdfLayoutHandler, type PdfLayoutExecution } from './pdf-layout';
import { createTtsPlaybackExportHandler } from './playback/export-job';
import { createTtsPlaybackHandler } from './playback/playback-job';
import { createTtsPlaybackPlanHandler } from './playback/plan-job';
import { runModelDownload } from './model-download';
import { createDocumentTranslationHandler } from './document-translation';
import type { ModelDownloadProgress } from '../inference/model-download';

export interface JobHandlers {
  runMaintenance?(payload: MaintenanceJobRequest, queueWaitMs: number, hooks?: JobExecution<MaintenanceProgress>): Promise<MaintenanceJobResult>;
  runPdfLayout(payload: PdfLayoutJobRequest, queueWaitMs: number, hooks: PdfLayoutExecution): Promise<PdfLayoutJobResult>;
  runTtsPlayback(payload: TtsPlaybackJobRequest, queueWaitMs: number, hooks?: JobExecution<TtsPlaybackProgress>): Promise<TtsPlaybackJobResult>;
  runTtsPlaybackPlan(payload: TtsPlaybackPlanJobRequest, queueWaitMs: number, attempt?: JobAttempt): Promise<TtsPlaybackPlanJobResult>;
  runTtsPlaybackExportArtifact(payload: TtsPlaybackExportArtifactRequest, queueWaitMs: number, hooks?: JobExecution<TtsPlaybackExportProgress>): Promise<TtsPlaybackExportArtifactResult>;
  runDocumentPreview(payload: DocumentPreviewJobRequest, queueWaitMs: number, attempt?: JobAttempt): Promise<DocumentPreviewJobResult>;
  runDocumentConversion(payload: DocumentConversionJobRequest, queueWaitMs: number, hooks?: JobExecution<DocumentConversionProgress>): Promise<DocumentConversionJobResult>;
  runAccountExport(payload: AccountExportJobRequest, queueWaitMs: number, hooks?: JobExecution<AccountExportProgress>): Promise<AccountExportJobResult>;
  runModelDownload?(payload: ModelDownloadJobRequest, queueWaitMs: number, hooks?: JobExecution<ModelDownloadProgress>): Promise<ModelDownloadJobResult>;
  runDocumentTranslation?(payload: DocumentTranslationJobRequest, queueWaitMs: number, hooks?: JobExecution<DocumentTranslationProgress>): Promise<DocumentTranslationJobResult>;
}

export function createJobHandlers(input: PdfLayoutJobContext): JobHandlers {
  return {
    runPdfLayout: createPdfLayoutHandler(input),
    runTtsPlayback: createTtsPlaybackHandler(input),
    runTtsPlaybackPlan: createTtsPlaybackPlanHandler(input),
    runTtsPlaybackExportArtifact: createTtsPlaybackExportHandler(input),
    runDocumentPreview: createDocumentPreviewHandler(input),
    runDocumentConversion: createDocumentConversionHandler(input),
    runAccountExport: createAccountExportHandler(input),
    runModelDownload,
    runDocumentTranslation: createDocumentTranslationHandler(input),
  };
}
