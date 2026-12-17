export type StyleSkillId =
  | 'video-rick-clips-3d-stickman'
  | 'video-zack-d-3d-explainer'
  | 'video-fern-3d-noir-documentary'
  | 'video-engineered-within-3d-cutaway'
  | 'video-three-d-series-civil-physics'
  | 'video-pixelatepast-blocky-storytime'
  | 'video-guldies-claymation-stopmotion'
  | 'video-zelva-25d-parallax-story'
  | 'video-all-answers-science-paradox'
  | 'video-cgp-grey-stickman-essay'
  | 'video-vox-editorial-explainer'
  | 'video-minutephysics-whiteboard-doodle'
  | 'video-paint-explainer-comic-listicle'
  | 'video-aimkid-rubber-hose-cartoon'
  | 'video-mythic-shadow-puppet-theater'
  | 'video-ghibli-anime-cooking-asmr';

export interface StyleBibleSpec {
  id: StyleSkillId;
  name: string;
  shortLabel: string;
  category: string;
  use3D: boolean;
  renderMode: string;
  characterMode: string;
  skyTopHex: number;
  skyHorizonHex: number;
  groundHex: string;
  inkHex: string;
  accentHex: string;
  bloomStrength: number;
  posterizeFps: number;
  captionMode: string;
  musicStyle: string;
  references: string[];
  directorRules: string;
}

export const DEFAULT_STYLE_SKILL_ID: StyleSkillId;
export const STYLE_BIBLES: Record<StyleSkillId, StyleBibleSpec>;
export const STYLE_BIBLE_LIST: StyleBibleSpec[];

export function getStyleBible(styleSkillId?: string): StyleBibleSpec;
export function inferBestStyleForScript(text?: string): StyleBibleSpec;
