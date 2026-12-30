import { SoloLiveController } from './solo-live-controller.js';
import { SoloLiveService } from './solo-live-service.js';
import { OrganizerController } from './organizer-controller.js';
import { OrganizerService } from './organizer-service.js';
import { MatchReportService } from './match-report-service.js';
import 'reflect-metadata';
import {
  Controller,
  Get,
  Post,
  Put,
  Patch,
  Body,
  Param,
  Query,
  Req,
  Res,
  Inject,
  HttpCode,
  Module,
} from '@nestjs/common';
import type { INestApplication } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { randomUUID } from 'node:crypto';
import { Pool } from 'pg';
import { StorageSettingsService } from './storage-settings/service.js';
import type { StorageSettingsOptions } from './storage-settings/service.js';
import {
  PlatformStorageSettingsController,
  STORAGE_SETTINGS_SERVICE,
} from './storage-settings/controller.js';
import { createStorageSettingsResolver } from './storage-settings/runtime.js';
import type { Response, NextFunction } from 'express';
import { ApiError, ApiExceptionFilter } from './errors.js';
import type { ApiRequest } from './errors.js';
import { ApplicationService } from './service.js';
import { FirstRunSetupService } from './first-run-setup-service.js';
import { FirstRunSetupController, SCB_FIRST_RUN_SETUP } from './first-run-setup-controller.js';
import { ChangePasswordService } from './change-password-service.js';
import { ChangePasswordController, SCB_CHANGE_PASSWORD } from './change-password-controller.js';
import { PublicLedgerService } from './public-ledger-service.js';
import {
  PublicLedgerController,
  PublicLedgerViewingController,
  SCB_PUBLIC_LEDGER_SERVICE,
} from './public-ledger-controller.js';
import { PublicArchivesService } from './public-archives-service.js';
import { UnifiedSearchService } from './unified-search-service.js';
import { UnifiedSearchController, SCB_UNIFIED_SEARCH } from './unified-search-controller.js';
import { createExpansionServices } from './expansion-services.js';
import type { ExpansionOptions } from './expansion-services.js';
import { MatchingService } from './matching-service.js';
import type { MatchingSourceHooks } from './matching-source-adapter.js';
import { MatchingController, SCB_MATCHING_SERVICE } from './matching-controller.js';
import { DispatchService } from './dispatch-service.js';
import type { DispatchOptions } from './dispatch-service.js';
import { DispatchController, SCB_DISPATCH_SERVICE } from './dispatch-controller.js';
import { TrainingService } from './training-service.js';
import type { TrainingOptions } from './training-source-hooks.js';
import {
  TrainingController,
  OrgTrainingController,
  SCB_TRAINING_SERVICE,
} from './training-controller.js';
import { trainingTradeHooks } from './remaining-six-trade.js';
import { createMatchingPlayerSource } from './matching-player-source.js';
import { createMatchingLocalSourceHooks } from './matching-local-source.js';
import { inspectMatchingPlayerEnded } from './matching-player-recovery.js';
import { createDispatchSourceHook } from './dispatch-source-adapter.js';
import { readRemainingSixOptions } from './remaining-six-runtime.js';
import { SponsorCommerceService } from './sponsor-commerce-service.js';
import {
  SponsorCommerceController,
  SponsorCommerceMeController,
  SCB_SPONSOR_COMMERCE_SERVICE,
} from './sponsor-commerce-controller.js';
import type { LocalSearchOptions } from './local-services-service.js';
import {
  readNotificationOptions,
  readNotificationStartingLeadMinutes,
} from './notification-runtime.js';
import { readTradeRuntime } from './trade-runtime.js';
import { NotificationController, SCB_NOTIFICATIONS } from './notification-controller.js';
import {
  StreamingController,
  PublicLiveMediaController,
  PublicCeremonyController,
  SCB_STREAMING_SERVICE,
} from './streaming-controller.js';
import {
  TradeController,
  TradeNotificationController,
  SCB_TRADE_SERVICE,
} from './trade-controller.js';
import {
  InsuranceController,
  QualificationPrecheckController,
  SCB_INSURANCE_SERVICE,
  SCB_QUALIFICATION_PRECHECK_SERVICE,
} from './insurance-controller.js';
import {
  YouthGuardiansController,
  SCB_YOUTH_GUARDIANS_SERVICE,
} from './youth-guardians-controller.js';
import { AccountClosureController, SCB_ACCOUNT_CLOSURE } from './account-closure-controller.js';
import {
  PublicArchivesController,
  SCB_PUBLIC_ARCHIVES_SERVICE,
} from './public-archives-controller.js';
import { EventTemplateService } from './event-template-service.js';
import {
  EventTemplateController,
  SCB_EVENT_TEMPLATE_SERVICE,
} from './event-template-controller.js';
import { MatchExceptionService } from './match-exception-service.js';
import {
  MatchExceptionController,
  SCB_MATCH_EXCEPTION_SERVICE,
} from './match-exception-controller.js';
import { RecruitmentService } from './recruitment-service.js';
import { RecruitmentController, SCB_RECRUITMENT_SERVICE } from './recruitment-controller.js';
import { PosterService } from './poster-service.js';
import { PosterController, SCB_POSTER_SERVICE } from './poster-controller.js';
import { LocalServicesService, verifiedGovernanceBooking } from './local-services-service.js';
import {
  LocalBookingsController,
  LocalMatchupsController,
  OrgLocalServicesController,
  PersonalLocalServicesController,
  PublicLocalServicesController,
  SCB_LOCAL_SERVICES_SERVICE,
} from './local-services-controller.js';
import { TencentLocationProvider } from './location-provider.js';
import type { LocationProvider } from './location-provider.js';
import { RoutingLocationProvider } from './location-settings/runtime.js';
import { LocationSettingsService } from './location-settings/service.js';
import { PosterStudioService } from './poster-studio-service.js';
import type { PosterStudioOptions } from './poster-studio-service.js';
import { PosterStudioController, POSTER_STUDIO_SERVICE } from './poster-studio-controller.js';
import type { LocationSettingsOptions } from './location-settings/service.js';
import {
  PlatformLocationSettingsController,
  LOCATION_SETTINGS_SERVICE,
} from './location-settings/controller.js';
import { SponsorshipService } from './sponsorship-service.js';
import {
  SponsorshipController,
  SponsorshipReviewController,
  PublicSponsorshipController,
  SCB_SPONSORSHIP_SERVICE,
} from './sponsorship-controller.js';
import { GovernanceService } from './governance-service.js';
import { CityOperationsService, assertCityOperation } from './city-operations-service.js';
import {
  GovernanceController,
  PlatformGovernanceController,
  PublicGovernanceController,
  CityOperationsController,
  PlatformCityOperationsController,
  SCB_GOVERNANCE_SERVICE,
  SCB_CITY_OPERATIONS_SERVICE,
} from './governance-controller.js';
import { StaffConfigurationService } from './staff-configuration-service.js';
import {
  StaffConfigurationController,
  SCB_STAFF_CONFIGURATION,
} from './staff-configuration-controller.js';
import { AccountRecoveryService } from './account-recovery-service.js';
import type { AccountRecoveryOptions } from './account-recovery-service.js';
import { AccountRecoveryController, SCB_ACCOUNT_RECOVERY } from './account-recovery-controller.js';
import { accountRecoveryRuntime } from './account-recovery-runtime.js';
import { PlayerExchangeController } from './player-booking/exchange-controller.js';
import { PlayerMarketService } from './player-booking/market.js';
import { PlayerValueService } from './player-booking/value.js';
import { PlayerPackService } from './player-booking/packs.js';
import { PlayerBookingService } from './player-booking/service.js';
import { PlayerPerformanceService } from './player-booking/performance-service.js';
import {
  PlayerPerformanceController,
  SCB_PLAYER_PERFORMANCE_SERVICE,
} from './player-booking/performance-controller.js';
import {
  PlayerBookingController,
  SCB_PLAYER_BOOKING_SERVICE,
} from './player-booking/controller.js';
import { WechatService } from './wechat-service.js';
import type { WechatServiceOptions } from './wechat-service.js';
import { sharedWechatProvider } from './wechat-provider.js';
import { loginConsoleEnabled, managedMobile } from './wechat-credentials/managed-mobile.js';
import { runtimeWechat } from './wechat-credentials/runtime.js';
import {
  WECHAT_CREDENTIALS,
  WechatCredentialsController,
} from './wechat-credentials/controller.js';
import { WechatCredentialsService } from './wechat-credentials/service.js';
import { WechatController, SCB_WECHAT_SERVICE } from './wechat-controller.js';
import { MobileAuthController, SCB_MOBILE_AUTH } from './mobile-auth-controller.js';
import { MobileAuthService, assertMobileCutover } from './mobile-auth-service.js';
import type { MobileAuthOptions } from './mobile-auth-service.js';
import { RegistrationService } from './registration-service.js';
import { ParticipantMaterialsService } from './participant-materials-service.js';
import {
  ParticipantMaterialsController,
  ParticipantEntriesController,
  SCB_PARTICIPANT_MATERIALS_SERVICE,
} from './participant-materials-controller.js';
import { SchedulingService } from './scheduling-service.js';
import { SchedulingController } from './scheduling-controller.js';
import { GroupKnockoutService } from './group-knockout-service.js';
import {
  GroupKnockoutController,
  SCB_GROUP_KNOCKOUT_SERVICE,
} from './group-knockout-controller.js';
import { MediaService } from './media-service.js';
import { MediaObjectStorage } from './media-object-storage.js';
import { readCosObjectStore } from './cos-runtime.js';
import type { CosObjectStore } from './cos-storage.js';
import { MediaController, PublicMediaController, SCB_MEDIA_SERVICE } from './media-controller.js';
import { CommerceService } from './commerce/service.js';
import { WechatPayClient } from './commerce/wechatpay.js';
import {
  CommerceCapabilitiesController,
  OrgCommerceController,
  PlatformCommerceController,
  OrgSoftwareMembershipController,
  PlatformSoftwareMembershipController,
  WechatPayNotificationController,
  SCB_COMMERCE_SERVICE,
} from './commerce/controller.js';
import { KnockoutController, SCB_KNOCKOUT_SERVICE } from './knockout-controller.js';
import { ScoringService } from './scoring-service.js';
import { ScoringController, SCB_SCORING_SERVICE } from './scoring-controller.js';
import { StandingsService } from './standings-service.js';
import { StandingsController, SCB_STANDINGS_SERVICE } from './standings-controller.js';
import { PublicViewingController } from './public-viewing-controller.js';
import { DirectoryService } from './directory-service.js';
import { RegionCatalogService } from './region-catalog-service.js';
import {
  RegionCatalogController,
  SCB_REGION_CATALOG_SERVICE,
} from './region-catalog-controller.js';
import {
  DirectoryController,
  PublicDirectoryController,
  SCB_DIRECTORY_SERVICE,
} from './directory-controller.js';
import { EventLifecycleService } from './event-lifecycle-service.js';
import {
  EventLifecycleController,
  SCB_EVENT_LIFECYCLE_SERVICE,
} from './event-lifecycle-controller.js';
import { EventPlayerStatisticsService } from './event-player-statistics-service.js';
import {
  EventPlayerStatisticsController,
  SCB_EVENT_PLAYER_STATISTICS_SERVICE,
} from './event-player-statistics-controller.js';
import { DirectorController } from './director-controller.js';
import { CloudDirectorController } from './cloud-controller.js';
import { CloudDirector } from './cloud-director.js';
import { buildCloudDirector } from './cloud-runtime.js';
import { ProgramController } from './program-controller.js';
import { DirectorAdsController } from './director-ads.js';
import { OverlayService } from './overlay-service.js';
import { OverlayController, SCB_OVERLAY_SERVICE } from './overlay-controller.js';
import { OverlaySourceController } from './overlay-bootstrap.js';
// C19 modules (docs/design/C19_CONTRACTS.md); module agents own these files, not this one.
import { MediaRequestService } from './media-request-service.js';
import { MediaRequestController, SCB_MEDIA_REQUEST_SERVICE } from './media-request-controller.js';
import { ClubService } from './club-service.js';
import { ClubController, SCB_CLUB_SERVICE } from './club-controller.js';
import { ClubCodes, ClubCodeController, SCB_CLUB_CODES } from './club-qrcode.js';
import {
  DisplayProfileController,
  DisplayProfiles,
  SCB_DISPLAY_PROFILES,
} from './display-profile.js';
import { TeamMembershipService } from './team-membership-service.js';
import {
  TeamMembershipController,
  SCB_TEAM_MEMBERSHIP_SERVICE,
} from './team-membership-controller.js';
import { RosterPersonalService } from './roster-personal-service.js';
import {
  RosterPersonalController,
  SCB_ROSTER_PERSONAL_SERVICE,
} from './roster-personal-controller.js';
import { RosterService } from './roster-service.js';
import { RosterController, SCB_ROSTER_SERVICE } from './roster-controller.js';
import { EventFollowService } from './event-follow-service.js';
import { EventFollowController, SCB_EVENT_FOLLOW_SERVICE } from './event-follow-controller.js';
import {
  FanMediaController,
  FanMediaStaffController,
  SCB_FAN_MEDIA_SERVICE,
} from './fan-media-controller.js';
import { FanMediaService } from './fan-media-service.js';
import { createFanStoreResolver, unavailableFanStore } from './fan-media-store.js';
import type { FanObjectStore } from './fan-media-store.js';
import { SeasonService } from './season-service.js';
import { SeasonController, SCB_SEASON_SERVICE } from './season-controller.js';
import {
  RegistrationController,
  InvitationAcceptanceController,
} from './registration-controller.js';
import type { ApiOptions } from './service.js';
import { clearedSessionCookie, sessionCookie } from './security.js';
import { objectInput } from './validation.js';
import { resolveApiOptions } from './runtime-config.js';
import { assertRuntimeReadiness } from './readiness.js';
import {
  isPaymentNotificationRequest,
  isInsuranceProviderNoticeRequest,
  requestBodyMiddleware,
} from './request-body.js';

