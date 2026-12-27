/**
 * Browser voice I/O for the showcase:
 * - AsrSession: 16 kHz mono PCM capture -> /api/asr WebSocket -> Aliyun Paraformer realtime.
 * - TtsPlayer: /api/tts mp3 playback + Web Audio RMS level for real Live2D lip-sync.
 */

export interface AsrCallbacks {
  readonly onStarted?: () => void;
  readonly onPartial?: (text: string) => void;
  readonly onFinal?: (text: string) => void;
  readonly onLevel?: (level: number) => void;
  readonly onError?: (message: string) => void;
}

function wsEndpoint(): string {
  const url = new URL('api/asr', document.baseURI);
  url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
  return url.toString();
}

function resampleTo16k(input: Float32Array, inputRate: number): Int16Array {
  if (Math.abs(inputRate - 16000) < 1) {
    const out = new Int16Array(input.length);
    for (let i = 0; i < input.length; i++) {
      out[i] = Math.max(-32768, Math.min(32767, Math.round(input[i] * 32767)));
    }
    return out;
  }
  const ratio = inputRate / 16000;
  const length = Math.max(1, Math.round(input.length / ratio));
  const out = new Int16Array(length);
  for (let i = 0; i < length; i++) {
    const pos = i * ratio;
    const i0 = Math.floor(pos);
    const i1 = Math.min(input.length - 1, i0 + 1);
    const frac = pos - i0;
    const value = input[i0] * (1 - frac) + input[i1] * frac;
    out[i] = Math.max(-32768, Math.min(32767, Math.round(value * 32767)));
  }
  return out;
}

export class AsrSession {
  private ws: WebSocket | null = null;
  private stream: MediaStream | null = null;
  private ctx: AudioContext | null = null;
  private node: AudioWorkletNode | ScriptProcessorNode | null = null;
  private silentGain: GainNode | null = null;
  private source: MediaStreamAudioSourceNode | null = null;
  private pending: Int16Array[] = [];
  private started = false;
  private acc = '';
  private lastPartial = '';
  private sessionGeneration = 0;
  private doneResolver: ((text: string) => void) | null = null;
  private doneTimer: number | undefined;
  private callbacks: AsrCallbacks = {};

  public get active(): boolean {
    return Boolean(this.ws || this.stream);
  }

