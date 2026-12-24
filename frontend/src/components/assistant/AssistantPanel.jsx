import { useEffect, useRef, useState } from 'react';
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
import './assistant.css';

const SUGGESTIONS = [
  'What are the top scrutiny support reasons?',
  'Compare Riya and Sebi',
  'Filter to Layout permits',
  'Show files by Permit Type as a pie chart',
];

const SPEECH_LANGUAGES = [
  { code: 'en-US', label: 'English' },
  { code: 'te-IN', label: 'Telugu (తెలుగు)' },
  { code: 'hi-IN', label: 'Hindi (हिन्दी)' },
  { code: 'ta-IN', label: 'Tamil (தமிழ்)' },
  { code: 'kn-IN', label: 'Kannada (ಕನ್ನಡ)' },
  { code: 'ml-IN', label: 'Malayalam (മലയാളം)' },
  { code: 'mr-IN', label: 'Marathi (मराठी)' },
  { code: 'es-ES', label: 'Spanish' },
];

const API_BASE = (import.meta.env.VITE_BACKEND_URL || '').replace(/\/$/, '');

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

export function AssistantPanel({ context, onExecuteActions, onDataMutated }) {
  const [isOpen, setIsOpen] = useState(false);
  const [messages, setMessages] = useState([
    {
      id: 'welcome',
      role: 'assistant',
      text: "Hi Saran! I'm Civit, your friendly dashboard assistant. Ask me anything about your scrutiny metrics, trends, or team performance — or just tell me to filter, switch views, or update a record!",
    },
  ]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [autoSpeak, setAutoSpeak] = useState(true);
  const [language, setLanguage] = useState('en-US');
  const [listeningDictation, setListeningDictation] = useState(false);
  const [micMuted, setMicMuted] = useState(false);
  const [liveConnected, setLiveConnected] = useState(false);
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

  const appendLiveTranscript = (role, chunk) => {
    setMessages((prev) => {
      const last = prev[prev.length - 1];
      if (last && last.role === role && last.streaming) {
        const needsSpace =
          last.text.length > 0 &&
          !last.text.endsWith(' ') &&
          !chunk.startsWith(' ') &&
          !/^[.,!?;:]/.test(chunk);
        const updated = {
          ...last,
          text: last.text + (needsSpace ? ' ' : '') + chunk,
        };
        return [...prev.slice(0, -1), updated];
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

      const hasChatArtifact = Boolean(data.chart || data.pending_confirmation);
      const hasDashboardAction = Array.isArray(data.actions) && data.actions.length > 0;
      if (hasChatArtifact) {
        setIsOpen(true);
      } else if (hasDashboardAction) {
        setIsOpen(false);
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
      setLiveStatus(nextMuted ? 'Mic Muted — Click mic to unmute' : 'Live Voice Active — Speak now');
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

  const stopLiveVoice = () => {
    liveConnectingRef.current = false;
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
    setLiveStatus('');
  };

  const toggleLiveVoice = async () => {
    if (liveConnected || liveConnectingRef.current) {
      stopLiveVoice();
      return;
    }
    liveConnectingRef.current = true;
    window.speechSynthesis?.cancel();
    setIsOpen(true);
    try {
      setLiveStatus('Connecting Gemini Live...');
      const ws = new WebSocket(
        getWsUrl(`/api/voice/live?language=${encodeURIComponent(language)}`)
      );
      wsRef.current = ws;

      const audioCtx = new AudioContext({ sampleRate: 16000 });
      audioCtxRef.current = audioCtx;
      const playCtx = new AudioContext({ sampleRate: 24000, latencyHint: 'interactive' });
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
          setLiveConnected(true);
          setLiveStatus('Live Voice Active — Speak now');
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
          const source = audioCtx.createMediaStreamSource(stream);
          const processor = audioCtx.createScriptProcessor(4096, 1, 1);
          processorRef.current = processor;
          processor.onaudioprocess = (e) => {
            if (!micMutedRef.current && ws.readyState === WebSocket.OPEN) {
              const float32 = e.inputBuffer.getChannelData(0);
              let sumSq = 0;
              for (let i = 0; i < float32.length; i++) {
                sumSq += float32[i] * float32[i];
              }
              const rms = Math.sqrt(sumSq / float32.length);
              if (rms < 0.008) return;
              ws.send(JSON.stringify({ type: 'audio', data: float32ToPcm16Base64(float32) }));
            }
          };
          source.connect(processor);
          processor.connect(audioCtx.destination);
        } else if (msg.type === 'audio' && msg.data && playCtxRef.current) {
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
        } else if (msg.type === 'input_transcript' && msg.text) {
          appendLiveTranscript('user', msg.text);
        } else if (msg.type === 'output_transcript' && msg.text) {
          appendLiveTranscript('assistant', msg.text);
        } else if (msg.type === 'turn_complete') {
          finalizeStreamingMessages();
        } else if (msg.type === 'ui_action' && msg.action && onExecuteActionsRef.current) {
          onExecuteActionsRef.current([msg.action]);
          setIsOpen(false);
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
          stopLiveVoice();
        }
      };

      ws.onclose = () => stopLiveVoice();
    } catch (err) {
      setLiveStatus(`Voice failed: ${err instanceof Error ? err.message : 'Error'}`);
      stopLiveVoice();
    }
  };

  const scopePermit = context?.active_filters?.permit_type || 'All';
  const scopeTeam = context?.active_filters?.supported_by || 'All';

  return (
    <>
      <div className="floating-dock">
        <button
          type="button"
          className={`dock-mic-btn ${listeningDictation || (liveConnected && !micMuted) ? 'listening' : ''}`}
          onClick={toggleDictation}
          title={
            liveConnected
              ? micMuted
                ? 'Unmute microphone'
                : 'Mute microphone'
              : listeningDictation
                ? 'Stop listening'
                : 'Speak a query to Civit'
          }
        >
          {micMuted || listeningDictation ? <MicOff size={20} /> : <Mic size={20} />}
        </button>
        <button
          type="button"
          className="dock-chat-btn"
          onClick={() => setIsOpen((v) => !v)}
        >
          <Bot size={18} />
          <span>{isOpen ? 'Hide Civit' : 'Ask Civit'}</span>
        </button>
      </div>

      {isOpen && (
        <aside className="assistant-drawer">
          <div className="assistant-header">
            <div className="assistant-brand">
              <div className="assistant-avatar">
                <Bot size={18} />
              </div>
              <div style={{ minWidth: 0 }}>
                <div className="assistant-title">Civit Assistant</div>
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

          <div className="suggestions-bar">
            {SUGGESTIONS.map((s) => (
              <button key={s} type="button" className="chip" onClick={() => void sendMessage(s)}>
                {s}
              </button>
            ))}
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
