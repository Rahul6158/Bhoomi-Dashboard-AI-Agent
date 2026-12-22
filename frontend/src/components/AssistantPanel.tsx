import { useEffect, useRef, useState } from "react";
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
} from "lucide-react";
import type {
  AssistantResponse,
  ChartSpec,
  ChatMessage,
  DashboardPage,
  PendingConfirmation,
  UIAction,
} from "../types";
import { EChart } from "./EChart";

interface Props {
  context: {
    dashboard_id: DashboardPage;
    dashboard_name: string;
    active_filters: Record<string, string>;
    available_filters?: Record<string, string[]>;
    available_pages?: string[];
    selected_chart: { title: string; type: string };
  };
  onExecuteActions: (actions: UIAction[]) => void;
  onDataMutated: () => void;
}

const SUGGESTIONS = [
  "What are the top scrutiny support reasons?",
  "Compare Riya and Sebi",
  "Filter to Layout permits",
  "Show files by Permit Type as a pie chart",
];

const SPEECH_LANGUAGES = [
  { code: "en-US", label: "English" },
  { code: "te-IN", label: "Telugu (తెలుగు)" },
  { code: "hi-IN", label: "Hindi (हिन्दी)" },
  { code: "ta-IN", label: "Tamil (தமிழ்)" },
  { code: "kn-IN", label: "Kannada (ಕನ್ನಡ)" },
  { code: "ml-IN", label: "Malayalam (മലയാളം)" },
  { code: "mr-IN", label: "Marathi (मराठी)" },
  { code: "es-ES", label: "Spanish" },
];

