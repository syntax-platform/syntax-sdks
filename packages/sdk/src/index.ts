export {
  SYNTAX_API_VERSION,
  ModManifestError,
  parseModManifest,
  parseSemver,
  compareSemver,
  satisfiesApiRange,
  type ModKind,
  type ModManifest,
  type RecommendedModRef,
} from './manifest'

export {
  STANDARD_SLOTS,
  defineMod,
  type SyntaxTheme,
  type SyntaxSoundCue,
  type CourseProgress,
  type ModScreen,
  type ModCommand,
  type ModSlotContribution,
  type ModServiceRegistration,
  type ServiceHandle,
  type ModStorage,
  type ModProgressStore,
  type ModToast,
  type ModContext,
  type SyntaxMod,
} from './types'

export {
  bindSyntaxSdkHost,
  useSyntaxTheme,
  playSyntaxSound,
  useService,
  SyntaxSlot,
  type RegisteredSlotEntry,
  type SyntaxSdkHostBridge,
  type SyntaxSlotProps,
} from './hostBridge'

export { HOST_MODULES, MOD_ASSET_RESOLVER, MOD_MANIFEST } from './bundle'
