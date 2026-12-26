import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Bot,
  CheckCircle2,
  Mic,
  MicOff,
  Radio,
  Send,
  Volume2,
  VolumeX,
  X,
  XCircle,
  Zap,
} from 'lucide-react';
import { EChart } from './EChart';
import {
  buildHighlightCandidates,
  clearMicroHighlight,
  emitMicroHighlight,
  findMicroHighlightInTail,
} from '../../utils/microHighlight';
import './assistant.css';

const SPEECH_LANGUAGES = [
  { code: 'en-US', label: 'English' },
  { code: 'te-IN', label: 'Telugu (తెలుగు)' },
];

const API_BASE = (() => {
  const explicit = (import.meta.env.VITE_BACKEND_URL || '').trim();
  if (explicit) return explicit.replace(/\/$/, '');
  const apiUrl = (import.meta.env.VITE_API_URL || '').trim();
  if (apiUrl) {
    try {
      return new URL(apiUrl).origin;
    } catch {
      // ignore invalid URL
    }
  }
  return 'http://127.0.0.1:8000';
})();

function getApiUrl(path) {
  return API_BASE ? `${API_BASE}${path}` : path;
}

function getWsUrl(path) {
  if (API_BASE) {
    const url = new URL(API_BASE);
    url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
    return `${url.origin}${path}`;
  }
  const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${proto}//${window.location.host}${path}`;
}