  public async start(callbacks: AsrCallbacks): Promise<void> {
    await this.cancel();
    const generation = ++this.sessionGeneration;
    this.callbacks = callbacks;
    this.acc = '';
    this.lastPartial = '';
    this.started = false;
    this.pending = [];

    if (!navigator.mediaDevices?.getUserMedia) {
      throw new Error('当前浏览器不支持麦克风录音');
    }
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        channelCount: 1,
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
      },
    });
    if (generation !== this.sessionGeneration) {
      stream.getTracks().forEach((t) => t.stop());
      return;
    }
    this.stream = stream;

    const ws = new WebSocket(wsEndpoint());
    ws.binaryType = 'arraybuffer';
    this.ws = ws;

    ws.addEventListener('message', (event) => {
      if (generation !== this.sessionGeneration) return;
      let msg: Record<string, unknown>;
      try {
        msg = JSON.parse(String(event.data));
      } catch {
        return;
      }
      const text = typeof msg.text === 'string' ? msg.text.trim() : '';
      if (msg.type === 'started') {
        this.started = true;
        callbacks.onStarted?.();
        for (const frame of this.pending.splice(0)) this.sendPcm(frame);
      } else if (msg.type === 'partial' && text) {
        this.lastPartial = text;
        callbacks.onPartial?.([this.acc, text].filter(Boolean).join(' '));
      } else if (msg.type === 'final' && text) {
        this.acc = [this.acc, text].filter(Boolean).join(' ');
        this.lastPartial = '';
        callbacks.onFinal?.(this.acc);
      } else if (msg.type === 'done') {
        const finalText = [this.acc, this.lastPartial].filter(Boolean).join(' ').trim();
        const resolve = this.doneResolver;
        this.doneResolver = null;
        if (this.doneTimer) window.clearTimeout(this.doneTimer);
        this.cleanupAudio();
        resolve?.(finalText);
      } else if (msg.type === 'error') {
        callbacks.onError?.(String(msg.message || '识别失败'));
        const resolve = this.doneResolver;
        this.doneResolver = null;
        if (this.doneTimer) window.clearTimeout(this.doneTimer);
        this.cleanupAudio();
        resolve?.(this.acc);
      }
    });
    ws.addEventListener('error', () => {
      if (generation === this.sessionGeneration) callbacks.onError?.('语音连接中断');
    });
    ws.addEventListener('close', () => {
      if (generation !== this.sessionGeneration) return;
      const resolve = this.doneResolver;
      this.doneResolver = null;
      if (this.doneTimer) window.clearTimeout(this.doneTimer);
      this.cleanupAudio();
      resolve?.(this.acc);
    });

    const ctx = new AudioContext({ sampleRate: 16000 });
    this.ctx = ctx;
    const source = ctx.createMediaStreamSource(stream);
    this.source = source;

    const onSamples = (samples: Float32Array, rms: number) => {
      if (generation !== this.sessionGeneration) return;
      callbacks.onLevel?.(Math.min(1, rms * 6));
      const frame = resampleTo16k(samples, ctx.sampleRate);
      if (this.started && this.ws?.readyState === WebSocket.OPEN) this.sendPcm(frame);
      else if (this.pending.length < 30) this.pending.push(frame);
    };

    try {
      await ctx.audioWorklet.addModule(new URL('voice-worklet.js', document.baseURI).toString());
      if (generation !== this.sessionGeneration) return;
      const node = new AudioWorkletNode(ctx, 'voice-capture', {
        numberOfInputs: 1,
        numberOfOutputs: 1,
        outputChannelCount: [1],
        processorOptions: { blockSize: 1600 },
      });
      node.port.onmessage = (event: MessageEvent<{ samples: Float32Array; rms: number }>) => {
        onSamples(event.data.samples, event.data.rms);
      };
      source.connect(node);
      const silent = ctx.createGain();
      silent.gain.value = 0;
      node.connect(silent);
      silent.connect(ctx.destination);
      this.node = node;
      this.silentGain = silent;
    } catch {
      // Fallback for browsers without AudioWorklet.
      const node = ctx.createScriptProcessor(1600, 1, 1);
      node.onaudioprocess = (event) => {
        const channel = event.inputBuffer.getChannelData(0);
        onSamples(Float32Array.from(channel), 0);
      };
      source.connect(node);
      const silent = ctx.createGain();
      silent.gain.value = 0;
      node.connect(silent);
      silent.connect(ctx.destination);
      this.node = node;
      this.silentGain = silent;
    }
  }

  private sendPcm(frame: Int16Array): void {
    try {
      this.ws?.send(frame.buffer);
    } catch {
      // Ignore a socket that is already closing.
    }
  }

  public stop(): Promise<string> {
    if (!this.ws) return Promise.resolve(this.acc);
    return new Promise((resolve) => {
      this.doneResolver = resolve;
      this.doneTimer = window.setTimeout(() => {
        const text = [this.acc, this.lastPartial].filter(Boolean).join(' ').trim();
        this.doneResolver = null;
        this.cleanupAudio();
        resolve(text);
      }, 3500);
      if (this.ws?.readyState === WebSocket.OPEN) {
        this.ws.send(JSON.stringify({ type: 'finish' }));
      } else {
        this.cleanupAudio();
        resolve(this.acc);
      }
    });
  }

  public async cancel(): Promise<void> {
    this.sessionGeneration++;
    const resolve = this.doneResolver;
    this.doneResolver = null;
    if (this.doneTimer) window.clearTimeout(this.doneTimer);
    this.cleanupAudio();
    resolve?.('');
  }

  private cleanupAudio(): void {
    try { this.node?.disconnect(); } catch { /* ignore */ }
    try { this.source?.disconnect(); } catch { /* ignore */ }
    try { this.silentGain?.disconnect(); } catch { /* ignore */ }
    if (this.node instanceof AudioWorkletNode) {
      try { this.node.port.close(); } catch { /* ignore */ }
    }
    if (this.node instanceof ScriptProcessorNode) this.node.onaudioprocess = null;
    this.node = null;
    this.source = null;
    this.silentGain = null;
    this.stream?.getTracks().forEach((t) => t.stop());
    this.stream = null;
    if (this.ctx) {
      const ctx = this.ctx;
      this.ctx = null;
      void ctx.close().catch(() => {});
    }
    if (this.ws) {
      const ws = this.ws;
      this.ws = null;
      try { ws.close(); } catch { /* ignore */ }
    }
    this.started = false;
    this.pending = [];
    this.callbacks.onLevel?.(0);
  }
}

