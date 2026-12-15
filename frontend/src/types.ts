export type Orientation = '9:16' | '16:9';
export type CaptionPosition = 'bottom' | 'center' | 'bold';

export interface VoiceOption {
  id: string;
  label: string;
}

export type AiRoutingMode = 'auto_hybrid' | 'gemini_priority' | 'ollama_priority';

export interface StudioSettings {
  channel_name: string;
  providers: {
    routing_mode?: AiRoutingMode;
    preferred_model?: string;
    ollama: {
      base_url: string;
      enabled: boolean;
      discovered_models?: string[];
      daemon_running?: boolean;
    };
    openai?: {
      api_key?: string;
      image_model?: 'gpt-image-1' | 'dall-e-3';
      enabled?: boolean;
      auto_backdrop?: boolean;
    };
    cloud_ai?: {
      provider: 'gemini' | 'groq' | 'openrouter' | 'openai_compat';
      api_key?: string;
      model?: string;
      base_url?: string;
      enabled?: boolean;
    };
  };
  render_defaults: {
    orientation: Orientation;
    fps: 24 | 30 | 60;
    tts_voice: string;
    tts_speed?: number;
    caption_enabled?: boolean;
    caption_style?: CaptionPosition;
    title_overlay_enabled?: boolean;
    music_enabled?: boolean;
    voiceover_enabled?: boolean;
    auto_ai_mode?: boolean;
  };
  voice_options?: VoiceOption[];
}
