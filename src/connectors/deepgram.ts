import type { FetchLike } from "../sources/fetcher.js";

export interface DeepgramConnectorOptions {
  connectorUrl?: string;
  voiceModel?: string;
  fetchImpl?: FetchLike;
}

/**
 * Deepgram Aura TTS Connector client routed strictly through Fly Sprites Connector
 * (zero Deepgram API keys inside the Sprite environment).
 */
export class DeepgramConnectorClient {
  private readonly connectorUrl: string;
  private readonly voiceModel: string;
  private readonly fetchImpl: FetchLike;

  constructor(options: DeepgramConnectorOptions = {}) {
    this.connectorUrl = (options.connectorUrl ?? process.env.DEEPGRAM_CONNECTOR_URL ?? "").replace(/\/+$/, "");
    this.voiceModel = options.voiceModel ?? process.env.DEEPGRAM_VOICE_MODEL ?? "aura-asteria-en";
    this.fetchImpl = options.fetchImpl ?? fetch;
  }

  get enabled(): boolean {
    return this.connectorUrl.length > 0;
  }

  async synthesizeBriefingMp3(script: string): Promise<Buffer | null> {
    if (!this.enabled || !script.trim()) return null;
    try {
      const url = `${this.connectorUrl}/v1/speak?model=${encodeURIComponent(this.voiceModel)}&encoding=mp3`;
      const res = await this.fetchImpl(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: script.slice(0, 1800) })
      });
      if (!res.ok) return null;
      const arr = await res.arrayBuffer();
      return Buffer.from(arr);
    } catch {
      return null;
    }
  }
}
