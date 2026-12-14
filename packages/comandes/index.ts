/**
 * @quina/comandes: the typed client of comandes's /v1 API (D401), mirrored from comandes's contract at the commit in
 * contract/source.json. README.md is its interface, with examples. The webhook signer and verifier (webhooks.ts) are
 * imported from their own path, by the cloud and the mock only.
 */
export { createComandesClient } from './client.ts';
export type {
  CallOptions,
  ComandesClient,
  ComandesClientOptions,
  ListOrdersQuery,
  OrderReader,
} from './client.ts';
export type { ComandesError, Result } from './result.ts';
export type { ComandesStream, StreamHandlers, StreamStatus } from './stream.ts';
export type { EventStreamTuning } from './sse.ts';

export { CUSTOMER_PROOF_PATTERN, customerProof, verifyCustomerProof } from './customer-proof.ts';
export { BIZUM_REQUEST_TTL_MS, bizumPhone, bizumPhoneEnding, formatBizumPhone } from './bizum.ts';
export { resolveIllustration } from './illustration.ts';
export type { IllustratedEntry, IllustrationPick, ResolvedIllustration } from './illustration.ts';
export { fromPriceCents, priceCart, priceLine, relabelledLines, showsVariants } from './pricing.ts';
export { countedLineName, lineNameFor, orderLineName, resolveLineName, suggestPlural } from './line-name.ts';
export type { LineNameLevel, NamedEntry, NameableLine, PickName } from './line-name.ts';
export {
  activeLines,
  broughtAfterWaiting,
  isLineHandedOver,
  isLineReady,
  latestTaken,
  lineStage,
  linesTakenBy,
  linesToBring,
  linesToHandOver,
  linesToTake,
  withTakenLines,
} from './order-stage.ts';
export type { LineStage } from './order-stage.ts';
export type { Priced, PricedCart, PricedLine, PricingProblem } from './pricing.ts';
export { canPayAtHandover, checkAdd, isOnSale, openUnpaidBalances, orderingBlock } from './availability.ts';
export type { AddBlock, AddCheck, AddRequest, OrderingBlock } from './availability.ts';
export { entryLeft, hasPickOnSale, lineShortages, linesClaims, NO_STOCK_USE, pickClaims, stockRoom, stockShortage, stockUse } from './stock.ts';
export type { StockClaim, StockLine, StockPick, StockShortage, StockSource, StockUse } from './stock.ts';
export { pickKey, quickPicks, wholePick } from './suggestions.ts';
export type { SuggestionPick } from './suggestions.ts';
export { LANDMARK_ICONS, landmarkIcon } from './venue.ts';
export type { LandmarkIcon } from './venue.ts';

export {
  AvailabilityInputSchema,
  BIZUM_REDIRECT_REASONS,
  BIZUM_REQUEST_OUTCOMES,
  BizumRequestInputSchema,
  BizumRequestSchema,
  CATEGORY_TONES,
  CUSTOMER_ORDER_EVENT_TYPES,
  CustomerStreamEventSchema,
  EVENT_LOG_TYPES,
  isCustomerToken,
  isTableId,
  LEGAL_BLOCK_TYPES,
  LEGAL_DOCUMENT_IDS,
  LegalTextsSchema,
  LIMITS,
  MAX_PRICE_LABEL_LENGTH,
  MenuEntryPatchSchema,
  MenuEntrySchema,
  MenuSchema,
  ORDER_STATUSES,
  ORDER_WEBHOOK_TYPES,
  OrderCreateInputSchema,
  OrderSchema,
  OrderSummarySchema,
  PAYMENT_CHOICES,
  PAYMENT_PROVIDERS,
  PAYMENT_STATES,
  PaymentRedirectInputSchema,
  PaymentRedirectSchema,
  PROBLEM_CODES,
  PROBLEM_STATUS,
  problemType,
  PROVIDER_CHANGED_PROVIDERS,
  PROVIDER_CHANGED_REASONS,
  PUBLIC_STREAM_TYPES,
  PublicEventSchema,
  PublicStreamEventSchema,
  REFUND_ROUTES,
  ReturnUrlSchema,
  TABLE_ID_PATTERN,
  TABLE_SHAPES,
  TablesSchema,
  VenueMapGeometrySchema,
  WEBHOOK_TYPES,
  WebhookPayloadSchema,
} from './schemas.ts';
export type {
  Area,
  AreaSummary,
  Availability,
  AvailabilityInput,
  BizumRequest,
  BizumRequestInput,
  Cancellation,
  Category,
  ClientKey,
  CustomerIdentity,
  CustomerOrderEventType,
  CustomerOrdering,
  CustomerStreamEvent,
  CustomerToken,
  DeliveryDestination,
  EventState,
  EventStatus,
  Handover,
  HandoverInput,
  Illustration,
  IssuedCustomer,
  KnownProblemCode,
  EventLogType,
  Landmark,
  LegalBlock,
  LegalDocument,
  LegalDocumentId,
  LegalSpan,
  LegalTexts,
  LineHandover,
  LineName,
  Menu,
  MenuCombination,
  MenuEntry,
  MenuEntryLine,
  MenuEntryPatch,
  MenuOption,
  MenuOptionGroup,
  MenuPricesInput,
  MenuSuggestion,
  MenuVariant,
  OnlinePayment,
  Order,
  OrderCreated,
  OrderChange,
  OrderCreateInput,
  OrderLine,
  OrderLineInput,
  OrderMoney,
  OrderPage,
  OrderStatus,
  OrderSummary,
  OrderWebhookType,
  PaycometPublic,
  Payment,
  PaymentChoice,
  PaymentProvider,
  PaymentRedirect,
  PaymentRedirectInput,
  PaymentState,
  PickedOption,
  PriceChangedLine,
  Problem,
  ProblemCode,
  PublicEvent,
  PublicStreamEvent,
  ReadyBoard,
  RedsysPublic,
  Refund,
  SecretKey,
  SelectionIssue,
  StockLink,
  TableSummary,
  Taken,
  Tables,
  UnpaidOrderLimits,
  ValidationIssue,
  TableGeometry,
  VenueMapGeometry,
  WebhookPayload,
  WebhookType,
} from './schemas.ts';
