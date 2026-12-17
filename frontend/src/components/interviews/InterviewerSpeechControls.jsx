import { useCallback, useEffect, useRef, useState } from "react";
import {
  Captions,
  RotateCcw,
  Square,
  Volume2,
  VolumeX,
} from "lucide-react";

function pickProfessionalVoice(voices, persona) {
  if (!Array.isArray(voices) || voices.length === 0) return null;
  const englishVoices = voices.filter((v) =>
    (v.lang || "").toLowerCase().startsWith("en")
  );
  const pool = englishVoices.length > 0 ? englishVoices : voices;

  const preferredKeywords =
    persona === "HR Recruiter"
      ? ["aria", "samantha", "jenny", "google us english", "natural"]
      : persona === "Hiring Manager"
      ? ["guy", "daniel", "david", "google uk english male", "natural"]
      : ["google us english", "andrew", "alex", "samantha", "natural"];

  for (const keyword of preferredKeywords) {
    const match = pool.find((v) =>
      (v.name || "").toLowerCase().includes(keyword)
    );
    if (match) return match;
  }

  return pool.find((v) => v.default) || pool[0];
}

function InterviewerSpeechControls({
  questionKey,
  questionText,
  persona,
  muted,
  stopSignal,
  onToggleMute,
  onSpeakingChange,
}) {
  const supported =
    typeof window !== "undefined" &&
    "speechSynthesis" in window &&
    typeof window.SpeechSynthesisUtterance !== "undefined";

  const [isSpeaking, setIsSpeaking] = useState(false);
  const [speechError, setSpeechError] = useState("");
  const lastAutoSpokenKeyRef = useRef(null);
  const voicesRef = useRef([]);

  const updateSpeaking = useCallback(
    (speaking) => {
      setIsSpeaking(speaking);
      onSpeakingChange?.(speaking);
    },
    [onSpeakingChange]
  );

  const stopSpeech = useCallback(() => {
    if (!supported) return;
    try {
      window.speechSynthesis.cancel();
    } catch {
      // Ignore synthesis cancel errors
    }
    updateSpeaking(false);
  }, [supported, updateSpeaking]);

  const speakText = useCallback(
    (text) => {
      if (!supported || !text?.trim()) return;
      setSpeechError("");

      try {
        window.speechSynthesis.cancel();
        const utterance = new window.SpeechSynthesisUtterance(text.trim());
        const availableVoices =
          voicesRef.current.length > 0
            ? voicesRef.current
            : window.speechSynthesis.getVoices();
        const selectedVoice = pickProfessionalVoice(availableVoices, persona);
        if (selectedVoice) {
          utterance.voice = selectedVoice;
          utterance.lang = selectedVoice.lang || "en-US";
        } else {
          utterance.lang = "en-US";
        }
        utterance.rate = 0.98;
        utterance.pitch = 1.0;

        utterance.onstart = () => {
          updateSpeaking(true);
        };
        utterance.onend = () => {
          updateSpeaking(false);
        };
        utterance.onerror = (event) => {
          updateSpeaking(false);
          if (event?.error && event.error !== "canceled" && event.error !== "interrupted") {
            setSpeechError(
              "Audio playback could not start in this browser. Read the captions below."
            );
          }
        };

        window.speechSynthesis.speak(utterance);
      } catch {
        updateSpeaking(false);
        setSpeechError(
          "Speech synthesis is unavailable right now. Read the captions below."
        );
      }
    },
    [supported, persona, updateSpeaking]
  );

  // Load browser voices cleanly
  useEffect(() => {
    if (!supported) return undefined;

    function syncVoices() {
      try {
        voicesRef.current = window.speechSynthesis.getVoices() || [];
      } catch {
        voicesRef.current = [];
      }
    }

    syncVoices();
    window.speechSynthesis.addEventListener?.("voiceschanged", syncVoices);
    return () => {
      window.speechSynthesis.removeEventListener?.("voiceschanged", syncVoices);
    };
  }, [supported]);

  // Speak each newly generated question once (avoid repeats on re-renders)
  useEffect(() => {
    if (!supported || !questionKey || !questionText) return;
    if (muted) {
      lastAutoSpokenKeyRef.current = questionKey;
      return;
    }
    if (lastAutoSpokenKeyRef.current === questionKey) {
      return;
    }
    lastAutoSpokenKeyRef.current = questionKey;
    const timer = window.setTimeout(() => {
      speakText(questionText);
    }, 80);
    return () => window.clearTimeout(timer);
  }, [supported, questionKey, questionText, muted, speakText]);

  // Stop speech whenever parent signals (e.g., mic starts, answer submitted, session closed)
  useEffect(() => {
    if (!stopSignal) return;
    const timer = window.setTimeout(() => {
      stopSpeech();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [stopSignal, stopSpeech]);

  // Cancel speech on unmount
  useEffect(() => {
    return () => {
      if (supported) {
        try {
          window.speechSynthesis.cancel();
        } catch {
          // Ignore
        }
      }
    };
  }, [supported]);

  function handleMuteClick() {
    if (!muted) {
      stopSpeech();
    }
    onToggleMute();
  }

  return (
    <div className="mi-speech-panel" aria-label="Interviewer speech and captions">
      <div className="mi-speech-toolbar">
        <div className="mi-speech-label">
          <Captions size={15} aria-hidden="true" />
          <span>Interviewer Voice &amp; Captions</span>
          {isSpeaking && (
            <span className="mi-speaking-dot" aria-live="polite">
              Speaking
            </span>
          )}
        </div>

        <div className="mi-speech-actions">
          {supported ? (
            <>
              <button
                type="button"
                className="mi-btn mi-btn-soft mi-btn-sm"
                disabled={muted || !questionText}
                onClick={() => speakText(questionText)}
              >
                <RotateCcw size={14} aria-hidden="true" />
                Replay
              </button>

              <button
                type="button"
                className="mi-btn mi-btn-secondary mi-btn-sm"
                disabled={!isSpeaking}
                onClick={stopSpeech}
              >
                <Square size={13} aria-hidden="true" />
                Stop
              </button>

              <button
                type="button"
                className={`mi-btn mi-btn-sm ${
                  muted ? "mi-btn-danger-ghost" : "mi-btn-secondary"
                }`}
                aria-pressed={muted}
                onClick={handleMuteClick}
              >
                {muted ? (
                  <>
                    <VolumeX size={14} aria-hidden="true" />
                    Muted
                  </>
                ) : (
                  <>
                    <Volume2 size={14} aria-hidden="true" />
                    Mute
                  </>
                )}
              </button>
            </>
          ) : (
            <span className="mi-pill is-neutral">
              Browser speech playback not supported
            </span>
          )}
        </div>
      </div>

      <div
        className={`mi-captions-box ${isSpeaking ? "is-speaking" : ""}`}
        aria-live="polite"
      >
        <span className="mi-captions-tag">
          {persona || "Interviewer"} Caption
        </span>
        <p>{questionText}</p>
      </div>

      {speechError && (
        <p className="mi-voice-note is-error" role="status">
          {speechError}
        </p>
      )}
    </div>
  );
}

export default InterviewerSpeechControls;