const SERVICE = 'SCB_APPLICATION_SERVICE';
const SCHEDULING_SERVICE = 'SCB_SCHEDULING_SERVICE';
const envelope = <T>(request: ApiRequest, data: T, extra: Record<string, unknown> = {}) => ({
  data,
  meta: { requestId: request.requestId, ...extra },
});
const peerIp = (request: ApiRequest) => request.ip || request.socket.remoteAddress || 'unknown';

@Controller('v1/auth')
class AuthController {
  constructor(@Inject(SERVICE) private readonly service: RegistrationService) {}

  @Get('capabilities')
  async capabilities(@Req() request: ApiRequest) {
    return envelope(request, await this.service.registrationCapabilities());
  }

  @Post('register-participant')
  async registerParticipant(
    @Body() body: unknown,
    @Req() request: ApiRequest,
    @Res({ passthrough: true }) response: Response,
  ) {
    const result = await this.service.registerParticipant(body, peerIp(request));
    response.setHeader(
      'Set-Cookie',
      sessionCookie(result.token, this.service.sessionTtlSeconds, this.service.secureCookies),
    );
    return envelope(request, result.data);
  }

  @Post('register')
  async register(
    @Body() body: unknown,
    @Req() request: ApiRequest,
    @Res({ passthrough: true }) response: Response,
  ) {
    const result = await this.service.register(body, peerIp(request));
    response.setHeader(
      'Set-Cookie',
      sessionCookie(result.token, this.service.sessionTtlSeconds, this.service.secureCookies),
    );
    return envelope(request, result.data);
  }