function float32ToPcm16Base64(float32: Float32Array): string {
  const buf = new ArrayBuffer(float32.length * 2);
  const view = new DataView(buf);
  for (let i = 0; i < float32.length; i++) {
    const s = Math.max(-1, Math.min(1, float32[i]));
    view.setInt16(i * 2, s < 0 ? s * 0x8000 : s * 0x7fff, true);
  }
  const bytes = new Uint8Array(buf);
  let binary = "";
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function pcm16Base64ToFloat32(b64: string): Float32Array {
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

export function AssistantPanel({ context, onExecuteActions, onDataMutated }: Props) {
  const [isOpen, setIsOpen] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: "welcome",
      role: "assistant",
      text: "Hi Saran! I'm Bhoomi, your friendly dashboard assistant. Ask me anything about your scrutiny metrics, trends, or team performance — or just tell me to filter, switch views, or update a record!",
    },
  ]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [autoSpeak, setAutoSpeak] = useState(true);
  const [language, setLanguage] = useState("en-US");
  const [listeningDictation, setListeningDictation] = useState(false);
  const [liveConnected, setLiveConnected] = useState(false);
  const [liveStatus, setLiveStatus] = useState<string>("");

  const conversationIdRef = useRef<string | undefined>(undefined);
  const interactionIdRef = useRef<string | undefined>(undefined);
  const endRef = useRef<HTMLDivElement | null>(null);

  const wsRef = useRef<WebSocket | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const micStreamRef = useRef<MediaStream | null>(null);
  const processorRef = useRef<ScriptProcessorNode | null>(null);
  const nextPlayTimeRef = useRef<number>(0);

  useEffect(() => {
    if (isOpen) {
      endRef.current?.scrollIntoView({ behavior: "smooth" });
    }
  }, [messages, loading, isOpen]);

  useEffect(() => {
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(
        JSON.stringify({ type: "context", context: { ...context, language } })
      );
    }
  }, [context, language]);

  const speakText = (text: string) => {
    if (!autoSpeak || typeof window === "undefined" || !("speechSynthesis" in window)) {
      return;
    }
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(text);
    utter.lang = language;
    utter.rate = 1.05;
    window.speechSynthesis.speak(utter);
  };

  const appendLiveTranscript = (role: "user" | "assistant", chunk: string) => {
    setMessages((prev) => {
      const last = prev[prev.length - 1];
      if (last && last.role === role && last.streaming) {
        const needsSpace =
          last.text.length > 0 &&
          !last.text.endsWith(" ") &&
          !chunk.startsWith(" ") &&
          !/^[.,!?;:]/.test(chunk);
        const updated = {
          ...last,
          text: last.text + (needsSpace ? " " : "") + chunk,
        };
        return [...prev.slice(0, -1), updated];
      }
      // Finalize any previous streaming bubble from the other speaker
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

  const sendMessage = async (textOverride?: string) => {
    const query = (textOverride ?? input).trim();
    if (!query || loading) return;

    setIsOpen(true);
    setInput("");
    setMessages((prev) => [...prev, { id: `u_${Date.now()}`, role: "user", text: query }]);
    setLoading(true);

    try {
      const res = await fetch("/api/assistant/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          message: query,
          conversation_id: conversationIdRef.current,
          previous_interaction_id: interactionIdRef.current,
          context: { ...context, language },
        }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({ detail: "Request failed" }));
        throw new Error(err.detail || "Assistant request failed");
      }
      const data: AssistantResponse = await res.json();
      conversationIdRef.current = data.conversation_id;
      if (data.interaction_id) {
        interactionIdRef.current = data.interaction_id;
      }

      if (data.actions?.length) {
        onExecuteActions(data.actions);
      }

      setMessages((prev) => [
        ...prev,
        {
          id: `a_${Date.now()}`,
          role: "assistant",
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
          role: "assistant",
          text: `Error: ${err instanceof Error ? err.message : "Failed to reach assistant"}`,
        },
      ]);
    } finally {
      setLoading(false);
    }
  };

  const handleConfirmAction = async (
    msgId: string,
    confirmation: PendingConfirmation,
    approved: boolean
  ) => {
    try {
      const res = await fetch("/api/assistant/confirm", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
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
                confirmationResult: result.message || (approved ? "Confirmed" : "Cancelled"),
              }
            : m
        )
      );
      if (approved && result.executed) {
        onDataMutated();
      }
      speakText(result.message || "Done.");
    } catch {
      // ignore
    }
  };

  const toggleDictation = () => {
    const SpeechRecognition =
      (window as unknown as { SpeechRecognition?: unknown; webkitSpeechRecognition?: unknown })
        .SpeechRecognition ||
      (window as unknown as { webkitSpeechRecognition?: unknown }).webkitSpeechRecognition;

    if (!SpeechRecognition) {
      setIsOpen(true);
      alert("Browser SpeechRecognition is not supported here. Try Chrome/Edge or Live Voice.");
      return;
    }

    if (listeningDictation) return;
    setIsOpen(true);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const rec = new (SpeechRecognition as any)();
    rec.lang = language;
    rec.interimResults = false;
    setListeningDictation(true);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    rec.onresult = (event: any) => {
      const transcript = event.results[0][0].transcript;
      setListeningDictation(false);
      void sendMessage(transcript);
    };
    rec.onerror = () => setListeningDictation(false);
    rec.onend = () => setListeningDictation(false);
    rec.start();
  };

  const stopLiveVoice = () => {
    processorRef.current?.disconnect();
    processorRef.current = null;
    micStreamRef.current?.getTracks().forEach((t) => t.stop());
    micStreamRef.current = null;
    wsRef.current?.close();
    wsRef.current = null;
    audioCtxRef.current?.close();
    audioCtxRef.current = null;
    setLiveConnected(false);
    setLiveStatus("");
  };

  const toggleLiveVoice = async () => {
    if (liveConnected) {
      stopLiveVoice();
      return;
    }
    setIsOpen(true);
    try {
      setLiveStatus("Connecting Gemini Live...");
      const proto = window.location.protocol === "https:" ? "wss:" : "ws:";
      const ws = new WebSocket(
        `${proto}//${window.location.host}/api/voice/live?language=${encodeURIComponent(language)}`
      );
      wsRef.current = ws;

      const audioCtx = new AudioContext({ sampleRate: 16000 });
      audioCtxRef.current = audioCtx;
      nextPlayTimeRef.current = audioCtx.currentTime;

      ws.onopen = () => {
        ws.send(
          JSON.stringify({ type: "context", context: { ...context, language } })
        );
      };

      ws.onmessage = async (event) => {
        const msg = JSON.parse(event.data);
        if (msg.type === "ready") {
          setLiveConnected(true);
          setLiveStatus("Live Voice Active — Speak now");
          const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
          micStreamRef.current = stream;
          const source = audioCtx.createMediaStreamSource(stream);
          const processor = audioCtx.createScriptProcessor(4096, 1, 1);
          processorRef.current = processor;
          processor.onaudioprocess = (e) => {
            if (ws.readyState === WebSocket.OPEN) {
              const float32 = e.inputBuffer.getChannelData(0);
              ws.send(JSON.stringify({ type: "audio", data: float32ToPcm16Base64(float32) }));
            }
          };
          source.connect(processor);
          processor.connect(audioCtx.destination);
        } else if (msg.type === "audio" && msg.data && audioCtxRef.current) {
          const ctx = audioCtxRef.current;
          const samples = pcm16Base64ToFloat32(msg.data);
          const buffer = ctx.createBuffer(1, samples.length, 24000);
          buffer.getChannelData(0).set(samples);
          const src = ctx.createBufferSource();
          src.buffer = buffer;
          src.connect(ctx.destination);
          const startAt = Math.max(ctx.currentTime, nextPlayTimeRef.current);
          src.start(startAt);
          nextPlayTimeRef.current = startAt + buffer.duration;
        } else if (msg.type === "interrupted" && audioCtxRef.current) {
          nextPlayTimeRef.current = audioCtxRef.current.currentTime;
          finalizeStreamingMessages();
        } else if (msg.type === "input_transcript" && msg.text) {
          appendLiveTranscript("user", msg.text);
        } else if (msg.type === "output_transcript" && msg.text) {
          appendLiveTranscript("assistant", msg.text);
        } else if (msg.type === "turn_complete") {
          finalizeStreamingMessages();
        } else if (msg.type === "ui_action" && msg.action) {
          onExecuteActions([msg.action as UIAction]);
        } else if (msg.type === "chart" && msg.chart) {
          setMessages((prev) => [
            ...prev,
            {
              id: `lv_c_${Date.now()}`,
              role: "assistant",
              text: (msg.chart as ChartSpec).title,
              chart: msg.chart as ChartSpec,
            },
          ]);
        } else if (msg.type === "pending_confirmation" && msg.confirmation) {
          setMessages((prev) => [
            ...prev,
            {
              id: `lv_conf_${Date.now()}`,
              role: "assistant",
              text: "Please confirm this action:",
              pendingConfirmation: msg.confirmation as PendingConfirmation,
            },
          ]);
        } else if (msg.type === "error") {
          setLiveStatus(`Live error: ${msg.message}`);
          stopLiveVoice();
        }
      };

      ws.onclose = () => stopLiveVoice();
    } catch (err) {
      setLiveStatus(`Voice failed: ${err instanceof Error ? err.message : "Error"}`);
      stopLiveVoice();
    }
  };

  return (
    <>
      {/* Floating Bottom Dock — always clean and accessible */}
      <div className="floating-dock">
        <button
          type="button"
          className={`dock-mic-btn ${listeningDictation || liveConnected ? "listening" : ""}`}
          onClick={toggleDictation}
          title="Speak a query to Bhoomi"
        >
          {listeningDictation ? <MicOff size={20} /> : <Mic size={20} />}
        </button>
        <button
          type="button"
          className="dock-chat-btn"
          onClick={() => setIsOpen((v) => !v)}
        >
          <Bot size={18} />
          <span>{isOpen ? "Hide Bhoomi" : "Ask Bhoomi"}</span>
        </button>
      </div>

      {/* Slide-over Chatbot Sidebar (hidden until opened) */}
      {isOpen && (
        <aside className="assistant-drawer">
          <div className="assistant-header">
            <div>
              <div className="assistant-title">Bhoomi · Friendly Assistant</div>
              <div className="assistant-subtitle">
                {liveStatus || `Scope: ${context.active_filters.permit_type} · ${context.active_filters.supported_by}`}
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
              <button
                className={`icon-btn ${autoSpeak ? "active" : ""}`}
                onClick={() => {
                  if (autoSpeak) window.speechSynthesis?.cancel();
                  setAutoSpeak(!autoSpeak);
                }}
                title={autoSpeak ? "Mute spoken replies" : "Speak replies aloud"}
              >
                {autoSpeak ? <Volume2 size={16} /> : <VolumeX size={16} />}
              </button>
              <button
                className={`live-btn ${liveConnected ? "connected" : ""}`}
                onClick={toggleLiveVoice}
                title="Toggle real-time Gemini Live Voice session"
              >
                <Radio size={14} />
                {liveConnected ? "Stop Live" : "Live"}
              </button>
              <button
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
              <button key={s} className="chip" onClick={() => void sendMessage(s)}>
                {s}
              </button>
            ))}
          </div>

          <div className="chat-messages">
            {messages.map((m) => (
              <div key={m.id} className={`msg ${m.role}`}>
                <div className="msg-bubble">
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
                          className="btn-confirm"
                          onClick={() =>
                            void handleConfirmAction(m.id, m.pendingConfirmation!, true)
                          }
                        >
                          <CheckCircle2 size={14} /> Confirm
                        </button>
                        <button
                          className="btn-cancel"
                          onClick={() =>
                            void handleConfirmAction(m.id, m.pendingConfirmation!, false)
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
                <div className="msg-bubble typing">Bhoomi is checking the data...</div>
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
              className={`icon-btn ${listeningDictation ? "active" : ""}`}
              onClick={toggleDictation}
              title="Voice input"
            >
              {listeningDictation ? <MicOff size={17} /> : <Mic size={17} />}
            </button>
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Ask Bhoomi anything (e.g. Filter to Layout)..."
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