function float32ToPcm16Base64(float32) {
  const buf = new ArrayBuffer(float32.length * 2);
  const view = new DataView(buf);
  for (let i = 0; i < float32.length; i++) {
    const s = Math.max(-1, Math.min(1, float32[i]));
    view.setInt16(i * 2, s < 0 ? s * 0x8000 : s * 0x7fff, true);
  }
  const bytes = new Uint8Array(buf);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function pcm16Base64ToFloat32(b64) {
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  const view = new DataView(bytes.buffer);
  const out = new Float32Array(bytes.length / 2);
  for (let i = 0; i < out.length; i++) {
    out[i] = view.getInt16(i * 2, true) / 0x8000;
  }
  return out;
}

function cleanTextForSpeech(text) {
  return String(text || '')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/[`*_~#>]/g, ' ')
    .replace(/^\s*[-•]\s+/gm, '')
    .replace(/\bAPDPMS\b/gi, 'A P D P M S')
    .replace(/\s+/g, ' ')
    .trim();
}

function pickSmoothVoice(voices, lang) {
  if (!Array.isArray(voices) || voices.length === 0) return null;
  const target = String(lang || 'en-US').toLowerCase();
  const base = target.split('-')[0];

  const matching = voices.filter((v) => {
    const vl = String(v.lang || '').toLowerCase();
    return vl === target || vl.startsWith(`${base}-`) || vl === base;
  });
  const pool = matching.length > 0 ? matching : voices;

  const scoreVoice = (v) => {
    const name = String(v.name || '').toLowerCase();
    const vl = String(v.lang || '').toLowerCase();
    let score = 0;
    if (vl === target) score += 20;
    if (name.includes('natural') || name.includes('neural')) score += 60;
    if (name.includes('online')) score += 40;
    if (name.includes('google')) score += 35;
    if (
      name.includes('aria') ||
      name.includes('jenny') ||
      name.includes('samantha') ||
      name.includes('ava') ||
      name.includes('neerja') ||
      name.includes('female')
    ) {
      score += 25;
    }
    if (name.includes('zira')) score += 10;
    if (name.includes('david') || name.includes('mark')) score -= 10;
    return score;
  };

  return [...pool].sort((a, b) => scoreVoice(b) - scoreVoice(a))[0] || null;
}

function CivitRobot({ state = 'idle', size = 44 }) {
  // state: 'idle' | 'connecting' | 'listening' | 'speaking' | 'muted'
  const isSpeaking = state === 'speaking';
  const isListening = state === 'listening';
  return (
    <div className={`civit-robot-wrap state-${state}`} style={{ width: size, height: size }}>
      <svg
        viewBox="0 0 64 64"
        width={size}
        height={size}
        className="civit-robot-svg"
        aria-hidden="true"
      >
        <defs>
          <linearGradient id="civitHeadGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#334155" />
            <stop offset="100%" stopColor="#1e293b" />
          </linearGradient>
          <linearGradient id="civitHatGrad" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#fbbf24" />
            <stop offset="100%" stopColor="#f59e0b" />
          </linearGradient>
        </defs>

        {/* Antenna Beacon */}
        <line x1="32" y1="6" x2="32" y2="12" stroke="#b45309" strokeWidth="2.2" strokeLinecap="round" />
        <circle cx="32" cy="5.5" r="2.8" className="civit-antenna-dot" />

        {/* Soft Headset Ear Cups */}
        <rect x="9.5" y="29" width="4.5" height="12" rx="2.2" fill="#475569" />
        <rect x="50" y="29" width="4.5" height="12" rx="2.2" fill="#475569" />

        {/* Robot Head (Slate-Navy theme, not white, not harsh black) */}
        <rect x="13.5" y="20" width="37" height="32" rx="12" fill="url(#civitHeadGrad)" stroke="#475569" strokeWidth="1.2" />

        {/* Civil Engineer Yellow Hard Hat */}
        <path
          d="M14.5 23.5c0-8 7.5-12.5 17.5-12.5s17.5 4.5 17.5 12.5H14.5z"
          fill="url(#civitHatGrad)"
        />
        <rect x="29.5" y="11" width="5" height="9" rx="2.5" fill="#fde68a" opacity="0.9" />
        <rect x="11" y="22" width="42" height="3.6" rx="1.8" fill="#d97706" />

        {/* Friendly Digital Faceplate */}
        <rect x="18" y="27.5" width="28" height="18.5" rx="7" fill="#0f172a" stroke="#334155" strokeWidth="1" />

        {/* Expressive Friendly Eyes */}
        {isSpeaking || isListening ? (
          <>
            <circle cx="25.5" cy="34.5" r="2.8" className="civit-eye" />
            <circle cx="38.5" cy="34.5" r="2.8" className="civit-eye" />
            <circle cx="26.4" cy="33.5" r="0.9" fill="#e0f2fe" opacity="0.9" />
            <circle cx="39.4" cy="33.5" r="0.9" fill="#e0f2fe" opacity="0.9" />
          </>
        ) : (
          <>
            <circle cx="25.5" cy="34.5" r="2.6" className="civit-eye" />
            <circle cx="38.5" cy="34.5" r="2.6" className="civit-eye" />
            <circle cx="26.3" cy="33.6" r="0.8" fill="#e0f2fe" opacity="0.85" />
            <circle cx="39.3" cy="33.6" r="0.8" fill="#e0f2fe" opacity="0.85" />
          </>
        )}

        {/* Friendly Smile / Calm Speaking Indicator */}
        {isSpeaking ? (
          <path
            d="M26.5 41.2 Q32 45.2 37.5 41.2"
            fill="none"
            stroke="#38bdf8"
            strokeWidth="2.3"
            strokeLinecap="round"
            className="civit-mouth-speaking"
          />
        ) : (
          <path
            d="M26.5 41.2 Q32 44.2 37.5 41.2"
            fill="none"
            stroke="#94a3b8"
            strokeWidth="2"
            strokeLinecap="round"
            className="civit-mouth-idle"
          />
        )}
      </svg>
    </div>
  );
}

export function AssistantPanel({ context, onExecuteActions, onDataMutated }) {
  const [isOpen, setIsOpen] = useState(false);
  const [dockExpanded, setDockExpanded] = useState(false);
  const [dockPinned, setDockPinned] = useState(false);
  const [dockMinimized, setDockMinimized] = useState(false);
  const [messages, setMessages] = useState([
    {
      id: 'welcome',
      role: 'assistant',
      text: 'Welcome to the APDPMS Scrutiny Assistant. Ask me for an executive overview, scrutiny metrics, SLA compliance, or team performance—or instruct me to filter data, navigate pages, and update records.',
    },
  ]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [autoSpeak, setAutoSpeak] = useState(true);
  const [language, setLanguage] = useState('en-US');
  const [listeningDictation, setListeningDictation] = useState(false);
  const [micMuted, setMicMuted] = useState(false);
  const [liveConnected, setLiveConnected] = useState(false);
  const [liveConnecting, setLiveConnecting] = useState(false);
  const [liveStatus, setLiveStatus] = useState('');

  const conversationIdRef = useRef(undefined);
  const interactionIdRef = useRef(undefined);
  const endRef = useRef(null);

  const wsRef = useRef(null);
  const audioCtxRef = useRef(null);
  const playCtxRef = useRef(null);
  const micStreamRef = useRef(null);
  const processorRef = useRef(null);
  const nextPlayTimeRef = useRef(0);
  const activeAudioSourcesRef = useRef([]);
  const liveConnectingRef = useRef(false);
  const micMutedRef = useRef(false);
  const recognitionRef = useRef(null);
  const voicesRef = useRef([]);
  const dockHoverTimerRef = useRef(null);
  const onExecuteActionsRef = useRef(onExecuteActions);
  const onDataMutatedRef = useRef(onDataMutated);
  onExecuteActionsRef.current = onExecuteActions;
  onDataMutatedRef.current = onDataMutated;

  useEffect(() => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return undefined;
    const loadVoices = () => {
      voicesRef.current = window.speechSynthesis.getVoices() || [];
    };
    loadVoices();
    window.speechSynthesis.addEventListener?.('voiceschanged', loadVoices);
    return () => {
      window.speechSynthesis.removeEventListener?.('voiceschanged', loadVoices);
    };
  }, []);

  useEffect(() => {
    if (isOpen) {
      endRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages, loading, isOpen]);

  useEffect(() => {
    if (!wsRef.current || wsRef.current.readyState !== WebSocket.OPEN) return undefined;
    const timer = setTimeout(() => {
      if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
        wsRef.current.send(
          JSON.stringify({ type: 'context', context: { ...context, language } })
        );
      }
    }, 150);
    return () => clearTimeout(timer);
  }, [context, language]);

  const speakText = (text) => {
    if (!autoSpeak || typeof window === 'undefined' || !('speechSynthesis' in window)) {
      return;
    }
    const clean = cleanTextForSpeech(text);
    if (!clean) return;

    const synth = window.speechSynthesis;
    synth.cancel();

    const voices = voicesRef.current.length ? voicesRef.current : synth.getVoices();
    const chosenVoice = pickSmoothVoice(voices, language);

    // Split into natural sentence chunks to avoid Chrome's long-utterance cutoff
    const chunks = clean.match(/[^.!?]+[.!?]*\s*/g) || [clean];
    for (const part of chunks) {
      const trimmed = part.trim();
      if (!trimmed) continue;
      const utter = new SpeechSynthesisUtterance(trimmed);
      utter.lang = chosenVoice?.lang || language;
      if (chosenVoice) utter.voice = chosenVoice;
      utter.rate = 0.98;
      utter.pitch = 1.02;
      utter.volume = 0.95;
      synth.speak(utter);
    }
  };

const WALKTHROUGH_ORDER = ['filters', 'kpis', 'proposals', 'issues', 'employees', 'permits', 'tracking'];

function detectWalkthroughSection(text, currentSection) {
  const tail = String(text || '').slice(-140).toLowerCase();
  if (!tail) return null;

  // Use specific, unambiguous section cues so words like "permit type" inside "Top Filters" don't jump ahead
  let candidate = null;
  if (tail.includes('file tracking') || tail.includes('file-wise') || tail.includes('at the bottom')) {
    candidate = 'tracking';
  } else if (tail.includes('permit types') || tail.includes('permit distribution') || tail.includes('split between building')) {
    candidate = 'permits';
  } else if (tail.includes('team performance') || tail.includes('employee performance') || tail.includes('each team member')) {
    candidate = 'employees';
  } else if (tail.includes('common issues') || tail.includes('issue-wise') || tail.includes('get stuck')) {
    candidate = 'issues';
  } else if (tail.includes('proposal categories') || tail.includes('kinds of building') || tail.includes('applying for')) {
    candidate = 'proposals';
  } else if (tail.includes('summary cards') || tail.includes('five cards') || tail.includes('5 cards')) {
    candidate = 'kpis';
  } else if (tail.includes('top filters') || tail.includes('filter the whole') || tail.includes('filter everything')) {
    candidate = 'filters';
  }

  if (!candidate) return null;
  if (!currentSection) return candidate;

  const curIdx = WALKTHROUGH_ORDER.indexOf(currentSection);
  const nextIdx = WALKTHROUGH_ORDER.indexOf(candidate);
  // Only move forward (at most +1 or +2 steps) to prevent jumping from Filters straight to Permits
  if (nextIdx > curIdx && nextIdx <= curIdx + 2) {
    return candidate;
  }
  return null;
}

  const lastWalkthroughSyncRef = useRef(null);
  const walkthroughActiveRef = useRef(false);
  const lastMicroKeyRef = useRef(null);
  const highlightCandidates = useMemo(() => buildHighlightCandidates(context), [context]);
  const highlightCandidatesRef = useRef(highlightCandidates);
  highlightCandidatesRef.current = highlightCandidates;

  const syncMicroHighlightFromText = (text) => {
    if (walkthroughActiveRef.current) return;
    const hit = findMicroHighlightInTail(text, highlightCandidatesRef.current);
    if (hit && hit.key !== lastMicroKeyRef.current) {
      lastMicroKeyRef.current = hit.key;
      emitMicroHighlight(hit);
    }
  };

  const appendLiveTranscript = (role, chunk) => {
    setMessages((prev) => {
      const last = prev[prev.length - 1];
      if (last && last.role === role && last.streaming) {
        const needsSpace =
          last.text.length > 0 &&
          !last.text.endsWith(' ') &&
          !chunk.startsWith(' ') &&
          !/^[.,!?;:]/.test(chunk);
        const nextText = last.text + (needsSpace ? ' ' : '') + chunk;
        if (role === 'assistant') {
          if (walkthroughActiveRef.current) {
            const sec = detectWalkthroughSection(nextText, lastWalkthroughSyncRef.current);
            if (sec && sec !== lastWalkthroughSyncRef.current) {
              lastWalkthroughSyncRef.current = sec;
              window.dispatchEvent(new CustomEvent('bhoomi:walkthrough-sync', { detail: { section: sec } }));
            }
          }
          syncMicroHighlightFromText(nextText);
        }
        const updated = {
          ...last,
          text: nextText,
        };
        return [...prev.slice(0, -1), updated];
      }
      if (role === 'assistant') {
        if (walkthroughActiveRef.current) {
          const sec = detectWalkthroughSection(chunk, lastWalkthroughSyncRef.current);
          if (sec && sec !== lastWalkthroughSyncRef.current) {
            lastWalkthroughSyncRef.current = sec;
            window.dispatchEvent(new CustomEvent('bhoomi:walkthrough-sync', { detail: { section: sec } }));
          }
        }
        syncMicroHighlightFromText(chunk);
      }
      const finalized = prev.map((m) => (m.streaming ? { ...m, streaming: false } : m));
      return [
        ...finalized,
        {
          id: `lv_${role}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          role,
          text: chunk.trimStart(),
          streaming: true,
        },
      ];
    });
  };

  const finalizeStreamingMessages = () => {
    setMessages((prev) =>
      prev.some((m) => m.streaming)
        ? prev.map((m) => (m.streaming ? { ...m, streaming: false } : m))
        : prev
    );
  };

  const sendMessage = async (textOverride) => {
    const query = (textOverride ?? input).trim();
    if (!query || loading) return;

    setIsOpen(true);
    setInput('');
    setMessages((prev) => [...prev, { id: `u_${Date.now()}`, role: 'user', text: query }]);
    setLoading(true);

    try {
      const res = await fetch(getApiUrl('/api/assistant/chat'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: query,
          conversation_id: conversationIdRef.current,
          previous_interaction_id: interactionIdRef.current,
          context: { ...context, language },
        }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({ detail: 'Request failed' }));
        throw new Error(err.detail || 'Assistant request failed');
      }
      const data = await res.json();
      conversationIdRef.current = data.conversation_id;
      if (data.interaction_id) {
        interactionIdRef.current = data.interaction_id;
      }

      if (data.actions?.length && onExecuteActions) {
        onExecuteActions(data.actions);
      }
      if (data.message) {
        syncMicroHighlightFromText(data.message);
        setTimeout(() => {
          lastMicroKeyRef.current = null;
          clearMicroHighlight();
        }, 4500);
      }

      const hasChatArtifact = Boolean(data.chart || data.pending_confirmation);
      const hasDashboardAction = Array.isArray(data.actions) && data.actions.length > 0;
      if (hasChatArtifact) {
        setIsOpen(true);
        setDockExpanded(false);
      } else if (hasDashboardAction) {
        setIsOpen(false);
        setDockPinned(false);
        setDockExpanded(false);
        setDockMinimized(true);
      }

      setMessages((prev) => [
        ...prev,
        {
          id: `a_${Date.now()}`,
          role: 'assistant',
          text: data.message,
          chart: data.chart,
          actions: data.actions,
          pendingConfirmation: data.pending_confirmation,
          dataAsOf: data.data_as_of,
        },
      ]);
      speakText(data.message);
    } catch (err) {
      setMessages((prev) => [
        ...prev,
        {
          id: `e_${Date.now()}`,
          role: 'assistant',
          isError: true,
          text: err instanceof Error ? err.message : 'Failed to reach assistant',
        },
      ]);
    } finally {
      setLoading(false);
    }
  };

  const handleConfirmAction = async (msgId, confirmation, approved) => {
    try {
      const res = await fetch(getApiUrl('/api/assistant/confirm'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          confirmation_id: confirmation.confirmation_id,
          approved,
        }),
      });
      const result = await res.json();
      setMessages((prev) =>
        prev.map((m) =>
          m.id === msgId
            ? {
              ...m,
              pendingConfirmation: null,
              confirmationResult: result.message || (approved ? 'Confirmed' : 'Cancelled'),
            }
            : m
        )
      );
      if (approved && result.executed && onDataMutated) {
        onDataMutated();
      }
      speakText(result.message || 'Done.');
    } catch {
      // ignore
    }
  };

  const toggleDictation = () => {
    if (liveConnected) {
      toggleMicMute();
      return;
    }
    const SpeechRecognition =
      window.SpeechRecognition || window.webkitSpeechRecognition;

    if (!SpeechRecognition) {
      setIsOpen(true);
      alert('Browser SpeechRecognition is not supported here. Try Chrome/Edge or Live Voice.');
      return;
    }

    if (listeningDictation) {
      recognitionRef.current?.stop();
      setListeningDictation(false);
      return;
    }
    setIsOpen(true);
    const rec = new SpeechRecognition();
    recognitionRef.current = rec;
    rec.lang = language;
    rec.interimResults = false;
    setListeningDictation(true);
    rec.onresult = (event) => {
      const transcript = event.results[0][0].transcript;
      setListeningDictation(false);
      void sendMessage(transcript);
    };
    rec.onerror = () => setListeningDictation(false);
    rec.onend = () => {
      recognitionRef.current = null;
      setListeningDictation(false);
    };
    rec.start();
  };

  const toggleMicMute = () => {
    const nextMuted = !micMutedRef.current;
    micMutedRef.current = nextMuted;
    setMicMuted(nextMuted);

    if (micStreamRef.current) {
      micStreamRef.current.getAudioTracks().forEach((track) => {
        track.enabled = !nextMuted;
      });
    }
    if (listeningDictation && nextMuted) {
      recognitionRef.current?.stop();
      setListeningDictation(false);
    }
    if (liveConnected) {
      setLiveStatus(nextMuted ? 'Muted' : 'Listening...');
    }
  };

  const clearActiveAudioSources = () => {
    for (const src of activeAudioSourcesRef.current) {
      try {
        src.stop();
        src.disconnect();
      } catch {
        // ignore already-stopped sources
      }
    }
    activeAudioSourcesRef.current = [];
  };

  const stopLiveVoice = (preserveStatus = false) => {
    liveConnectingRef.current = false;
    setLiveConnecting(false);
    clearActiveAudioSources();
    processorRef.current?.disconnect();
    processorRef.current = null;
    micStreamRef.current?.getTracks().forEach((t) => t.stop());
    micStreamRef.current = null;
    wsRef.current?.close();
    wsRef.current = null;
    audioCtxRef.current?.close();
    audioCtxRef.current = null;
    playCtxRef.current?.close();
    playCtxRef.current = null;
    micMutedRef.current = false;
    setMicMuted(false);
    setLiveConnected(false);
    setDockMinimized(false);
    if (!preserveStatus) {
      setLiveStatus('');
      setDockExpanded(false);
    }
  };

  const toggleLiveVoice = async () => {
    if (liveConnected || liveConnectingRef.current) {
      stopLiveVoice();
      return;
    }
    liveConnectingRef.current = true;
    setLiveConnecting(true);
    window.speechSynthesis?.cancel();
    try {
      setLiveStatus('Connecting...');
      const ws = new WebSocket(
        getWsUrl(`/api/voice/live?language=${encodeURIComponent(language)}`)
      );
      wsRef.current = ws;

      const audioCtx = new AudioContext({ sampleRate: 16000 });
      if (audioCtx.state === 'suspended') {
        await audioCtx.resume();
      }
      audioCtxRef.current = audioCtx;
      const playCtx = new AudioContext({ sampleRate: 24000, latencyHint: 'interactive' });
      if (playCtx.state === 'suspended') {
        await playCtx.resume();
      }
      playCtxRef.current = playCtx;
      nextPlayTimeRef.current = playCtx.currentTime;

      ws.onopen = () => {
        ws.send(
          JSON.stringify({ type: 'context', context: { ...context, language } })
        );
      };

      ws.onmessage = async (event) => {
        const msg = JSON.parse(event.data);
        if (msg.type === 'ready') {
          liveConnectingRef.current = false;
          setLiveConnecting(false);
          setLiveConnected(true);
          setLiveStatus('Listening...');
          const stream = await navigator.mediaDevices.getUserMedia({
            audio: {
              echoCancellation: true,
              noiseSuppression: true,
              autoGainControl: true,
              channelCount: 1,
            },
          });
          stream.getAudioTracks().forEach((track) => {
            track.enabled = !micMutedRef.current;
          });
          micStreamRef.current = stream;
          if (audioCtx.state === 'suspended') {
            await audioCtx.resume();
          }
          const source = audioCtx.createMediaStreamSource(stream);
          const processor = audioCtx.createScriptProcessor(4096, 1, 1);
          processorRef.current = processor;
          let wasSpeaking = false;
          let silenceFrames = 0;
          processor.onaudioprocess = (e) => {
            if (!micMutedRef.current && ws.readyState === WebSocket.OPEN) {
              const float32 = e.inputBuffer.getChannelData(0);
              let sumSq = 0;
              for (let i = 0; i < float32.length; i++) {
                sumSq += float32[i] * float32[i];
              }
              const rms = Math.sqrt(sumSq / float32.length);
              const isModelPlaying = activeAudioSourcesRef.current.length > 0;
              const threshold = isModelPlaying ? 0.06 : 0.008;
              if (rms >= threshold) {
                wasSpeaking = true;
                silenceFrames = 0;
                ws.send(JSON.stringify({ type: 'audio', data: float32ToPcm16Base64(float32) }));
              } else if (wasSpeaking) {
                silenceFrames += 1;
                if (silenceFrames <= 3) {
                  ws.send(JSON.stringify({ type: 'audio', data: float32ToPcm16Base64(float32) }));
                } else {
                  wasSpeaking = false;
                  silenceFrames = 0;
                  ws.send(JSON.stringify({ type: 'audio_end' }));
                }
              }
            }
          };
          source.connect(processor);
          processor.connect(audioCtx.destination);
        } else if (msg.type === 'audio' && msg.data && playCtxRef.current) {
          setLiveStatus('Speaking...');
          window.speechSynthesis?.cancel();
          const ctx = playCtxRef.current;
          if (ctx.state === 'suspended') {
            void ctx.resume();
          }
          const samples = pcm16Base64ToFloat32(msg.data);
          const buffer = ctx.createBuffer(1, samples.length, 24000);
          buffer.getChannelData(0).set(samples);
          const src = ctx.createBufferSource();
          src.buffer = buffer;
          src.connect(ctx.destination);
          activeAudioSourcesRef.current.push(src);
          src.onended = () => {
            activeAudioSourcesRef.current = activeAudioSourcesRef.current.filter((s) => s !== src);
          };
          const startAt =
            nextPlayTimeRef.current > ctx.currentTime + 0.01
              ? nextPlayTimeRef.current
              : ctx.currentTime + 0.04;
          src.start(startAt);
          nextPlayTimeRef.current = startAt + buffer.duration;
        } else if (msg.type === 'interrupted' && playCtxRef.current) {
          clearActiveAudioSources();
          nextPlayTimeRef.current = playCtxRef.current.currentTime;
          finalizeStreamingMessages();
          setLiveStatus(micMutedRef.current ? 'Muted' : 'Listening...');
        } else if (msg.type === 'input_transcript' && msg.text) {
          appendLiveTranscript('user', msg.text);
        } else if (msg.type === 'output_transcript' && msg.text) {
          setLiveStatus('Speaking...');
          appendLiveTranscript('assistant', msg.text);
        } else if (msg.type === 'turn_complete') {
          finalizeStreamingMessages();
          walkthroughActiveRef.current = false;
          lastWalkthroughSyncRef.current = null;
          lastMicroKeyRef.current = null;
          window.dispatchEvent(new CustomEvent('bhoomi:walkthrough-end'));
          setTimeout(() => clearMicroHighlight(), 1500);
          setLiveStatus(micMutedRef.current ? 'Muted' : 'Listening...');
        } else if ((msg.type === 'ui_actions' && Array.isArray(msg.actions)) || (msg.type === 'ui_action' && msg.action)) {
          const batch = msg.type === 'ui_actions' ? msg.actions : [msg.action];
          if (batch.some((a) => a.type === 'start_walkthrough')) {
            walkthroughActiveRef.current = true;
            lastWalkthroughSyncRef.current = 'filters';
          }
          if (batch.length > 0 && onExecuteActionsRef.current) {
            onExecuteActionsRef.current(batch);
          }
          setIsOpen(false);
          setDockPinned(false);
          setDockExpanded(false);
          setDockMinimized(true);
          setMessages((prev) => {
            const last = prev[prev.length - 1];
            if (last && last.role === 'assistant') {
              const existingActions = last.actions || [];
              return [
                ...prev.slice(0, -1),
                { ...last, actions: [...existingActions, ...batch] },
              ];
            }
            return [
              ...prev,
              {
                id: `lv_act_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
                role: 'assistant',
                text: batch.map((a) => a.label || `Executed ${a.type}`).join(' · '),
                actions: batch,
              },
            ];
          });
        } else if (msg.type === 'chart' && msg.chart) {
          setIsOpen(true);
          setMessages((prev) => [
            ...prev,
            {
              id: `lv_c_${Date.now()}`,
              role: 'assistant',
              text: msg.chart.title,
              chart: msg.chart,
            },
          ]);
        } else if (msg.type === 'pending_confirmation' && msg.confirmation) {
          setIsOpen(true);
          setMessages((prev) => [
            ...prev,
            {
              id: `lv_conf_${Date.now()}`,
              role: 'assistant',
              text: 'Please confirm this action:',
              pendingConfirmation: msg.confirmation,
            },
          ]);
        } else if (msg.type === 'error') {
          setLiveStatus(`Live error: ${msg.message}`);
          stopLiveVoice(true);
        }
      };

      ws.onerror = () => {
        setLiveStatus('Live voice connection failed. Check that FastAPI is running on port 8000.');
        stopLiveVoice(true);
      };

      ws.onclose = (ev) => {
        if (ev && !ev.wasClean && liveConnectingRef.current) {
          setLiveStatus('Live voice disconnected before ready.');
          stopLiveVoice(true);
        } else {
          stopLiveVoice(true);
        }
      };
    } catch (err) {
      setLiveStatus(`Voice failed: ${err instanceof Error ? err.message : 'Error'}`);
      stopLiveVoice(true);
    }
  };

  const scopePermit = context?.active_filters?.permit_type || 'All';
  const scopeTeam = context?.active_filters?.supported_by || 'All';

  const robotState = liveConnecting
    ? 'connecting'
    : liveConnected
      ? micMuted
        ? 'muted'
        : liveStatus === 'Speaking...'
          ? 'speaking'
          : 'listening'
      : loading
        ? 'connecting'
        : 'idle';

  const showDockControls =
    !dockMinimized && (dockExpanded || liveConnected || liveConnecting || Boolean(liveStatus));

  const handleDockMouseEnter = () => {
    if (dockHoverTimerRef.current) {
      clearTimeout(dockHoverTimerRef.current);
      dockHoverTimerRef.current = null;
    }
    setDockMinimized(false);
    setDockExpanded(true);
  };

  const handleDockMouseLeave = () => {
    if (dockPinned) return;
    if (dockHoverTimerRef.current) {
      clearTimeout(dockHoverTimerRef.current);
    }
    dockHoverTimerRef.current = setTimeout(() => {
      setDockExpanded(false);
      if (liveConnected || liveConnecting) {
        setDockMinimized(true);
      }
      dockHoverTimerRef.current = null;
    }, 180);
  };

  return (
    <>
      <div
        className={`floating-dock ${showDockControls ? 'expanded' : 'collapsed'} dock-state-${robotState}`}
        onMouseEnter={handleDockMouseEnter}
        onMouseLeave={handleDockMouseLeave}
      >
        {(robotState === 'listening' || robotState === 'speaking' || robotState === 'connecting') && (
          <>
            <span className="dock-wave-ring w1" aria-hidden="true" />
            <span className="dock-wave-ring w2" aria-hidden="true" />
          </>
        )}

        <button
          type="button"
          className="dock-robot-btn"
          onClick={() => {
            if (showDockControls && dockPinned) {
              setDockPinned(false);
              setDockExpanded(false);
              if (liveConnected || liveConnecting) {
                setDockMinimized(true);
              }
            } else {
              setDockPinned(true);
              setDockMinimized(false);
              setDockExpanded(true);
            }
          }}
          title={dockExpanded ? 'Collapse Civit dock' : 'Open Civit options'}
        >
          <CivitRobot state={robotState} size={44} />
        </button>

        {showDockControls && (
          <>
            {!(liveConnected || liveConnecting) ? (
              <button
                type="button"
                className="dock-live-btn"
                onClick={toggleLiveVoice}
                title="Start Live Voice Call"
              >
                <Radio size={17} />
                <span>Civit Connect</span>
              </button>
            ) : (
              <div className={`dock-live-pill ${liveConnected ? 'connected' : 'connecting'}`}>
                <span className="dock-live-status-text">
                  {liveStatus || 'Listening...'}
                </span>
                {liveConnected && (
                  <button
                    type="button"
                    className={`dock-mic-btn ${!micMuted ? 'listening' : 'muted'}`}
                    onClick={toggleMicMute}
                    title={micMuted ? 'Unmute microphone' : 'Mute microphone'}
                  >
                    {micMuted ? <MicOff size={15} /> : <Mic size={15} />}
                  </button>
                )}
                <button
                  type="button"
                  className="dock-end-call-btn"
                  onClick={() => stopLiveVoice()}
                  title="End Live Call"
                >
                  <span>End</span>
                </button>
              </div>
            )}
            {!liveConnected && !liveConnecting && liveStatus && (
              <span className="dock-live-error" title={liveStatus}>
                {liveStatus}
              </span>
            )}
            <button
              type="button"
              className="dock-chat-btn"
              onClick={() => {
                setIsOpen((v) => !v);
                setDockExpanded(false);
              }}
              title={isOpen ? 'Close AI Assistant' : 'Open AI Assistant'}
            >
              <Bot size={18} />
              <span>Ask Civit</span>
            </button>
          </>
        )}
      </div>

      {isOpen && (
        <aside className="assistant-drawer">
          <div className="assistant-header">
            <div className="assistant-brand">
              <div className="assistant-avatar">
                <Bot size={18} />
              </div>
              <div style={{ minWidth: 0 }}>
                <div className="assistant-title">Civit Permit</div>
                <div className="assistant-subtitle">
                  {liveStatus || `Scope: ${scopePermit} · ${scopeTeam}`}
                </div>
              </div>
            </div>
            <div className="assistant-controls">
              <select
                className="lang-select"
                value={language}
                onChange={(e) => setLanguage(e.target.value)}
                title="Default speech & response language"
              >
                {SPEECH_LANGUAGES.map((l) => (
                  <option key={l.code} value={l.code}>
                    {l.label}
                  </option>
                ))}
              </select>
              {liveConnected && (
                <button
                  type="button"
                  className={`icon-btn ${micMuted ? 'active' : ''}`}
                  onClick={toggleMicMute}
                  title={micMuted ? 'Unmute your microphone' : 'Mute your microphone'}
                  style={micMuted ? { background: '#fee2e2', color: '#dc2626', borderColor: '#fca5a5' } : undefined}
                >
                  {micMuted ? <MicOff size={16} /> : <Mic size={16} />}
                </button>
              )}
              <button
                type="button"
                className={`icon-btn ${autoSpeak ? 'active' : ''}`}
                onClick={() => {
                  if (autoSpeak) window.speechSynthesis?.cancel();
                  setAutoSpeak(!autoSpeak);
                }}
                title={autoSpeak ? 'Mute Civit voice' : 'Unmute Civit voice'}
              >
                {autoSpeak ? <Volume2 size={16} /> : <VolumeX size={16} />}
              </button>
              <button
                type="button"
                className={`live-btn ${liveConnected ? 'connected' : ''}`}
                onClick={toggleLiveVoice}
                title="Toggle real-time Gemini Live Voice session"
              >
                <Radio size={14} />
                {liveConnected ? 'Stop Live' : 'Live'}
              </button>
              <button
                type="button"
                className="icon-btn"
                onClick={() => setIsOpen(false)}
                title="Close assistant"
              >
                <X size={16} />
              </button>
            </div>
          </div>

          <div className="chat-messages">
            {messages.map((m) => (
              <div key={m.id} className={`msg ${m.role}`}>
                <div className={`msg-bubble ${m.isError ? 'error' : ''}`}>
                  <p>{m.text}</p>

                  {m.actions && m.actions.length > 0 && (
                    <div className="msg-actions">
                      {m.actions.map((a, idx) => (
                        <span key={idx} className="action-badge">
                          <Zap size={12} /> {a.label || a.type}
                        </span>
                      ))}
                    </div>
                  )}

                  {m.chart && (
                    <div className="msg-chart">
                      <div className="msg-chart-title">{m.chart.title}</div>
                      <EChart spec={m.chart} height={200} />
                    </div>
                  )}

                  {m.pendingConfirmation && (
                    <div className="confirm-card">
                      <div className="confirm-title">Confirmation Required (Level 3)</div>
                      <div className="confirm-body">{m.pendingConfirmation.summary}</div>
                      <div className="confirm-buttons">
                        <button
                          type="button"
                          className="btn-confirm"
                          onClick={() =>
                            void handleConfirmAction(m.id, m.pendingConfirmation, true)
                          }
                        >
                          <CheckCircle2 size={14} /> Confirm
                        </button>
                        <button
                          type="button"
                          className="btn-cancel"
                          onClick={() =>
                            void handleConfirmAction(m.id, m.pendingConfirmation, false)
                          }
                        >
                          <XCircle size={14} /> Cancel
                        </button>
                      </div>
                    </div>
                  )}

                  {m.confirmationResult && (
                    <div className="confirm-result">{m.confirmationResult}</div>
                  )}
                </div>
              </div>
            ))}
            {loading && (
              <div className="msg assistant">
                <div className="msg-bubble typing">Civit is checking the data...</div>
              </div>
            )}
            <div ref={endRef} />
          </div>

          <form
            className="chat-input-row"
            onSubmit={(e) => {
              e.preventDefault();
              void sendMessage();
            }}
          >
            <button
              type="button"
              className={`icon-btn ${listeningDictation || (liveConnected && micMuted) ? 'active' : ''}`}
              onClick={toggleDictation}
              title={
                liveConnected
                  ? micMuted
                    ? 'Unmute microphone'
                    : 'Mute microphone'
                  : listeningDictation
                    ? 'Stop voice input'
                    : 'Voice input'
              }
              style={liveConnected && micMuted ? { background: '#fee2e2', color: '#dc2626', borderColor: '#fca5a5' } : undefined}
            >
              {listeningDictation || (liveConnected && micMuted) ? <MicOff size={17} /> : <Mic size={17} />}
            </button>
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Ask Civit anything (e.g. Filter to Layout)..."
            />
            <button type="submit" className="send-btn" disabled={loading || !input.trim()}>
              <Send size={16} />
            </button>
          </form>
        </aside>
      )}
    </>
  );
}