export interface TtsSpeakOptions {
  readonly onLevel?: (level: number) => void;
  readonly onEnd?: () => void;
}

export class TtsPlayer {
  private readonly audio = new Audio();
  private ctx: AudioContext | null = null;
  private analyser: AnalyserNode | null = null;
  private rafId = 0;
  private objectUrl: string | null = null;
  private generation = 0;

  private setupAnalyser(): AnalyserNode | null {
    if (this.ctx) return this.analyser;
    const Ctor = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return null;
    try {
      const ctx = new Ctor();
      const source = ctx.createMediaElementSource(this.audio);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 512;
      analyser.smoothingTimeConstant = 0.35;
      source.connect(analyser);
      analyser.connect(ctx.destination);
      this.ctx = ctx;
      this.analyser = analyser;
      return analyser;
    } catch {
      return null;
    }
  }

  public async speak(text: string, options: TtsSpeakOptions): Promise<boolean> {
    this.stop();
    const generation = ++this.generation;
    const res = await fetch(new URL('api/tts', document.baseURI).toString(), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text }),
    });
    if (!res.ok) return false;
    const blob = await res.blob();
    if (generation !== this.generation) return false;
    const url = URL.createObjectURL(blob);
    this.objectUrl = url;

    const analyser = this.setupAnalyser();
    if (this.ctx?.state === 'suspended') await this.ctx.resume().catch(() => {});
    this.audio.src = url;
    this.audio.currentTime = 0;
    try {
      await this.audio.play();
    } catch {
      URL.revokeObjectURL(url);
      this.objectUrl = null;
      return false;
    }
    if (generation !== this.generation) return false;

    const finish = () => {
      if (generation !== this.generation) return;
      cancelAnimationFrame(this.rafId);
      options.onLevel?.(0);
      if (this.objectUrl) {
        URL.revokeObjectURL(this.objectUrl);
        this.objectUrl = null;
      }
      options.onEnd?.();
    };
    this.audio.onended = finish;
    this.audio.onerror = finish;

    if (analyser) {
      const data = new Uint8Array(analyser.fftSize);
      const tick = () => {
        if (generation !== this.generation) return;
        analyser.getByteTimeDomainData(data);
        let sum = 0;
        for (let i = 0; i < data.length; i++) {
          const v = (data[i] - 128) / 128;
          sum += v * v;
        }
        const rms = Math.sqrt(sum / data.length);
        options.onLevel?.(Math.min(1, rms * 4.2));
        this.rafId = requestAnimationFrame(tick);
      };
      this.rafId = requestAnimationFrame(tick);
    }
    return true;
  }

  public stop(): void {
    this.generation++;
    cancelAnimationFrame(this.rafId);
    this.audio.onended = null;
    this.audio.onerror = null;
    this.audio.pause();
    this.audio.removeAttribute('src');
    this.audio.load();
    if (this.objectUrl) {
      URL.revokeObjectURL(this.objectUrl);
      this.objectUrl = null;
    }
    if ('speechSynthesis' in window) {
      try { window.speechSynthesis.cancel(); } catch { /* ignore */ }
    }
  }
}
