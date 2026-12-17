import { useCallback, useEffect, useRef, useState } from "react";
import {
  AlertCircle,
  Keyboard,
  Loader2,
  Mic,
  MicOff,
  Square,
} from "lucide-react";

function getSpeechRecognitionCtor() {
  if (typeof window === "undefined") return null;
  return window.SpeechRecognition || window.webkitSpeechRecognition || null;
}

function mapRecognitionError(errorCode) {
  switch (errorCode) {
    case "not-allowed":
    case "service-not-allowed":
      return "Microphone permission was denied. Allow microphone access in your browser settings or switch to Typed Response.";
    case "audio-capture":
      return "No microphone was detected. Check your microphone connection or switch to Typed Response.";
    case "no-speech":
      return "No speech was detected. Try speaking clearly into your microphone or type your response below.";
    case "network":
      return "Browser speech recognition encountered a network error. You can continue editing your answer below.";
    case "aborted":
      return "";
    default:
      return "Voice recognition stopped unexpectedly. Your current transcript is preserved below.";
  }
}

function VoiceResponseBar({
  responseMode,
  draftAnswer,
  disabled,
  stopSignal,
  onModeChange,
  onDraftChange,
  onRecordingStateChange,
  onBeforeStartRecording,
}) {
  const SpeechRecognitionCtor = getSpeechRecognitionCtor();
  const isRecognitionSupported = Boolean(SpeechRecognitionCtor);

  const [voiceState, setVoiceState] = useState("idle"); // idle | recording | processing
  const [interimText, setInterimText] = useState("");
  const [voiceError, setVoiceError] = useState("");
  const [permissionNote, setPermissionNote] = useState("");

  const recognitionRef = useRef(null);
  const baseDraftRef = useRef("");
  const finalTranscriptRef = useRef("");

  const updateVoiceState = useCallback(
    (nextState) => {
      setVoiceState(nextState);
      onRecordingStateChange?.(nextState);
    },
    [onRecordingStateChange]
  );

  const stopRecognition = useCallback(() => {
    const rec = recognitionRef.current;
    if (rec) {
      try {
        rec.onresult = null;
        rec.onerror = null;
        rec.onend = null;
        rec.stop();
      } catch {
        try {
          rec.abort();
        } catch {
          // Ignore cleanup errors
        }
      }
      recognitionRef.current = null;
    }
    setInterimText("");
    updateVoiceState("idle");
  }, [updateVoiceState]);

  // Stop microphone whenever disabled, switching to typed mode, or stopSignal increments
  useEffect(() => {
    if (disabled || responseMode !== "voice" || stopSignal) {
      const timer = window.setTimeout(() => {
        if (recognitionRef.current) {
          stopRecognition();
        }
      }, 0);
      return () => window.clearTimeout(timer);
    }
    return undefined;
  }, [disabled, responseMode, stopSignal, stopRecognition]);

  // Ensure microphone recognition always stops on unmount
  useEffect(() => {
    return () => {
      if (recognitionRef.current) {
        try {
          recognitionRef.current.abort();
        } catch {
          // Ignore
        }
        recognitionRef.current = null;
      }
    };
  }, []);

  function handleSwitchMode(nextMode) {
    if (nextMode === responseMode) return;
    stopRecognition();
    setVoiceError("");
    onModeChange(nextMode);
  }

  function handleStartMic() {
    if (!isRecognitionSupported || disabled || voiceState === "recording") {
      return;
    }

    setVoiceError("");
    setPermissionNote("");
    onBeforeStartRecording?.();

    try {
      const recognition = new SpeechRecognitionCtor();
      recognition.continuous = true;
      recognition.interimResults = true;
      recognition.lang = "en-US";

      baseDraftRef.current = draftAnswer.trim();
      finalTranscriptRef.current = "";

      recognition.onstart = () => {
        updateVoiceState("recording");
        setPermissionNote(
          "Microphone active. Speak naturally—your words appear below and can be edited before submitting."
        );
      };

      recognition.onresult = (event) => {
        let finalized = finalTranscriptRef.current;
        let interim = "";

        for (let i = event.resultIndex; i < event.results.length; i += 1) {
          const result = event.results[i];
          const transcriptPart = result[0]?.transcript || "";
          if (result.isFinal) {
            finalized = `${finalized} ${transcriptPart}`.trim();
          } else {
            interim = `${interim} ${transcriptPart}`.trim();
          }
        }

        finalTranscriptRef.current = finalized;
        setInterimText(interim);

        const combined = [baseDraftRef.current, finalized]
          .filter(Boolean)
          .join(" ")
          .trim();
        if (combined) {
          onDraftChange(combined);
        }
      };

      recognition.onerror = (event) => {
        const msg = mapRecognitionError(event?.error);
        if (msg) {
          setVoiceError(msg);
        }
        setInterimText("");
        recognitionRef.current = null;
        updateVoiceState("idle");
      };

      recognition.onend = () => {
        const hadText = Boolean(finalTranscriptRef.current.trim());
        recognitionRef.current = null;
        setInterimText("");
        if (!hadText && !voiceError) {
          setPermissionNote(
            "Microphone stopped. Review or edit your answer below before submitting."
          );
        }
        updateVoiceState("idle");
      };

      recognitionRef.current = recognition;
      updateVoiceState("processing");
      recognition.start();
    } catch {
      recognitionRef.current = null;
      updateVoiceState("idle");
      setVoiceError(
        "Could not start microphone recognition. You can switch to Typed Response at any time."
      );
    }
  }

  function handleStopMic() {
    if (!recognitionRef.current) {
      updateVoiceState("idle");
      return;
    }
    updateVoiceState("processing");
    try {
      recognitionRef.current.stop();
    } catch {
      stopRecognition();
    }
  }

  return (
    <div className="mi-voice-bar" aria-label="Response input mode">
      <div className="mi-mode-switcher" role="group" aria-label="Choose response mode">
        <button
          type="button"
          className={`mi-mode-btn ${responseMode === "typed" ? "is-active" : ""}`}
          disabled={disabled}
          onClick={() => handleSwitchMode("typed")}
        >
          <Keyboard size={15} aria-hidden="true" />
          <span>Typed Response</span>
        </button>

        <button
          type="button"
          className={`mi-mode-btn ${responseMode === "voice" ? "is-active" : ""}`}
          disabled={disabled}
          onClick={() => handleSwitchMode("voice")}
        >
          <Mic size={15} aria-hidden="true" />
          <span>Voice Response</span>
        </button>
      </div>

      {responseMode === "voice" && (
        <div className="mi-voice-controls-card">
          {!isRecognitionSupported ? (
            <div className="mi-voice-unsupported" role="status">
              <MicOff size={16} aria-hidden="true" />
              <span>
                Browser speech recognition is not supported in this browser.
                Switch to <strong>Typed Response</strong> or type directly in
                the answer box below.
              </span>
            </div>
          ) : (
            <>
              <div className="mi-voice-action-row">
                {voiceState === "recording" ? (
                  <button
                    type="button"
                    className="mi-btn mi-btn-danger"
                    onClick={handleStopMic}
                  >
                    <Square size={14} aria-hidden="true" />
                    Stop Microphone
                  </button>
                ) : (
                  <button
                    type="button"
                    className="mi-btn mi-btn-primary"
                    disabled={disabled || voiceState === "processing"}
                    onClick={handleStartMic}
                  >
                    {voiceState === "processing" ? (
                      <>
                        <Loader2 size={15} className="mi-spin" />
                        Processing Transcript...
                      </>
                    ) : (
                      <>
                        <Mic size={15} aria-hidden="true" />
                        Start Microphone
                      </>
                    )}
                  </button>
                )}

                <span className="mi-privacy-hint">
                  No audio is recorded or uploaded—only the text transcript you
                  review and submit is sent.
                </span>
              </div>

              {interimText && (
                <div className="mi-interim-box" aria-live="polite">
                  <span>Listening:</span> {interimText}
                </div>
              )}

              {permissionNote && !voiceError && (
                <p className="mi-voice-note">{permissionNote}</p>
              )}
            </>
          )}

          {voiceError && (
            <div className="mi-voice-error" role="alert">
              <AlertCircle size={15} aria-hidden="true" />
              <span>{voiceError}</span>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export default VoiceResponseBar;
