import { Module } from '@nestjs/common';
import { PublicSeoAnalysisService } from './public-seo-analysis.service.js';
import { PublicSeoAnalysisController } from './public-seo-analysis.controller.js';
import { GscSitemapRefreshService } from './gsc-sitemap-refresh.service.js';
import { GscUrlInspectionService } from './gsc-url-inspection.service.js';
import { SitemapKancaController } from './sitemap-kanca.controller.js';
import { AuditController } from './audit.controller.js';
import { AppliedFixService } from './applied-fix.service.js';
import { AuditService } from './audit.service.js';
import { ImageInventoryService } from './image-alt/image-inventory.service.js';
import { ImageAltSuggestService } from './image-alt/image-alt-suggest.service.js';
import { ImageAltController } from './image-alt/image-alt.controller.js';
import { ImageAltApplyService } from './image-alt/image-alt-apply.service.js';
import { AuditChecksService } from './audit-checks.service.js';
import { PageSpeedService } from './pagespeed.service.js';
import { GeoRunnerService } from './geo-runner.service.js';
import { GeneratorsService } from './generators.service.js';
import { AutoFixService } from './auto-fix.service.js';
import { AiCitationService } from './ai-citation.service.js';
import { AiCitationTrackerService } from './ai-citation-tracker.service.js';
import { AiIndexingPingerService } from './ai-indexing-pinger.service.js';
import { LlmsFullBuilderService } from './llms-full-builder.service.js';
import { GeoHeatmapService } from './geo-heatmap.service.js';
import { KnowledgeGraphBuilderService } from './knowledge-graph-builder.service.js';
import { KnowledgeSubmitterService } from './knowledge-submitter.service.js';
import { CommunityOutreachService } from './community-outreach.service.js';
import { CrossLinkingService } from './cross-linking.service.js';
import { TrainingDataExporterService } from './training-data-exporter.service.js';
import { CrawlerAnalyticsService } from './crawler-analytics.service.js';
import { CrawlerTrackingMiddleware } from './crawler-tracking.middleware.js';
import { TrackerController } from './tracker.controller.js';
import { AiMentionAlarmService } from './ai-mention-alarm.service.js';
import { CrawlerErrorAlarmService } from './crawler-error-alarm.service.js';
import { GeoScoreCardService } from './geo-score-card.service.js';
import { SchemaValidatorService } from './schema-validator.service.js';
import { AiSitemapService } from './ai-sitemap.service.js';
import { AuthorProfileService } from './author-profile.service.js';
import { HaroParserService } from './haro-parser.service.js';
import { AiReferrerService } from './ai-referrer.service.js';
import { CitedSourcesService } from './cited-sources.service.js';
import { CompetitorVisibilityService } from './competitor-visibility.service.js';
import { PersonaChatService } from './persona-chat.service.js';
import { SnippetOptimizerService } from './snippet-optimizer.service.js';
import { WebhookNotifierService } from './webhook-notifier.service.js';
import { WeeklyAiSummaryCron } from './weekly-ai-summary.cron.js';
import { EmailModule } from '../email/email.module.js';
import { SnippetGeneratorService } from './snippet-generator.service.js';
import { SnippetApplierService } from './snippet-applier.service.js';
import { StaticHtmlFixerService } from './static-html-fixer.service.js';
import { StuckPageDetectorService } from './stuck-page-detector.service.js';
import { StuckPageRecoveryService } from './stuck-page-recovery.service.js';
import { StuckPageExternalRecoveryService } from './stuck-page-external-recovery.service.js';
import { PromptLabService } from './prompt-lab.service.js';
import { PromptLabRunAllJobs } from './prompt-lab-run-all-jobs.js';
import { FanoutService } from './fanout.service.js';
import { StuckPagePerformanceCheckService } from './stuck-page-performance-check.service.js';
import { PublicCitationService } from './public-citation.service.js';
import { PublicCitationController } from './public-citation.controller.js';
import { PublicCitationSubscriberService } from './public-citation-subscriber.service.js';
import { PublicCheckAttemptService } from './public-check-attempt.service.js';
import { PublicCitationRetestCron } from './public-citation-retest.cron.js';
import { SitesModule } from '../sites/sites.module.js';
import { AuthModule } from '../auth/auth.module.js';
import { LLMModule } from '../llm/llm.module.js';
import { NotificationsModule } from '../notifications/notifications.module.js';
import { AgentReadinessService } from './agent-readiness.service.js';
import { ContentOpportunityService } from './content-opportunity.service.js';
import { AiKpisService } from './ai-kpis.service.js';
import { ProductRadarService } from './product-radar.service.js';
import { CommunityAgentService } from './community-agent.service.js';
import { LiveCrawlerService } from './live-crawler.service.js';
import { BotVerifier, sharedBotVerifier } from './bot-verifier.service.js';
import { AuditCron } from './audit.cron.js';

