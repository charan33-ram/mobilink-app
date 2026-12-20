import React, { useEffect, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Languages, Mic, MicOff, Volume2, AlertCircle, RotateCcw } from 'lucide-react';
import { PRESET_VOICES, TRANSLATION_LANGUAGES } from '../data/seed';
import {
  base64Pcm16ToFloat32,
  computeRmsLevel,
  downsampleTo16k,
  float32ToBase64Pcm16,
} from '../utils/pcmAudio';

interface TranscriptEntry {
  id: string;
  speaker: 'input' | 'output';
  text: string;
  timestamp: string;
}

interface LiveTranslatePanelProps {
  defaultTargetLang: string;
  onChangePreferredLang: (langCode: string) => void;
}

type ConnectionState = 'idle' | 'connecting' | 'live' | 'error';

export const LiveTranslatePanel: React.FC<LiveTranslatePanelProps> = ({
  defaultTargetLang,
  onChangePreferredLang,
}) => {
  const [targetLang, setTargetLang] = useState(defaultTargetLang || 'hi');
  const [voiceName, setVoiceName] = useState('');
  const [connectionState, setConnectionState] = useState<ConnectionState>('idle');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [micLevel, setMicLevel] = useState(0);
  const [activeVoiceLabel, setActiveVoiceLabel] = useState('Mirror');
  const [transcripts, setTranscripts] = useState<TranscriptEntry[]>([]);

  const wsRef = useRef<WebSocket | null>(null);
  const inputCtxRef = useRef<AudioContext | null>(null);
  const outputCtxRef = useRef<AudioContext | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const processorRef = useRef<ScriptProcessorNode | null>(null);
  const nextStartTimeRef = useRef<number>(0);
  const activeSourcesRef = useRef<Set<AudioBufferSourceNode>>(new Set());
  const sessionActiveRef = useRef<boolean>(false);

  const selectedLangObj = TRANSLATION_LANGUAGES.find((l) => l.code === targetLang);

  const stopScheduledAudio = () => {
    for (const source of activeSourcesRef.current) {
      try {
        source.stop();
      } catch {
        // noop
      }
    }
    activeSourcesRef.current.clear();
    if (outputCtxRef.current) nextStartTimeRef.current = outputCtxRef.current.currentTime;
  };

  const cleanupSession = (nextState: ConnectionState = 'idle') => {
    sessionActiveRef.current = false;
    stopScheduledAudio();
    if (processorRef.current) {
      processorRef.current.onaudioprocess = null;
      try { processorRef.current.disconnect(); } catch { /* noop */ }
      processorRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (inputCtxRef.current) {
      inputCtxRef.current.close().catch(() => {});
      inputCtxRef.current = null;
    }
    if (outputCtxRef.current) {
      outputCtxRef.current.close().catch(() => {});
      outputCtxRef.current = null;
    }
    if (wsRef.current) {
      try { wsRef.current.close(); } catch { /* noop */ }
      wsRef.current = null;
    }
    setMicLevel(0);
    setConnectionState(nextState);
  };

  useEffect(() => {
    return () => cleanupSession('idle');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const appendTranscript = (speaker: 'input' | 'output', chunk: string) => {
    const cleaned = chunk.trim();
    if (!cleaned) return;
    const now = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
    setTranscripts((prev) => {
      const last = prev[prev.length - 1];
      if (last && last.speaker === speaker && last.text.length < 220) {
        const updated = [...prev];
        updated[updated.length - 1] = {
          ...last,
          text: `${last.text}${chunk.startsWith(' ') || last.text.endsWith(' ') ? '' : ' '}${cleaned}`,
        };
        return updated;
      }
      return [...prev, { id: `${speaker}-${Date.now()}`, speaker, text: cleaned, timestamp: now }].slice(-18);
    });
  };

  const playPcm24kChunk = (base64Audio: string) => {
    const ctx = outputCtxRef.current;
    if (!ctx) return;
    const floatData = base64Pcm16ToFloat32(base64Audio);
    if (floatData.length === 0) return;
    const buffer = ctx.createBuffer(1, floatData.length, 24000);
    buffer.getChannelData(0).set(floatData);
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.connect(ctx.destination);
    const startAt = Math.max(ctx.currentTime, nextStartTimeRef.current);
    source.start(startAt);
    nextStartTimeRef.current = startAt + buffer.duration;
    activeSourcesRef.current.add(source);
    source.onended = () => activeSourcesRef.current.delete(source);
  };

  const startTranslation = async () => {
    setErrorMessage(null);
    setConnectionState('connecting');
    try {
      if (!navigator.mediaDevices?.getUserMedia) {
        throw new Error('Microphone capture is not supported in this browser.');
      }
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
      });
      streamRef.current = stream;
      const inputAudioCtx = new AudioContext({ sampleRate: 16000 });
      const outputAudioCtx = new AudioContext({ sampleRate: 24000 });
      inputCtxRef.current = inputAudioCtx;
      outputCtxRef.current = outputAudioCtx;
      nextStartTimeRef.current = outputAudioCtx.currentTime;

      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const params = new URLSearchParams({ targetLang });
      if (voiceName) params.set('voice', voiceName);

      const ws = new WebSocket(`${protocol}//${window.location.host}/ws/live-translate?${params.toString()}`);
      wsRef.current = ws;

      ws.onopen = () => {
        sessionActiveRef.current = true;
        const source = inputAudioCtx.createMediaStreamSource(stream);
        const processor = inputAudioCtx.createScriptProcessor(4096, 1, 1);
        processorRef.current = processor;
        processor.onaudioprocess = (event) => {
          if (!sessionActiveRef.current || ws.readyState !== WebSocket.OPEN) return;
          const rawChannel = event.inputBuffer.getChannelData(0);
          setMicLevel(computeRmsLevel(rawChannel));
          const pcm16k = downsampleTo16k(rawChannel, inputAudioCtx.sampleRate);
          ws.send(JSON.stringify({ audio: float32ToBase64Pcm16(pcm16k) }));
        };
        source.connect(processor);
        processor.connect(inputAudioCtx.destination);
      };

      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(event.data);
          if (msg.type === 'ready') {
            setActiveVoiceLabel(msg.voiceName || 'Mirror');
            setConnectionState('live');
          } else if (msg.type === 'audio' && typeof msg.audio === 'string') {
            playPcm24kChunk(msg.audio);
          } else if (msg.type === 'inputTranscript' && typeof msg.text === 'string') {
            appendTranscript('input', msg.text);
          } else if (msg.type === 'outputTranscript' && typeof msg.text === 'string') {
            appendTranscript('output', msg.text);
          } else if (msg.type === 'interrupted') {
            stopScheduledAudio();
          } else if (msg.type === 'error') {
            setErrorMessage(msg.message || 'Live translation error.');
            cleanupSession('error');
          } else if (msg.type === 'closed') {
            cleanupSession('idle');
          }
        } catch {
          // noop
        }
      };

      ws.onerror = () => {
        setErrorMessage('Unable to reach the live translation WebSocket bridge.');
        cleanupSession('error');
      };
      ws.onclose = () => {
        if (sessionActiveRef.current) cleanupSession('idle');
      };
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Unable to start translation.');
      cleanupSession('error');
    }
  };

  return (
    <section
      aria-label="Live Speech-to-Speech Translation"
      className="surface-obsidian rounded-2xl p-6"
    >
      <div className="flex flex-wrap items-start justify-between gap-4 pb-5 border-b border-[#27272E]">
        <div>
          <div className="flex items-center gap-2">
            <Languages className="w-5 h-5 text-[#D4AF37]" aria-hidden="true" />
            <h2 className="text-lg font-semibold text-[#F5F2EB]">Live Speech-to-Speech Translator</h2>
          </div>
          <p className="mt-1 text-sm text-[#A1A1AA] max-w-xl">
            Instant voice translation between Captains and Riders across regional and global languages.
          </p>
        </div>
        <span className="text-xs text-[#D4AF37] tabular-nums">
          {connectionState === 'live'
            ? `Live · ${selectedLangObj?.label ?? targetLang} · ${activeVoiceLabel}`
            : connectionState === 'connecting'
              ? 'Connecting…'
              : connectionState === 'error'
                ? 'Error · Stopped'
                : 'Ready · Standby'}
        </span>
      </div>

      <div className="mt-5 grid grid-cols-1 md:grid-cols-12 gap-4 items-end">
        <div className="md:col-span-5">
          <label htmlFor="translate-target-lang" className="block text-xs font-medium text-[#A1A1AA] mb-1.5">
            Target Output Language
          </label>
          <select
            id="translate-target-lang"
            value={targetLang}
            onChange={(e) => {
              setTargetLang(e.target.value);
              onChangePreferredLang(e.target.value);
              if (connectionState === 'live' || connectionState === 'connecting') cleanupSession('idle');
            }}
            className="w-full h-11 px-3 rounded-xl border border-[#2C2C35] bg-[#0B0B0E] text-sm text-[#F5F2EB] focus:outline-none focus-visible:border-[#D4AF37]"
          >
            {TRANSLATION_LANGUAGES.map((lang) => (
              <option key={lang.code} value={lang.code}>
                {lang.label} — {lang.nativeLabel}
              </option>
            ))}
          </select>
        </div>

        <div className="md:col-span-4">
          <label htmlFor="translate-voice" className="block text-xs font-medium text-[#A1A1AA] mb-1.5">
            Interpreter Voice
          </label>
          <select
            id="translate-voice"
            value={voiceName}
            onChange={(e) => {
              setVoiceName(e.target.value);
              if (connectionState === 'live' || connectionState === 'connecting') cleanupSession('idle');
            }}
            className="w-full h-11 px-3 rounded-xl border border-[#2C2C35] bg-[#0B0B0E] text-sm text-[#F5F2EB] focus:outline-none focus-visible:border-[#D4AF37]"
          >
            {PRESET_VOICES.map((voice) => (
              <option key={voice.id || 'mirror'} value={voice.id}>
                {voice.label}
              </option>
            ))}
          </select>
        </div>

        <div className="md:col-span-3 flex items-center gap-2">
          <motion.button
            type="button"
            whileHover={{ scale: 1.02 }}
            whileTap={{ scale: 0.96 }}
            onClick={() =>
              connectionState === 'live' || connectionState === 'connecting'
                ? cleanupSession('idle')
                : startTranslation()
            }
            className={`relative flex-1 h-11 px-4 rounded-xl text-sm inline-flex items-center justify-center gap-2 whitespace-nowrap ${
              connectionState === 'live' || connectionState === 'connecting'
                ? 'bg-[#DC2626] text-white font-semibold hover:bg-[#B91C1C]'
                : 'btn-gold-gloss'
            }`}
          >
            {connectionState === 'live' && (
              <span className="pointer-events-none absolute inset-0 rounded-xl border border-[#FCA5A5]/60 animate-radar-ripple" />
            )}
            {connectionState === 'live' || connectionState === 'connecting' ? (
              <>
                <MicOff className="w-4 h-4" aria-hidden="true" />
                Stop
              </>
            ) : (
              <>
                <Mic className="w-4 h-4" aria-hidden="true" />
                Start Translating
              </>
            )}
          </motion.button>
          {transcripts.length > 0 && (
            <button
              type="button"
              onClick={() => setTranscripts([])}
              aria-label="Clear transcripts"
              className="h-11 w-11 rounded-xl btn-obsidian-gloss inline-flex items-center justify-center shrink-0"
            >
              <RotateCcw className="w-4 h-4" aria-hidden="true" />
            </button>
          )}
        </div>
      </div>

      <div className="mt-4 flex items-center gap-3">
        <Volume2 className={`w-4 h-4 shrink-0 ${connectionState === 'live' ? 'text-[#F0CE68]' : 'text-[#A1A1AA]'}`} aria-hidden="true" />
        <div className="flex items-end gap-0.5 h-4 shrink-0" aria-hidden="true">
          {[0, 0.15, 0.3, 0.1, 0.25].map((delay, i) => (
            <span
              key={i}
              className={`w-1 rounded-full ${connectionState === 'live' ? 'bg-[#F0CE68] eq-bar' : 'bg-[#2C2C35] h-1.5'}`}
              style={
                connectionState === 'live'
                  ? { height: `${Math.max(35, Math.min(100, micLevel * 180 + 35))}%`, animationDelay: `${delay}s` }
                  : undefined
              }
            />
          ))}
        </div>
        <div className="flex-1 h-2 bg-[#1F1F26] rounded-full overflow-hidden">
          <div
            className="h-full bg-gradient-to-r from-[#D4AF37] to-[#F0CE68] transition-transform duration-100 origin-left"
            style={{ transform: `scaleX(${connectionState === 'live' ? Math.max(0.03, micLevel) : 0})` }}
          />
        </div>
        <span className="text-xs text-[#71717A] tabular-nums whitespace-nowrap">
          {connectionState === 'live' ? '16 kHz → 24 kHz audio' : 'Mic idle'}
        </span>
      </div>

      {errorMessage && (
        <div
          role="alert"
          className="mt-4 p-3 rounded-xl bg-[#2A1111] border border-[#7F1D1D] text-sm text-[#FCA5A5] flex items-start gap-2.5"
        >
          <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" aria-hidden="true" />
          <span>{errorMessage}</span>
        </div>
      )}

      <div className="mt-5 border-t border-[#27272E] pt-4">
        <div className="flex items-center justify-between mb-3">
          <h3 className="text-sm font-semibold text-[#F5F2EB]">Live Transcript</h3>
          <span className="text-xs text-[#71717A]">Source · {selectedLangObj?.label ?? targetLang}</span>
        </div>

        {transcripts.length === 0 ? (
          <div className="py-6 text-center rounded-xl bg-[#0B0B0E] border border-dashed border-[#2C2C35] px-4">
            <p className="text-sm text-[#A1A1AA]">
              Speak naturally to translate pickup points, arrival updates, or safety messages in real time.
            </p>
          </div>
        ) : (
          <div className="space-y-3 max-h-64 overflow-y-auto pr-1">
            <AnimatePresence initial={false}>
              {transcripts.map((entry) => (
                <motion.div
                  key={entry.id}
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.25 }}
                  className="pb-3 border-b border-[#27272E] last:border-b-0 last:pb-0"
                >
                  <div className="text-xs text-[#71717A]">
                    {entry.speaker === 'input' ? 'Spoken' : `Translated (${selectedLangObj?.label ?? targetLang})`} ·{' '}
                    <span className="font-mono tabular-nums">{entry.timestamp}</span>
                  </div>
                  <p className={`mt-1 text-sm ${entry.speaker === 'output' ? 'text-[#F0CE68] font-medium' : 'text-[#F5F2EB]'}`}>
                    {entry.text}
                  </p>
                </motion.div>
              ))}
            </AnimatePresence>
          </div>
        )}
      </div>
    </section>
  );
};