  @Post('login')
  @HttpCode(200)
  async login(
    @Body() body: unknown,
    @Req() request: ApiRequest,
    @Res({ passthrough: true }) response: Response,
  ) {
    const result = await this.service.login(body, peerIp(request));
    response.setHeader(
      'Set-Cookie',
      sessionCookie(result.token, this.service.sessionTtlSeconds, this.service.secureCookies),
    );
    return envelope(request, result.data);
  }

  @Get('session')
  async session(@Req() request: ApiRequest) {
    return envelope(request, await this.service.session(request.headers.cookie));
  }

  @Post('logout')
  @HttpCode(200)
  async logout(@Req() request: ApiRequest, @Res({ passthrough: true }) response: Response) {
    if (request.body !== undefined) objectInput(request.body, []);
    await this.service.logout(request.headers.cookie);
    response.setHeader('Set-Cookie', clearedSessionCookie(this.service.secureCookies));
    return envelope(request, null);
  }
}

@Controller('v1/orgs/:orgId')
class OrganizationController {
  constructor(@Inject(SERVICE) private readonly service: ApplicationService) {}

  @Get('events')
  async list(@Param('orgId') orgId: string, @Query() query: unknown, @Req() request: ApiRequest) {
    const result = await this.service.listEvents(request.headers.cookie, orgId, query);
    return envelope(request, result.data, { nextCursor: result.nextCursor });
  }

