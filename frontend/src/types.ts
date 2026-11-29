export type Orientation = '9:16' | '16:9';
export type CaptionPosition = 'bottom' | 'center' | 'bold';

export interface VoiceOption {
  id: string;
  label: string;
}

export interface StudioSettings {
  channel_name: string;
  providers: {
    ollama: {
      base_url: string;
      enabled: boolean;
      discovered_models?: string[];
      daemon_running?: boolean;
    };
  };
  render_defaults: {
    orientation: Orientation;
    fps: 24 | 30 | 60;
    tts_voice: string;
    caption_enabled?: boolean;
    caption_style?: CaptionPosition;
    title_overlay_enabled?: boolean;
    music_enabled?: boolean;
    voiceover_enabled?: boolean;
    auto_ai_mode?: boolean;
  };
  voice_options?: VoiceOption[];
}