@Module({
  imports: [SitesModule, EmailModule, AuthModule, LLMModule, NotificationsModule],
  controllers: [AuditController, TrackerController, PublicCitationController, ImageAltController, SitemapKancaController, PublicSeoAnalysisController],
  providers: [
    PublicSeoAnalysisService,
    GscSitemapRefreshService,
    GscUrlInspectionService,
    AppliedFixService,
    ImageInventoryService,
    ImageAltSuggestService,
    ImageAltApplyService,
    AuditService,
    AuditCron,
    AuditChecksService,
    PageSpeedService,
    GeoRunnerService,
    GeneratorsService,
    AutoFixService,
    AiCitationService,
    AiCitationTrackerService,
    AiIndexingPingerService,
    LlmsFullBuilderService,
    GeoHeatmapService,
    KnowledgeGraphBuilderService,
    KnowledgeSubmitterService,
    CommunityOutreachService,
    CrossLinkingService,
    TrainingDataExporterService,
    CrawlerAnalyticsService,
    CrawlerTrackingMiddleware,
    AiMentionAlarmService,
    GeoScoreCardService,
    SchemaValidatorService,
    AiSitemapService,
    AuthorProfileService,
    HaroParserService,
    AiReferrerService,
    CitedSourcesService,
    CompetitorVisibilityService,
    PersonaChatService,
    SnippetOptimizerService,
    WebhookNotifierService,
    WeeklyAiSummaryCron,
    SnippetGeneratorService,
    SnippetApplierService,
    StaticHtmlFixerService,
    StuckPageDetectorService,
    StuckPageRecoveryService,
    StuckPageExternalRecoveryService,
    StuckPagePerformanceCheckService,
    PublicCitationService,
    PublicCitationSubscriberService,
    PublicCheckAttemptService,
    PublicCitationRetestCron,
    PromptLabService,
    PromptLabRunAllJobs,
    FanoutService,
    AgentReadinessService,
    ContentOpportunityService,
    AiKpisService,
    ProductRadarService,
    CommunityAgentService,
    LiveCrawlerService,
    // Surec basina tek liste onbellegi: ara katman ve log yuklemesi de ayni ornegi kullanir
    { provide: BotVerifier, useFactory: () => sharedBotVerifier() },
    CrawlerErrorAlarmService,
  ],
  exports: [
    AppliedFixService,
    ImageInventoryService,
    ImageAltSuggestService,
    AuditService,
    AutoFixService,
    GeoRunnerService,
    AiCitationService,
    AiCitationTrackerService,
    AiIndexingPingerService,
    LlmsFullBuilderService,
    GeoHeatmapService,
    KnowledgeGraphBuilderService,
    KnowledgeSubmitterService,
    CommunityOutreachService,
    CrossLinkingService,
    TrainingDataExporterService,
    CrawlerAnalyticsService,
    AiMentionAlarmService,
    GeoScoreCardService,
    SchemaValidatorService,
    AiSitemapService,
    AuthorProfileService,
    HaroParserService,
    AiReferrerService,
    CitedSourcesService,
    CompetitorVisibilityService,
    PersonaChatService,
    SnippetOptimizerService,
    WebhookNotifierService,
    SnippetGeneratorService,
    SnippetApplierService,
    StaticHtmlFixerService,
    StuckPageDetectorService,
    StuckPageRecoveryService,
    StuckPagePerformanceCheckService,
    PromptLabService,
    FanoutService,
    AgentReadinessService,
    ContentOpportunityService,
    AiKpisService,
    ProductRadarService,
    CommunityAgentService,
    LiveCrawlerService,
    CrawlerErrorAlarmService,
  ],
})
export class AuditModule {}