  @Post('events')
  async create(@Param('orgId') orgId: string, @Body() body: unknown, @Req() request: ApiRequest) {
    return envelope(request, await this.service.createEvent(request.headers.cookie, orgId, body));
  }

  @Get('events/:eventId')
  async get(
    @Param('orgId') orgId: string,
    @Param('eventId') eventId: string,
    @Req() request: ApiRequest,
  ) {
    return envelope(request, await this.service.getEvent(request.headers.cookie, orgId, eventId));
  }

  @Patch('events/:eventId')
  async update(
    @Param('orgId') orgId: string,
    @Param('eventId') eventId: string,
    @Body() body: unknown,
    @Req() request: ApiRequest,
  ) {
    return envelope(
      request,
      await this.service.updateEvent(request.headers.cookie, orgId, eventId, body),
    );
  }

  @Get('members')
  async members(@Param('orgId') orgId: string, @Req() request: ApiRequest) {
    return envelope(request, await this.service.listMembers(request.headers.cookie, orgId));
  }

  @Put('members/:userId')
  async member(
    @Param('orgId') orgId: string,
    @Param('userId') userId: string,
    @Body() body: unknown,
    @Req() request: ApiRequest,
  ) {
    return envelope(
      request,
      await this.service.putMember(request.headers.cookie, orgId, userId, body),
    );
  }

  @Put('events/:eventId/staff/:userId')
  async staff(
    @Param('orgId') orgId: string,
    @Param('eventId') eventId: string,
    @Param('userId') userId: string,
    @Body() body: unknown,
    @Req() request: ApiRequest,
  ) {
    return envelope(
      request,
      await this.service.putStaff(request.headers.cookie, orgId, eventId, userId, body),
    );
  }
}

@Controller()
class HealthController {
  constructor(@Inject(SERVICE) private readonly service: ApplicationService) {}
  @Get('health')
  async health(@Req() request: ApiRequest) {
    try {
      await this.service.pool.query('SELECT 1');
    } catch {
      throw new ApiError(503, 'SERVICE_UNAVAILABLE', '数据库暂不可用');
    }
    return envelope(request, { status: 'ok' });
  }
  @Get('ready')
  async ready(@Req() request: ApiRequest) {
    await assertRuntimeReadiness(this.service.pool, this.service.options.participantDataKey);
    return envelope(request, { status: 'ready' });
  }
}

