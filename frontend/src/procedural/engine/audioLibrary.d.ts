export type AudioCategory =
  | 'music'
  | 'sfx'
  | 'ambience'
  | 'narration'
  | 'dialogue'
  | 'voice_profile'
  | 'procedural';

export type LicenceStatus = 'APPROVED' | 'ATTRIBUTION_REQUIRED' | 'REVIEW_REQUIRED' | 'BLOCKED';

export interface AudioLicenceValidation {
  status: LicenceStatus;
  allowedAutoUse: boolean;
  requiresAttribution: boolean;
  reason: string;
  attributionText: string;
}

export interface AudioLibraryAsset {
  id: string;
  name: string;
  category: AudioCategory;
  description: string;
  tags: string[];
  duration: number;
  format: string;
  sampleRate: number;
  channels: number;
  sourceType: string;
  sourceProvider: string;
  sourceUrl?: string;
  creator: string;
  license: string;
  licenseVersion?: string;
  attribution?: string;
  commercialUse?: boolean;
  downloadDate?: string;
  checksum?: string;
  qualityRating: number;
  starred: boolean;
  generatedPrompt?: string;
  generationEngine?: string;
  dataUrl?: string;
  sfxType?: string;
  licenceCheck?: AudioLicenceValidation;
}

export interface VoiceProfile {
  id: string;
  characterId: string;
  engine: 'edge_tts' | 'kokoro' | 'piper' | 'browser_speech';
  model: string;
  voiceId: string;
  fallbackVoiceId?: string;
  kokoroVoice?: string;
  language: string;
  locale: string;
  genderPresentation: string;
  pitch: number;
  speed: number;
  style: string;
  emotionalRange: string[];
  licence: LicenceStatus;
}

export const AUDIO_CATEGORIES: AudioCategory[];
export const LICENCE_STATUS: Record<LicenceStatus, LicenceStatus>;
export const PROCEDURAL_AUDIO_CATALOG: AudioLibraryAsset[];
export const DEFAULT_VOICE_PROFILES: VoiceProfile[];

export function validateAudioLicence(assetOrMeta: Partial<AudioLibraryAsset> | null | undefined): AudioLicenceValidation;
export function getAudioLibrary(): AudioLibraryAsset[];
export function saveAudioLibraryAsset(assetInput: Partial<AudioLibraryAsset> & { name: string }): AudioLibraryAsset;
export function clearAudioLibraryForTests(): void;
export function matchApprovedAudioAssets(
  queryText: string,
  category?: AudioCategory | null,
  limit?: number
): Array<{ asset: AudioLibraryAsset; licenceCheck: AudioLicenceValidation; score: number }>;
export function buildProductionLicenceManifest(usedAudioIds?: string[]): {
  verifiedAllApproved: boolean;
  attributions: string[];
  records: Array<{
    id: string;
    name: string;
    category: string;
    sourceProvider: string;
    license: string;
    status: LicenceStatus;
    allowedAutoUse: boolean;
    attributionText: string;
  }>;
};
export function resolveVoiceProfileForCharacter(speakerRole?: string, characterName?: string): VoiceProfile;
export function synthesizeVoiceWithProviders(opts: {
  text: string;
  profile?: VoiceProfile;
  edgeTtsSynthFn?: ((text: string, voice?: string) => Promise<{ arrayBuffer: ArrayBuffer; voice: string; duration: number }>) | null;
  kokoroUrl?: string;
  piperUrl?: string;
}): Promise<{ arrayBuffer: ArrayBuffer | null; voice: string; engine: string; duration: number }>;