export async function createApi(
  input: ApiOptions &
    ExpansionOptions & {
      wechat?: WechatServiceOptions;
      wechatCredentialsTransport?: typeof fetch;
      mobileAuth?: MobileAuthOptions;
      media?: { trustedExternalHosts?: string[]; objectStore?: CosObjectStore };
      commercePayments?: WechatPayClient;
      accountRecovery?: AccountRecoveryOptions;
      locationProvider?: LocationProvider;
      localSearch?: LocalSearchOptions;
      matching?: { enabled?: boolean; sourceHooks?: MatchingSourceHooks };
      dispatch?: DispatchOptions;
      training?: TrainingOptions;
      storageSettings?: StorageSettingsOptions;
      locationSettings?: LocationSettingsOptions;
      posterStudio?: PosterStudioOptions;
      fanStore?: FanObjectStore;
    },
): Promise<{ app: INestApplication; pool: Pool }> {
  let options = resolveApiOptions(input);
  const pool = new Pool({
    connectionString: options.databaseUrl,
    max: 12,
    connectionTimeoutMillis: 5000,
  });
  pool.on('error', () => console.error('Database idle connection error'));
  let mediaStorage: MediaObjectStorage | undefined;
  try {
    if (options.production) await assertRuntimeReadiness(pool, options.participantDataKey);
    let restored: boolean;
    try {
      restored =
        (
          await pool.query(
            "SELECT EXISTS(SELECT 1 FROM audit_logs WHERE action='RESTORE_QUARANTINE' AND resource_type='restore') AS quarantined",
          )
        ).rows[0]?.quarantined === true;
    } catch (error) {
      if (options.production) throw error;
      // Development can still serve pure HTTP validation with no database.
      // An unverified database never enables any external runtime capability.
      restored = true;
    }
    if (restored) {
      // A restore marker is durable across API restarts. Retained observations
      // and financial claims never authorize dispatch from an isolated restore.
      input = {
        ...input,
        wechat: { configuration: { enabled: false } },
        mobileAuth: {
          wechatEnabled: false,
          phoneEnabled: false,
          registrationEnabled: false,
          policy: null,
        },
        commercePayments: new WechatPayClient({ enabled: false }),
        accountRecovery: { autoDispatch: false },
        notifications: { autoDispatch: false },
        trade: {},
        insurance: { autoDispatch: false },
        streaming: { autoDispatch: false },
        accountClosure: { enabled: false, autoDispatch: false },
        locationProvider: new TencentLocationProvider(),
        localSearch: { ...input.localSearch, enabled: false },
        matching: { enabled: false },
        dispatch: { enabled: false, autoDispatch: false },
        training: { enabled: false },
        sponsorCommerce: { enabled: false },
        posterStudio: { config: () => ({}) },
      };
    } else {
      const remainingSix = readRemainingSixOptions();
      const tradeRuntime = input.trade ?? readTradeRuntime(options.appOrigin);
      input = {
        ...input,
        matching: input.matching ?? remainingSix.matching,
        training: input.training ?? remainingSix.training,
        dispatch: input.dispatch ?? remainingSix.dispatch,
        localSearch: input.localSearch ?? remainingSix.localSearch,
        trade: tradeRuntime,
        sponsorCommerce: input.sponsorCommerce ?? tradeRuntime.sponsorCommerce,
      };
    }
    options = resolveApiOptions({
      ...options,
      ...(restored ? { commerceMode: 'OFF', wechatPay: { enabled: false } } : {}),
      notificationStartingLeadMinutes:
        input.notifications === undefined
          ? readNotificationStartingLeadMinutes()
          : (input.notifications.startingLeadMinutes ?? input.notificationStartingLeadMinutes),
    });
    const consoleEnabled = loginConsoleEnabled(restored, !!input.mobileAuth || !!input.wechat);
    const runtime = await runtimeWechat(
      pool,
      input,
      consoleEnabled && !input.notifications && process.env.WECHAT_NOTIFICATIONS_ENABLED === 'true',
    );
    const wechat = new WechatService(pool, options, runtime.wechat);
    const mobileAuth = new MobileAuthService(pool, options, runtime.mobileAuth);
    const wechatCredentials = new WechatCredentialsService(
      pool,
      options,
      mobileAuth,
      restored,
      input.wechatCredentialsTransport,
      consoleEnabled,
    );
    const mobileCapabilities = mobileAuth.capabilities();
    assertMobileCutover(
      options.production,
      mobileCapabilities.wechatLogin || mobileCapabilities.phoneLogin,
      options.mobileAuthRegistrationOnly,
      wechat.configuration.enabled,
    );
    const sharedWechat = sharedWechatProvider(wechat, mobileAuth.wechatProvider());
    input = {
      ...input,
      notifications:
        input.notifications ??
        readNotificationOptions(
          runtime.notificationProvider ?? sharedWechat,
          options.notificationStartingLeadMinutes,
          runtime.resolveSecret,
        ),
    };
    await mobileAuth.assertConfiguration();
    const expansion = await createExpansionServices(pool, options, input, sharedWechat);
    const service = new RegistrationService(
      pool,
      options,
      expansion.trade,
      expansion.materialGuards,
      consoleEnabled || options.production,
    );
    const firstRunSetup = new FirstRunSetupService(pool, options, options.firstRunSetupEnabled);
    const changePassword = new ChangePasswordService(pool, options);
    const publicLedgers = new PublicLedgerService(pool, options);
    const publicArchives = new PublicArchivesService(pool, options);
    const unifiedSearch = new UnifiedSearchService(pool, options);
    const eventTemplates = new EventTemplateService(pool, options);
    const matchExceptions = new MatchExceptionService(pool, options);
    const recruitment = new RecruitmentService(pool, options);
    const posters = new PosterService(pool, options);
    const sponsorships = new SponsorshipService(pool, options);
    const cityOperations = new CityOperationsService(pool, options);
    const governance = new GovernanceService(pool, options, {
      bookingVerifier: verifiedGovernanceBooking,
    });
    const locationProvider =
      input.locationProvider ??
      new RoutingLocationProvider(pool, input.locationSettings?.transport ?? fetch);
    const locationSettings = new LocationSettingsService(pool, options, input.locationSettings);
    const localServices = new LocalServicesService(
      pool,
      options,
      locationProvider,
      assertCityOperation,
      expansion.trade,
      input.localSearch,
    );
    const staffConfiguration = new StaffConfigurationService(pool, options);
    const accountRecovery = new AccountRecoveryService(pool, options, {
      ...(input.accountRecovery ?? accountRecoveryRuntime()),
      ...(options.backgroundWorkersEnabled === false ? { autoDispatch: false } : {}),
    });
    await accountRecovery.assertConfiguration();
    const participantMaterials = new ParticipantMaterialsService(
      pool,
      options,
      expansion.materialGuards,
    );
    const playerBooking = new PlayerBookingService(pool, options, expansion.trade);
    const matchingPlayer = createMatchingPlayerSource(playerBooking);
    const matchingLocal = createMatchingLocalSourceHooks(localServices);
    const matching = new MatchingService(pool, options, {
      ...input.matching,
      sourceHooks: input.matching?.sourceHooks ?? {
        prepare: (c, a, i) =>
          i.kind === 'ADULT_PLAYER'
            ? matchingPlayer.prepare(c, a, i)
            : matchingLocal.prepare(c, a, i),
        inspectEnded: (c, a, s) =>
          s.sourceKind === 'PLAYER_ORDER'
            ? inspectMatchingPlayerEnded(c, a, s.sourceId)
            : matchingLocal.inspectEnded!(c, a, s),
      },
    });
    const dispatch = new DispatchService(pool, options, {
      ...input.dispatch,
      createLocalBooking:
        input.dispatch?.createLocalBooking ?? createDispatchSourceHook(localServices),
      ...(options.backgroundWorkersEnabled === false ? { autoDispatch: false } : {}),
    });
    const training = new TrainingService(pool, options, {
      ...input.training,
      trade: input.training?.trade ?? trainingTradeHooks(expansion.trade),
    });
    const sponsorCommerce = new SponsorCommerceService(pool, options, {
      ...input.sponsorCommerce,
      captureSourceCharge:
        input.sponsorCommerce?.captureSourceCharge ??
        expansion.trade.captureSourceCharge.bind(expansion.trade),
      captureSourceRefund:
        input.sponsorCommerce?.captureSourceRefund ??
        expansion.trade.captureSourceRefund.bind(expansion.trade),
    });
    const playerPerformance = new PlayerPerformanceService(pool, options);
    const scheduling = new SchedulingService(pool, options);
    const knockout = new GroupKnockoutService(pool, options);
    const fallbackStore = () => input.media?.objectStore ?? readCosObjectStore();
    const storageSettings = new StorageSettingsService(pool, options, {
      ...input.storageSettings,
      fallbackStore,
    });
    const posterStudio = new PosterStudioService(pool, options, input.posterStudio);
    mediaStorage = MediaObjectStorage.forRuntime(
      pool,
      options.databaseUrl,
      restored,
      fallbackStore,
      createStorageSettingsResolver(pool, fallbackStore, input.storageSettings?.storeFactory),
    );
    const mediaOptions = {
      trustedExternalHosts:
        input.media?.trustedExternalHosts ??
        (process.env.SCB_MEDIA_TRUSTED_HOSTS ?? '').split(',').filter(Boolean),
      storage: mediaStorage,
    };
    const media = new MediaService(pool, options, mediaOptions);
    const mediaRequests = new MediaRequestService(pool, options, mediaOptions);
    const fanMedia = new FanMediaService(
      pool,
      options,
      restored
        ? async () => unavailableFanStore
        : input.fanStore
          ? async () => input.fanStore!
          : createFanStoreResolver(pool),
    );
    const clubs = new ClubService(pool, options);
    const clubCodes = new ClubCodes(
      clubs,
      async () => {
        if (restored) return undefined;
        return consoleEnabled
          ? (await managedMobile(pool, options, input.wechatCredentialsTransport)).wechatProvider()
              ?.configuration
          : sharedWechat.configuration;
      },
      input.wechatCredentialsTransport,
    );
    const teamMembership = new TeamMembershipService(pool, options);
    const roster = new RosterService(pool, options);
    const eventFollows = new EventFollowService(pool, options);
    const seasons = new SeasonService(pool, options);
    const commerce = new CommerceService(pool, options, input.commercePayments);
    const scoring = new ScoringService(pool, options);
    const organizer = new OrganizerService(
      pool,
      options,
      expansion.trade,
      expansion.materialGuards,
    );
    scoring.setConfirmHook((cookie, org, eventId) =>
      organizer.tryAutoResolvePlayin(cookie, org, eventId),
    );
    const standings = new StandingsService(pool, options, expansion.streaming);
    const directory = new DirectoryService(pool, options);
    const regionCatalog = new RegionCatalogService(pool, options);
    const overlay = new OverlayService(pool, options);
    const lifecycle = new EventLifecycleService(pool, options);
    const playerStatistics = new EventPlayerStatisticsService(pool, options);
    @Module({
      controllers: [
        PlatformStorageSettingsController,
        WechatCredentialsController,
        PlatformLocationSettingsController,
        PosterStudioController,
        FirstRunSetupController,
        ChangePasswordController,
        SponsorCommerceController,
        SponsorCommerceMeController,
        MatchingController,
        DispatchController,
        TrainingController,
        OrgTrainingController,
        NotificationController,
        StreamingController,
        PublicLiveMediaController,
        PublicCeremonyController,
        TradeController,
        TradeNotificationController,
        InsuranceController,
        QualificationPrecheckController,
        YouthGuardiansController,
        AccountClosureController,
        UnifiedSearchController,
        SponsorshipController,
        SponsorshipReviewController,
        PublicSponsorshipController,
        PublicLedgerController,
        PublicLedgerViewingController,
        PublicArchivesController,
        EventTemplateController,
        MatchExceptionController,
        RecruitmentController,
        PosterController,
        LocalBookingsController,
        LocalMatchupsController,
        OrgLocalServicesController,
        PersonalLocalServicesController,
        PublicLocalServicesController,
        GovernanceController,
        PlatformGovernanceController,
        PublicGovernanceController,
        CityOperationsController,
        PlatformCityOperationsController,
        StaffConfigurationController,
        AccountRecoveryController,
        AuthController,
        PlayerExchangeController,
        PlayerBookingController,
        PlayerPerformanceController,
        WechatController,
        MobileAuthController,
        GroupKnockoutController,
        MediaController,
        PublicMediaController,
        CommerceCapabilitiesController,
        OrgCommerceController,
        PlatformCommerceController,
        OrgSoftwareMembershipController,
        PlatformSoftwareMembershipController,
        WechatPayNotificationController,
        OrganizationController,
        HealthController,
        RegistrationController,
        ParticipantMaterialsController,
        ParticipantEntriesController,
        InvitationAcceptanceController,
        SchedulingController,
        OrganizerController,
        SoloLiveController,
        KnockoutController,
        ScoringController,
        StandingsController,
        PublicViewingController,
        DirectoryController,
        PublicDirectoryController,
        RegionCatalogController,
        EventLifecycleController,
        EventPlayerStatisticsController,
        DirectorController,
        CloudDirectorController,
        DirectorAdsController,
        ProgramController,
        OverlayController,
        OverlaySourceController,
        MediaRequestController,
        FanMediaController,
        FanMediaStaffController,
        ClubController,
        ClubCodeController,
        DisplayProfileController,
        TeamMembershipController,
        RosterController,
        RosterPersonalController,
        EventFollowController,
        SeasonController,
      ],
      providers: [
        { provide: STORAGE_SETTINGS_SERVICE, useValue: storageSettings },
        { provide: LOCATION_SETTINGS_SERVICE, useValue: locationSettings },
        { provide: POSTER_STUDIO_SERVICE, useValue: posterStudio },
        { provide: SCB_FIRST_RUN_SETUP, useValue: firstRunSetup },
        { provide: SCB_CHANGE_PASSWORD, useValue: changePassword },
        { provide: SCB_SPONSOR_COMMERCE_SERVICE, useValue: sponsorCommerce },
        { provide: SCB_MATCHING_SERVICE, useValue: matching },
        { provide: SCB_DISPATCH_SERVICE, useValue: dispatch },
        { provide: SCB_TRAINING_SERVICE, useValue: training },
        { provide: SCB_NOTIFICATIONS, useValue: expansion.notifications },
        { provide: SCB_STREAMING_SERVICE, useValue: expansion.streaming },
        {
          provide: CloudDirector,
          useValue: buildCloudDirector(
            pool,
            !restored && options.backgroundWorkersEnabled !== false,
          ),
        },
        { provide: SCB_TRADE_SERVICE, useValue: expansion.trade },
        { provide: SCB_INSURANCE_SERVICE, useValue: expansion.insurance },
        { provide: SCB_QUALIFICATION_PRECHECK_SERVICE, useValue: expansion.qualification },
        { provide: SCB_YOUTH_GUARDIANS_SERVICE, useValue: expansion.youth },
        { provide: SCB_ACCOUNT_CLOSURE, useValue: expansion.closure },
        { provide: SCB_UNIFIED_SEARCH, useValue: unifiedSearch },
        { provide: SCB_SPONSORSHIP_SERVICE, useValue: sponsorships },
        { provide: SCB_PUBLIC_LEDGER_SERVICE, useValue: publicLedgers },
        { provide: SCB_PUBLIC_ARCHIVES_SERVICE, useValue: publicArchives },
        { provide: SCB_EVENT_TEMPLATE_SERVICE, useValue: eventTemplates },
        { provide: SCB_MATCH_EXCEPTION_SERVICE, useValue: matchExceptions },
        { provide: SCB_RECRUITMENT_SERVICE, useValue: recruitment },
        { provide: SCB_POSTER_SERVICE, useValue: posters },
        { provide: SCB_LOCAL_SERVICES_SERVICE, useValue: localServices },
        { provide: SCB_GOVERNANCE_SERVICE, useValue: governance },
        { provide: SCB_CITY_OPERATIONS_SERVICE, useValue: cityOperations },
        { provide: SCB_STAFF_CONFIGURATION, useValue: staffConfiguration },
        { provide: SCB_ACCOUNT_RECOVERY, useValue: accountRecovery },
        { provide: SERVICE, useValue: service },
        { provide: SCB_PARTICIPANT_MATERIALS_SERVICE, useValue: participantMaterials },
        {
          provide: PlayerMarketService,
          useValue: new PlayerMarketService(pool, options, playerBooking),
        },
        { provide: PlayerValueService, useValue: new PlayerValueService(pool, options) },
        { provide: PlayerPackService, useValue: new PlayerPackService(pool, options) },
        { provide: SCB_PLAYER_BOOKING_SERVICE, useValue: playerBooking },
        { provide: SCB_PLAYER_PERFORMANCE_SERVICE, useValue: playerPerformance },
        { provide: WECHAT_CREDENTIALS, useValue: wechatCredentials },
        { provide: SCB_WECHAT_SERVICE, useValue: wechat },
        {
          provide: SCB_MOBILE_AUTH,
          useValue: consoleEnabled
            ? () => managedMobile(pool, options, input.wechatCredentialsTransport)
            : async () => mobileAuth,
        },
        { provide: SCB_GROUP_KNOCKOUT_SERVICE, useValue: knockout },
        { provide: SCB_MEDIA_SERVICE, useValue: media },
        { provide: 'SCB_MEDIA_OBJECT_STORAGE', useValue: mediaStorage },
        { provide: SCB_COMMERCE_SERVICE, useValue: commerce },
        { provide: 'SCB_ORGANIZER', useValue: organizer },
        { provide: 'SCB_SOLO', useValue: new SoloLiveService(pool, options) },
        { provide: 'SCB_REPORTS', useValue: new MatchReportService(pool, options) },
        { provide: SCHEDULING_SERVICE, useValue: scheduling },
        { provide: SCB_KNOCKOUT_SERVICE, useValue: knockout },
        { provide: SCB_SCORING_SERVICE, useValue: scoring },
        { provide: SCB_STANDINGS_SERVICE, useValue: standings },
        { provide: SCB_DIRECTORY_SERVICE, useValue: directory },
        { provide: SCB_REGION_CATALOG_SERVICE, useValue: regionCatalog },
        { provide: SCB_OVERLAY_SERVICE, useValue: overlay },
        { provide: SCB_EVENT_LIFECYCLE_SERVICE, useValue: lifecycle },
        { provide: SCB_EVENT_PLAYER_STATISTICS_SERVICE, useValue: playerStatistics },
        { provide: SCB_MEDIA_REQUEST_SERVICE, useValue: mediaRequests },
        { provide: SCB_FAN_MEDIA_SERVICE, useValue: fanMedia },
        { provide: SCB_CLUB_SERVICE, useValue: clubs },
        { provide: SCB_CLUB_CODES, useValue: clubCodes },
        { provide: SCB_DISPLAY_PROFILES, useValue: new DisplayProfiles(pool, options) },
        { provide: SCB_TEAM_MEMBERSHIP_SERVICE, useValue: teamMembership },
        { provide: SCB_ROSTER_SERVICE, useValue: roster },
        {
          provide: SCB_ROSTER_PERSONAL_SERVICE,
          useValue: new RosterPersonalService(pool, options),
        },
        { provide: SCB_EVENT_FOLLOW_SERVICE, useValue: eventFollows },
        { provide: SCB_SEASON_SERVICE, useValue: seasons },
      ],
    })
    class ApiModule {}
    const app = await NestFactory.create(ApiModule, { logger: false, bodyParser: false });
    app.getHttpAdapter().getInstance().disable('x-powered-by');
    app.getHttpAdapter().getInstance().set('trust proxy', options.trustProxyHops);
    app.use((request: ApiRequest, response: Response, next: NextFunction) => {
      request.requestId = randomUUID();
      response.setHeader('X-Request-ID', request.requestId);
      response.setHeader('Cache-Control', 'no-store');
      response.setHeader('X-Content-Type-Options', 'nosniff');
      if (
        ['POST', 'PUT', 'PATCH', 'DELETE'].includes(request.method) &&
        !isPaymentNotificationRequest(request) &&
        !isInsuranceProviderNoticeRequest(request) &&
        request.headers.origin !== options.appOrigin
      ) {
        response.status(403).json({
          error: {
            code: 'ORIGIN_REJECTED',
            message: '请求来源不受支持',
            requestId: request.requestId,
          },
        });
        return;
      }
      next();
    });
    app.use(requestBodyMiddleware());
    app.enableCors({
      origin: options.appOrigin,
      credentials: true,
      methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    });
    app.useGlobalFilters(new ApiExceptionFilter());
    await app.init();
    if (!restored && options.backgroundWorkersEnabled !== false)
      app.get<SoloLiveService>('SCB_SOLO').startWorker();
    mediaStorage.startWorker(!restored && options.backgroundWorkersEnabled !== false);
    fanMedia.startTrashWorker(!restored && options.backgroundWorkersEnabled !== false);
    accountRecovery.startWorker();
    expansion.notifications.startWorker();
    expansion.streaming.startWorker();
    expansion.insurance.startWorker();
    expansion.closure.startWorker();
    return { app, pool };
  } catch (error) {
    await mediaStorage?.onModuleDestroy();
    await pool.end();
    throw error;
  }
}
