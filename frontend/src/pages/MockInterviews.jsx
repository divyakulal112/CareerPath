import { useEffect, useRef, useState } from "react";
import {
  AlertCircle,
  ArrowLeft,
  Briefcase,
  CheckCircle2,
  Clock,
  CornerDownRight,
  Eye,
  Lightbulb,
  Loader2,
  MessageSquare,
  Play,
  RefreshCw,
  Send,
  ShieldAlert,
  Sparkles,
  Trash2,
  Trophy,
  UserCheck,
  Users,
} from "lucide-react";
import { useAuth } from "../context/AuthContext";
import InterviewerSpeechControls from "../components/interviews/InterviewerSpeechControls";
import VoiceResponseBar from "../components/interviews/VoiceResponseBar";
import {
  completeInterviewSession,
  deleteInterviewSession,
  getInterviewSession,
  getMyInterviewSessions,
  startInterviewSessionStream,
  submitInterviewAnswer,
} from "../services/api";
import "../styles/mockInterviews.css";

const INTERVIEW_TYPES = ["Mixed", "Technical", "Behavioral", "HR", "Managerial"];
const DIFFICULTIES = ["Beginner", "Intermediate", "Advanced"];
const QUESTION_COUNTS = [3, 4, 5, 6, 7, 8];
const ROLE_SUGGESTIONS = [
  "Full Stack Developer",
  "Backend Developer",
  "Frontend Developer",
  "Python Developer",
  "Data Analyst",
];

const PERSONA_OPTIONS = [
  {
    id: "HR Recruiter",
    label: "HR Recruiter",
    icon: Users,
    description:
      "Focuses on communication clarity, motivation, STAR storytelling, and role alignment.",
  },
  {
    id: "Technical Lead",
    label: "Technical Lead",
    icon: Briefcase,
    description:
      "Probes architecture choices, debugging, implementation depth, and technical trade-offs.",
  },
  {
    id: "Hiring Manager",
    label: "Hiring Manager",
    icon: UserCheck,
    description:
      "Evaluates ownership, prioritization, practical judgment, and measurable project outcomes.",
  },
];

function formatDate(isoString) {
  if (!isoString) return "Recently";
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return "Recently";
  return date.toLocaleDateString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}

function AnswerFeedbackCard({ answer }) {
  if (!answer || !answer.answer_text) {
    return null;
  }

  if (answer.feedback_status === "evaluated" && answer.feedback) {
    const fb = answer.feedback;
    const suggestions =
      Array.isArray(fb.actionable_suggestions) &&
        fb.actionable_suggestions.length > 0
        ? fb.actionable_suggestions
        : fb.actionable_tip
          ? [fb.actionable_tip]
          : [];

    return (
      <section
        className="mi-feedback-card is-evaluated"
        aria-label="AI Answer Feedback"
      >
        <div className="mi-feedback-head">
          <div className="mi-feedback-title">
            <Sparkles size={16} aria-hidden="true" />
            <h4>AI Answer Evaluation</h4>
          </div>
          <span className="mi-pill is-success">Evaluated</span>
        </div>

        <div className="mi-criteria-grid">
          {fb.relevance && (
            <div className="mi-criteria-box">
              <span>Relevance</span>
              <p>{fb.relevance}</p>
            </div>
          )}
          {fb.clarity && (
            <div className="mi-criteria-box">
              <span>Clarity</span>
              <p>{fb.clarity}</p>
            </div>
          )}
          {fb.completeness && (
            <div className="mi-criteria-box">
              <span>Completeness</span>
              <p>{fb.completeness}</p>
            </div>
          )}
          {fb.role_criteria_notes && (
            <div className="mi-criteria-box">
              <span>Role Expectations</span>
              <p>{fb.role_criteria_notes}</p>
            </div>
          )}
        </div>

        <div className="mi-feedback-columns">
          {Array.isArray(fb.strengths) && fb.strengths.length > 0 && (
            <div className="mi-feedback-list-box is-emerald">
              <h5>Strengths</h5>
              <ul>
                {fb.strengths.map((item, idx) => (
                  <li key={`str-${idx}`}>{item}</li>
                ))}
              </ul>
            </div>
          )}

          {Array.isArray(fb.areas_for_improvement) &&
            fb.areas_for_improvement.length > 0 && (
              <div className="mi-feedback-list-box is-amber">
                <h5>Areas for Improvement</h5>
                <ul>
                  {fb.areas_for_improvement.map((item, idx) => (
                    <li key={`imp-${idx}`}>{item}</li>
                  ))}
                </ul>
              </div>
            )}
        </div>

        {suggestions.length > 0 && (
          <div className="mi-tip-box">
            <Lightbulb size={15} aria-hidden="true" />
            <div>
              <strong>Actionable Suggestions:</strong>
              {suggestions.length === 1 ? (
                <span> {suggestions[0]}</span>
              ) : (
                <ul className="mi-tip-list">
                  {suggestions.map((tip, idx) => (
                    <li key={`tip-${idx}`}>{tip}</li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        )}
      </section>
    );
  }

  if (answer.feedback_status === "ai_unavailable") {
    return (
      <section className="mi-feedback-card is-unavailable" role="status">
        <div className="mi-feedback-head">
          <div className="mi-feedback-title">
            <ShieldAlert size={16} aria-hidden="true" />
            <h4>AI Feedback Unavailable</h4>
          </div>
          <span className="mi-pill is-warning">Saved Without AI</span>
        </div>
        <p className="mi-feedback-note">
          {answer.feedback?.message ||
            "Your answer was saved safely, but AI feedback was unavailable at submission time."}
        </p>
      </section>
    );
  }

  return (
    <section className="mi-feedback-card is-pending" role="status">
      <div className="mi-feedback-head">
        <div className="mi-feedback-title">
          <Clock size={16} aria-hidden="true" />
          <h4>Evaluation Pending</h4>
        </div>
        <span className="mi-pill is-neutral">Pending</span>
      </div>
      <p className="mi-feedback-note">
        Feedback has not been generated for this answer yet.
      </p>
    </section>
  );
}

function OverallFeedbackPanel({ session }) {
  if (session.status !== "Completed") return null;
  const fb = session.overall_feedback;

  return (
    <section
      className="mi-card mi-overall-card"
      aria-label="Overall interview summary"
    >
      <div className="mi-feedback-head">
        <div className="mi-feedback-title">
          <Trophy size={18} aria-hidden="true" />
          <h2>Overall Session Feedback</h2>
        </div>
        <span className="mi-pill is-success">Session Completed</span>
      </div>

      {!fb ? (
        <p className="mi-feedback-note">
          This session is marked completed. No AI overall summary was available
          when the session finished—you can still review the full transcript and
          question-level feedback below.
        </p>
      ) : (
        <div className="mi-overall-body">
          {fb.summary && <p className="mi-overall-summary">{fb.summary}</p>}

          <div className="mi-feedback-columns">
            {Array.isArray(fb.key_strengths) && fb.key_strengths.length > 0 && (
              <div className="mi-feedback-list-box is-emerald">
                <h5>Key Strengths</h5>
                <ul>
                  {fb.key_strengths.map((item, idx) => (
                    <li key={`ks-${idx}`}>{item}</li>
                  ))}
                </ul>
              </div>
            )}

            {Array.isArray(fb.priority_improvements) &&
              fb.priority_improvements.length > 0 && (
                <div className="mi-feedback-list-box is-amber">
                  <h5>Priority Improvements</h5>
                  <ul>
                    {fb.priority_improvements.map((item, idx) => (
                      <li key={`pi-${idx}`}>{item}</li>
                    ))}
                  </ul>
                </div>
              )}
          </div>

          {Array.isArray(fb.next_steps) && fb.next_steps.length > 0 && (
            <div className="mi-feedback-list-box is-lavender">
              <h5>Recommended Next Steps</h5>
              <ul>
                {fb.next_steps.map((step, idx) => (
                  <li key={`ns-${idx}`}>{step}</li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </section>
  );
}

function MockInterviews() {
  const { session: authSession } = useAuth();
  const accessToken = authSession?.access_token ?? null;

  // History state
  const [sessions, setSessions] = useState([]);
  const [loadingHistory, setLoadingHistory] = useState(true);
  const [reloadNonce, setReloadNonce] = useState(0);

  // Setup form state
  const [targetRole, setTargetRole] = useState("Full Stack Developer");
  const [persona, setPersona] = useState("Technical Lead");
  const [interviewType, setInterviewType] = useState("Mixed");
  const [difficulty, setDifficulty] = useState("Intermediate");
  const [questionCount, setQuestionCount] = useState(5);
  const [startingSession, setStartingSession] = useState(false);

  // Active conversational workspace state
  const [activeSession, setActiveSession] = useState(null);
  const [loadingSessionId, setLoadingSessionId] = useState(null);
  const [draftAnswer, setDraftAnswer] = useState("");
  const [submittingAnswer, setSubmittingAnswer] = useState(false);
  const [completingSession, setCompletingSession] = useState(false);
  const [deletingSessionId, setDeletingSessionId] = useState(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState(null);

  // Phase 2 Voice & Speech UI state (never requests mic until user opts in)
  const [responseMode, setResponseMode] = useState("typed");
  const [speechMuted, setSpeechMuted] = useState(false);
  const [interviewerSpeaking, setInterviewerSpeaking] = useState(false);
  const [voiceState, setVoiceState] = useState("idle");
  const [speechStopSignal, setSpeechStopSignal] = useState(0);
  const [micStopSignal, setMicStopSignal] = useState(0);

  // Feedback alerts & responsive room-opening stream state
  const [error, setError] = useState("");
  const [statusMessage, setStatusMessage] = useState("");
  const [pendingStartConfig, setPendingStartConfig] = useState(null);
  const [streamingQuestionText, setStreamingQuestionText] = useState("");
  const [startError, setStartError] = useState("");
  const [startErrorMeta, setStartErrorMeta] = useState(null);
  const [retryCooldownSec, setRetryCooldownSec] = useState(0);
  const startInFlightRef = useRef(false);
  const startAbortRef = useRef(null);

  useEffect(() => {
    return () => {
      if (startAbortRef.current) {
        startAbortRef.current.abort();
      }
    };
  }, []);

  useEffect(() => {
    if (retryCooldownSec <= 0) return undefined;
    const timer = window.setInterval(() => {
      setRetryCooldownSec((prev) => (prev > 1 ? prev - 1 : 0));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [retryCooldownSec]);

  useEffect(() => {
    const controller = new AbortController();
    let cancelled = false;

    async function loadHistory() {
      setLoadingHistory(true);
      setError("");
      try {
        const list = await getMyInterviewSessions({
          accessToken,
          signal: controller.signal,
        });
        if (!cancelled) {
          setSessions(list);
        }
      } catch (err) {
        if (!cancelled && err.name !== "AbortError") {
          setError(err.message || "Unable to load interview history.");
        }
      } finally {
        if (!cancelled) {
          setLoadingHistory(false);
        }
      }
    }

    loadHistory();

    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [accessToken, reloadNonce]);

  async function refreshHistory() {
    try {
      const list = await getMyInterviewSessions({ accessToken });
      setSessions(list);
    } catch {
      // Keep UI responsive
    }
  }

  async function runStartInterviewStream(config) {
    // Prevent duplicate Gemini calls from double-clicks, rapid clicks, or repeated renders
    if (startInFlightRef.current) {
      return;
    }
    startInFlightRef.current = true;
    setStartingSession(true);
    setPendingStartConfig(config);
    setStreamingQuestionText("");
    setStartError("");
    setStartErrorMeta(null);
    setRetryCooldownSec(0);
    setError("");
    setStatusMessage("");

    let preservedSessionId = config.session_id || null;

    const controller = new AbortController();
    startAbortRef.current = controller;
    let timedOut = false;
    const timeoutId = window.setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, 35000);

    try {
      const result = await startInterviewSessionStream(config, {
        accessToken,
        signal: controller.signal,
        onStatus: (evt) => {
          if (evt?.session_id) {
            preservedSessionId = evt.session_id;
            setPendingStartConfig((prev) =>
              prev ? { ...prev, session_id: evt.session_id } : prev
            );
          }
        },
        onDelta: (chunk) => {
          setStreamingQuestionText((prev) => prev + chunk);
        },
      });
      setActiveSession(result.data);
      setPendingStartConfig(null);
      setStreamingQuestionText("");
      setStartErrorMeta(null);
      setDraftAnswer("");
      setStatusMessage(
        `${result.data.persona || config.persona} is ready. Answer the opening question below.`
      );
      refreshHistory();
    } catch (err) {
      if (err.name === "AbortError" && !timedOut) {
        // User intentionally cancelled / navigated away
        return;
      }
      const nextSessionId = err.sessionId || preservedSessionId;
      if (nextSessionId) {
        setPendingStartConfig((prev) =>
          prev ? { ...prev, session_id: nextSessionId } : prev
        );
      }
      const isRetryable = timedOut ? true : err.retryable !== false;
      const waitSec =
        !timedOut && typeof err.retryAfterSeconds === "number" && err.retryAfterSeconds > 0
          ? Math.min(Math.ceil(err.retryAfterSeconds), 60)
          : 0;
      setStartErrorMeta({
        code: timedOut ? "CLIENT_TIMEOUT" : err.code || "START_FAILED",
        retryable: isRetryable,
        retryAfterSeconds: waitSec,
      });
      if (waitSec > 0 && isRetryable) {
        setRetryCooldownSec(waitSec);
      }
      setStartError(
        timedOut
          ? "Generating your first question timed out after 35 seconds. Your session is preserved—please click Retry."
          : err.message || "Unable to generate your first interview question. Please try again."
      );
    } finally {
      window.clearTimeout(timeoutId);
      startInFlightRef.current = false;
      if (startAbortRef.current === controller) {
        startAbortRef.current = null;
      }
      setStartingSession(false);
    }
  }

  async function handleStartSession(event) {
    event.preventDefault();
    if (startInFlightRef.current) return;

    if (targetRole.trim().length < 2) {
      setError("Please enter a target role (at least 2 characters).");
      return;
    }

    await runStartInterviewStream({
      target_role: targetRole.trim(),
      persona,
      interview_type: interviewType,
      difficulty,
      question_count: questionCount,
    });
  }

  function handleCancelPendingStart() {
    if (startAbortRef.current) {
      startAbortRef.current.abort();
    }
    startInFlightRef.current = false;
    setStartingSession(false);
    setPendingStartConfig(null);
    setStreamingQuestionText("");
    setStartError("");
    setStartErrorMeta(null);
    setRetryCooldownSec(0);
  }

  async function handleOpenSession(sessionId) {
    setLoadingSessionId(sessionId);
    setError("");
    setStatusMessage("");
    try {
      const detail = await getInterviewSession(sessionId, { accessToken });
      setActiveSession(detail);
      setDraftAnswer("");
    } catch (err) {
      setError(err.message || "Unable to open interview session.");
    } finally {
      setLoadingSessionId(null);
    }
  }

  const allTurns = activeSession?.answers || [];
  const activePrompt =
    activeSession?.status !== "Completed"
      ? allTurns.find((turn) => !turn.answer_text) ?? null
      : null;
  const answeredTurns = allTurns.filter((turn) => Boolean(turn.answer_text));
  const followUpCount = allTurns.filter((turn) => turn.is_follow_up).length;

  const totalMainQuestions = activeSession?.total_questions || 0;
  const answeredMainQuestions = activeSession?.answered_questions || 0;
  const progressPct =
    totalMainQuestions > 0
      ? Math.min(
        100,
        Math.round((answeredMainQuestions / totalMainQuestions) * 100)
      )
      : 0;
  const readyToComplete =
    Boolean(activeSession) &&
    activeSession.status !== "Completed" &&
    !activePrompt &&
    answeredMainQuestions >= totalMainQuestions;

  async function handleSubmitAnswer(event) {
    event.preventDefault();
    if (!activeSession || !activePrompt || submittingAnswer) return;

    const trimmed = draftAnswer.trim();
    if (trimmed.length < 5) {
      setError(
        "Please write a response of at least 5 characters before submitting."
      );
      return;
    }

    setSubmittingAnswer(true);
    setSpeechStopSignal((n) => n + 1);
    setMicStopSignal((n) => n + 1);
    setError("");
    setStatusMessage("");
    try {
      const { answer: savedAnswer, next_question, session_ready_to_complete } =
        await submitInterviewAnswer(
          activeSession.id,
          {
            question_order: activePrompt.question_order,
            answer_text: trimmed,
          },
          { accessToken }
        );

      setActiveSession((prev) => {
        if (!prev) return prev;
        const updatedAnswers = prev.answers.map((ans) =>
          ans.question_order === savedAnswer.question_order ? savedAnswer : ans
        );
        if (
          next_question &&
          !updatedAnswers.some(
            (ans) => ans.question_order === next_question.question_order
          )
        ) {
          updatedAnswers.push(next_question);
        }
        const mainAnswered = updatedAnswers.filter(
          (ans) => !ans.is_follow_up && Boolean(ans.answer_text)
        ).length;
        return {
          ...prev,
          answered_questions: Math.min(mainAnswered, prev.total_questions),
          answers: updatedAnswers,
        };
      });

      setDraftAnswer("");
      if (session_ready_to_complete) {
        setStatusMessage(
          "All planned interview questions are answered. Click Complete Session for your overall summary."
        );
      } else if (next_question?.is_follow_up) {
        setStatusMessage(
          `${activeSession.persona || "Interviewer"} asked a contextual follow-up based on your answer.`
        );
      } else if (savedAnswer.feedback_status === "evaluated") {
        setStatusMessage("Answer evaluated and next question prepared.");
      } else {
        setStatusMessage(
          "Answer saved without AI feedback; next question is ready below."
        );
      }
      await refreshHistory();
    } catch (err) {
      setError(err.message || "Unable to submit your answer.");
    } finally {
      setSubmittingAnswer(false);
    }
  }

  async function handleCompleteSession() {
    if (!activeSession || completingSession) return;
    setSpeechStopSignal((n) => n + 1);
    setMicStopSignal((n) => n + 1);
    setCompletingSession(true);
    setError("");
    setStatusMessage("");
    try {
      const completed = await completeInterviewSession(activeSession.id, {
        accessToken,
      });
      setActiveSession(completed);
      setStatusMessage("Interview session completed.");
      await refreshHistory();
    } catch (err) {
      setError(err.message || "Unable to complete interview session.");
    } finally {
      setCompletingSession(false);
    }
  }

  async function handleDeleteSession(sessionId) {
    setDeletingSessionId(sessionId);
    setError("");
    setStatusMessage("");
    try {
      await deleteInterviewSession(sessionId, { accessToken });
      setConfirmDeleteId(null);
      if (activeSession?.id === sessionId) {
        setActiveSession(null);
      }
      setSessions((prev) => prev.filter((item) => item.id !== sessionId));
      setStatusMessage("Interview session deleted.");
    } catch (err) {
      setError(err.message || "Unable to delete interview session.");
    } finally {
      setDeletingSessionId(null);
    }
  }

  // Compute human-readable main question numbers for transcript labeling
  const mainNumberByOrder = {};
  let mainCounter = 0;
  for (const turn of allTurns) {
    if (!turn.is_follow_up) {
      mainCounter += 1;
      mainNumberByOrder[turn.question_order] = mainCounter;
    }
  }

  return (
    <div className="mi-page">
      {/* Page Header */}
      <header className="mi-hero">
        <div className="mi-hero-copy">
          <p className="mi-eyebrow">
            <MessageSquare size={14} aria-hidden="true" />
            CAREER TOOLS • CONVERSATIONAL INTERVIEWER
          </p>
          <h1>Mock Interviews</h1>
          <p className="mi-hero-subtitle">
            Practice realistic multi-turn interviews with an HR Recruiter,
            Technical Lead, or Hiring Manager persona—complete with contextual
            follow-up questions and evidence-based feedback.
          </p>
        </div>

        {activeSession && (
          <button
            type="button"
            className="mi-btn mi-btn-secondary"
            onClick={() => {
              setSpeechStopSignal((n) => n + 1);
              setMicStopSignal((n) => n + 1);
              setActiveSession(null);
              setDraftAnswer("");
              setError("");
              setStatusMessage("");
            }}
          >
            <ArrowLeft size={15} aria-hidden="true" />
            All Sessions
          </button>
        )}
      </header>

      {/* Alerts */}
      {error && (
        <div className="mi-alert mi-alert-error" role="alert">
          <div className="mi-alert-body">
            <AlertCircle size={17} aria-hidden="true" />
            <span>{error}</span>
          </div>
          {!activeSession && (
            <button
              type="button"
              className="mi-btn mi-btn-secondary mi-btn-sm"
              onClick={() => setReloadNonce((n) => n + 1)}
            >
              <RefreshCw size={14} />
              Retry
            </button>
          )}
        </div>
      )}

      {statusMessage && (
        <div className="mi-alert mi-alert-success" role="status">
          <div className="mi-alert-body">
            <CheckCircle2 size={17} aria-hidden="true" />
            <span>{statusMessage}</span>
          </div>
        </div>
      )}

      {/* RESPONSIVE INTERVIEW ROOM: PREPARING / STREAMING FIRST QUESTION */}
      {!activeSession && pendingStartConfig ? (
        <div className="mi-workspace">
          <section className="mi-card mi-session-bar">
            <div className="mi-session-bar-top">
              <div>
                <h2>{pendingStartConfig.target_role}</h2>
                <div className="mi-badge-row">
                  <span className="mi-pill is-persona">
                    {pendingStartConfig.persona}
                  </span>
                  <span className="mi-pill is-lavender">
                    {pendingStartConfig.interview_type}
                  </span>
                  <span className="mi-pill is-blue">
                    {pendingStartConfig.difficulty}
                  </span>
                  <span className="mi-pill is-warning">Connecting</span>
                </div>
              </div>
              <div className="mi-session-bar-actions">
                <button
                  type="button"
                  className="mi-btn mi-btn-secondary"
                  onClick={handleCancelPendingStart}
                >
                  <ArrowLeft size={15} />
                  Back to Setup
                </button>
              </div>
            </div>
          </section>

          <section
            className="mi-card mi-preparing-card"
            aria-live="polite"
            aria-busy={startingSession}
          >
            {startError ? (
              <div className="mi-preparing-error" role="alert">
                <AlertCircle size={22} aria-hidden="true" />
                <div>
                  <h3>
                    {startErrorMeta?.code === "GEMINI_QUOTA_EXHAUSTED"
                      ? "Gemini API Quota Exhausted"
                      : "Could Not Prepare Opening Question"}
                  </h3>
                  <p>{startError}</p>
                  {pendingStartConfig.session_id && (
                    <p className="mi-char-hint">
                      Your interview session is preserved—retrying will reuse it without creating a duplicate.
                    </p>
                  )}
                  <div className="mi-preparing-actions">
                    {startErrorMeta?.retryable !== false && (
                      <button
                        type="button"
                        className="mi-btn mi-btn-primary"
                        disabled={startingSession || retryCooldownSec > 0}
                        onClick={() => runStartInterviewStream(pendingStartConfig)}
                      >
                        <RefreshCw size={15} />
                        {retryCooldownSec > 0
                          ? `Retry available in ${retryCooldownSec}s`
                          : "Retry First Question"}
                      </button>
                    )}
                    <button
                      type="button"
                      className="mi-btn mi-btn-secondary"
                      onClick={handleCancelPendingStart}
                    >
                      Change Interview Settings
                    </button>
                  </div>
                </div>
              </div>
            ) : (
              <div className="mi-preparing-body">
                <div className="mi-preparing-status">
                  <Loader2 size={20} className="mi-spin" aria-hidden="true" />
                  <div>
                    <h3>Preparing your first question...</h3>
                    <p>
                      {pendingStartConfig.persona} is tailoring a role-specific
                      opening question for {pendingStartConfig.target_role}.
                    </p>
                  </div>
                </div>

                {streamingQuestionText && (
                  <div className="mi-preparing-stream">
                    <span className="mi-pill is-lavender">Live Question</span>
                    <p>{streamingQuestionText}</p>
                  </div>
                )}
              </div>
            )}
          </section>
        </div>
      ) : activeSession ? (
        <div className="mi-workspace">
          <section className="mi-card mi-session-bar">
            <div className="mi-session-bar-top">
              <div>
                <h2>{activeSession.target_role}</h2>
                <div className="mi-badge-row">
                  <span className="mi-pill is-persona">
                    {activeSession.persona || "Technical Lead"}
                  </span>
                  <span className="mi-pill is-lavender">
                    {activeSession.interview_type}
                  </span>
                  <span className="mi-pill is-blue">
                    {activeSession.difficulty}
                  </span>
                  <span
                    className={`mi-pill ${activeSession.status === "Completed"
                      ? "is-success"
                      : "is-warning"
                      }`}
                  >
                    {activeSession.status}
                  </span>
                </div>
              </div>

              <div className="mi-session-bar-actions">
                {activeSession.status !== "Completed" && (
                  <button
                    type="button"
                    className="mi-btn mi-btn-primary"
                    disabled={completingSession || submittingAnswer}
                    onClick={handleCompleteSession}
                  >
                    {completingSession ? (
                      <>
                        <Loader2 size={15} className="mi-spin" />
                        Completing...
                      </>
                    ) : (
                      <>
                        <CheckCircle2 size={15} />
                        Complete Session
                      </>
                    )}
                  </button>
                )}
              </div>
            </div>

            <div className="mi-progress-wrap">
              <div className="mi-progress-labels">
                <span>
                  Main Questions: <strong>{answeredMainQuestions}</strong> of{" "}
                  <strong>{totalMainQuestions}</strong> completed
                  {followUpCount > 0
                    ? ` · ${followUpCount} follow-up${followUpCount === 1 ? "" : "s"
                    }`
                    : ""}
                </span>
                <strong>{progressPct}%</strong>
              </div>
              <div
                className="mi-progress-track"
                role="progressbar"
                aria-label="Interview main question progress"
                aria-valuenow={progressPct}
                aria-valuemin={0}
                aria-valuemax={100}
              >
                <div
                  className="mi-progress-fill"
                  style={{ width: `${progressPct}%` }}
                />
              </div>
            </div>
          </section>

          <OverallFeedbackPanel session={activeSession} />

          {/* Conversational Transcript */}
          {answeredTurns.length > 0 && (
            <section
              className="mi-transcript-stack"
              aria-label="Interview conversation transcript"
            >
              {answeredTurns.map((turn) => {
                const label = turn.is_follow_up
                  ? `Follow-Up to Q${mainNumberByOrder[turn.parent_question_order] ||
                  turn.parent_question_order ||
                  ""
                  }`
                  : `Main Question ${mainNumberByOrder[turn.question_order] || turn.question_order}`;

                return (
                  <article
                    key={turn.id || turn.question_order}
                    className={`mi-card mi-turn-card ${turn.is_follow_up ? "is-follow-up" : ""
                      }`}
                  >
                    <div className="mi-turn-interviewer">
                      <div className="mi-question-meta">
                        <span className="mi-question-counter">
                          {turn.is_follow_up && (
                            <CornerDownRight size={13} aria-hidden="true" />
                          )}
                          {label} · {activeSession.persona || "Interviewer"}
                        </span>
                        {turn.question_category && (
                          <span className="mi-pill is-lavender">
                            {turn.question_category}
                          </span>
                        )}
                      </div>
                      <h3 className="mi-transcript-question">
                        {turn.question_text}
                      </h3>
                    </div>

                    <div className="mi-turn-candidate">
                      <span className="mi-candidate-label">Your Answer</span>
                      <p>{turn.answer_text}</p>
                    </div>

                    {activeSession.status === "Completed" ? (
                      <AnswerFeedbackCard answer={turn} />
                    ) : (
                      <div className="mi-eval-deferred-note">
                        <CheckCircle2 size={14} aria-hidden="true" />
                        <span>
                          Response recorded — detailed role-based evaluation will appear after you complete the interview.
                        </span>
                      </div>
                    )}
                  </article>
                );
              })}
            </section>
          )}

          {/* Active Unanswered Question Prompt */}
          {activePrompt && (
            <section
              className={`mi-card mi-question-card ${activePrompt.is_follow_up ? "is-follow-up-prompt" : ""
                }`}
              aria-label="Current interview question"
            >
              <div className="mi-question-meta">
                <span className="mi-question-counter">
                  {activePrompt.is_follow_up ? (
                    <>
                      <CornerDownRight size={14} aria-hidden="true" />
                      Contextual Follow-Up ·{" "}
                      {activeSession.persona || "Interviewer"}
                    </>
                  ) : (
                    <>
                      Main Question{" "}
                      {mainNumberByOrder[activePrompt.question_order] || 1} of{" "}
                      {totalMainQuestions} ·{" "}
                      {activeSession.persona || "Interviewer"}
                    </>
                  )}
                </span>
                <div className="mi-status-indicators">
                  <span
                    className={`mi-live-state ${voiceState === "recording"
                      ? "is-recording"
                      : interviewerSpeaking
                        ? "is-speaking"
                        : draftAnswer.trim().length >= 5
                          ? "is-ready"
                          : "is-waiting"
                      }`}
                  >
                    {voiceState === "recording"
                      ? "Candidate recording"
                      : voiceState === "processing"
                        ? "Processing transcript"
                        : interviewerSpeaking
                          ? "Interviewer speaking"
                          : draftAnswer.trim().length >= 5
                            ? "Ready to submit"
                            : "Interviewer waiting"}
                  </span>
                  {activePrompt.question_category && (
                    <span className="mi-pill is-lavender">
                      {activePrompt.question_category}
                    </span>
                  )}
                </div>
              </div>

              <h3 className="mi-question-text">{activePrompt.question_text}</h3>

              <InterviewerSpeechControls
                questionKey={`${activeSession.id}:${activePrompt.question_order}`}
                questionText={activePrompt.question_text}
                persona={activeSession.persona || "Technical Lead"}
                muted={speechMuted}
                stopSignal={speechStopSignal}
                onToggleMute={() => setSpeechMuted((prev) => !prev)}
                onSpeakingChange={setInterviewerSpeaking}
              />

              <VoiceResponseBar
                responseMode={responseMode}
                draftAnswer={draftAnswer}
                disabled={submittingAnswer}
                stopSignal={micStopSignal}
                onModeChange={setResponseMode}
                onDraftChange={setDraftAnswer}
                onRecordingStateChange={setVoiceState}
                onBeforeStartRecording={() =>
                  setSpeechStopSignal((n) => n + 1)
                }
              />

              <form onSubmit={handleSubmitAnswer} className="mi-answer-form">
                <label htmlFor="mi-answer-textarea">
                  {responseMode === "voice"
                    ? "Editable Voice Transcript (review before submitting)"
                    : "Your Typed Response"}
                </label>
                <textarea
                  id="mi-answer-textarea"
                  rows="5"
                  value={draftAnswer}
                  disabled={submittingAnswer}
                  onChange={(e) => setDraftAnswer(e.target.value)}
                  placeholder={
                    responseMode === "voice"
                      ? "Click Start Microphone above to dictate your answer, then review or edit the transcript here..."
                      : "Write a clear, evidence-based response referencing your actual projects, decisions, or coursework..."
                  }
                />

                <div className="mi-question-actions">
                  <span className="mi-char-hint">
                    {draftAnswer.trim().length} / 4000 characters
                  </span>

                  <button
                    type="submit"
                    className="mi-btn mi-btn-primary"
                    disabled={submittingAnswer || voiceState === "recording"}
                  >
                    {submittingAnswer ? (
                      <>
                        <Loader2 size={15} className="mi-spin" />
                        Evaluating &amp; Preparing Next Turn...
                      </>
                    ) : (
                      <>
                        <Send size={15} />
                        Submit Answer
                      </>
                    )}
                  </button>
                </div>
              </form>
            </section>
          )}

          {readyToComplete && (
            <section className="mi-card mi-ready-card">
              <div>
                <h3>All Planned Questions Completed</h3>
                <p>
                  You have finished all {totalMainQuestions} main questions
                  {followUpCount > 0 ? ` and ${followUpCount} follow-up(s)` : ""}
                  . Complete the session to generate your overall interview
                  summary.
                </p>
              </div>
              <button
                type="button"
                className="mi-btn mi-btn-primary"
                disabled={completingSession}
                onClick={handleCompleteSession}
              >
                {completingSession ? (
                  <>
                    <Loader2 size={15} className="mi-spin" />
                    Generating Summary...
                  </>
                ) : (
                  <>
                    <Trophy size={15} />
                    Complete &amp; Summarize Session
                  </>
                )}
              </button>
            </section>
          )}
        </div>
      ) : (
        /* SETUP SCREEN + INTERVIEW HISTORY */
        <div className="mi-landing-grid">
          <section className="mi-card mi-setup-card" aria-label="Interview setup">
            <div className="mi-card-head">
              <h2>Start a Conversational Interview</h2>
              <p>
                Choose an interviewer persona, target role, focus area, and
                difficulty to start a dynamic interview.
              </p>
            </div>

            <form className="mi-setup-form" onSubmit={handleStartSession}>
              <div className="mi-field">
                <label>Interviewer Persona</label>
                <div className="mi-persona-grid">
                  {PERSONA_OPTIONS.map((item) => {
                    const IconComponent = item.icon;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        className={`mi-persona-card ${persona === item.id ? "is-selected" : ""
                          }`}
                        onClick={() => setPersona(item.id)}
                      >
                        <div className="mi-persona-top">
                          <IconComponent size={16} aria-hidden="true" />
                          <strong>{item.label}</strong>
                        </div>
                        <span>{item.description}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="mi-field">
                <label htmlFor="mi-role-input">
                  Target Role <span className="mi-required">*</span>
                </label>
                <input
                  id="mi-role-input"
                  type="text"
                  value={targetRole}
                  onChange={(e) => setTargetRole(e.target.value)}
                  placeholder="e.g., Backend Developer, Data Analyst"
                  required
                />
                <div className="mi-role-chips">
                  {ROLE_SUGGESTIONS.map((role) => (
                    <button
                      key={role}
                      type="button"
                      className={`mi-role-chip ${targetRole === role ? "is-selected" : ""
                        }`}
                      onClick={() => setTargetRole(role)}
                    >
                      {role}
                    </button>
                  ))}
                </div>
              </div>

              <div className="mi-field">
                <label>Interview Type</label>
                <div className="mi-option-grid">
                  {INTERVIEW_TYPES.map((type) => (
                    <button
                      key={type}
                      type="button"
                      className={`mi-option-btn ${interviewType === type ? "is-selected" : ""
                        }`}
                      onClick={() => setInterviewType(type)}
                    >
                      {type}
                    </button>
                  ))}
                </div>
              </div>

              <div className="mi-field">
                <label>Difficulty</label>
                <div className="mi-option-grid is-three">
                  {DIFFICULTIES.map((level) => (
                    <button
                      key={level}
                      type="button"
                      className={`mi-option-btn ${difficulty === level ? "is-selected" : ""
                        }`}
                      onClick={() => setDifficulty(level)}
                    >
                      {level}
                    </button>
                  ))}
                </div>
              </div>

              <div className="mi-field">
                <label htmlFor="mi-qcount-select">Main Questions</label>
                <select
                  id="mi-qcount-select"
                  value={questionCount}
                  onChange={(e) => setQuestionCount(Number(e.target.value))}
                >
                  {QUESTION_COUNTS.map((n) => (
                    <option key={n} value={n}>
                      {n} Main Questions (+ contextual follow-ups)
                    </option>
                  ))}
                </select>
              </div>

              <button
                type="submit"
                className="mi-btn mi-btn-primary mi-start-btn"
                disabled={startingSession}
              >
                {startingSession ? (
                  <>
                    <Loader2 size={16} className="mi-spin" />
                    Preparing Opening Question...
                  </>
                ) : (
                  <>
                    <Play size={16} />
                    Start Mock Interview
                  </>
                )}
              </button>
            </form>
          </section>

          <section
            className="mi-card mi-history-card"
            aria-label="Interview history"
          >
            <div className="mi-card-head">
              <h2>Interview History ({sessions.length})</h2>
              <p>Resume in-progress interviews or review completed transcripts.</p>
            </div>

            {loadingHistory ? (
              <div
                className="mi-history-list"
                role="status"
                aria-label="Loading sessions"
              >
                {[1, 2, 3].map((slot) => (
                  <div
                    className="mi-skeleton-row"
                    key={slot}
                    aria-hidden="true"
                  />
                ))}
              </div>
            ) : sessions.length === 0 ? (
              <div className="mi-empty-box">
                <MessageSquare size={24} aria-hidden="true" />
                <h3>No Mock Interviews Yet</h3>
                <p>
                  Select an interviewer persona and start your first
                  conversational practice session on the left.
                </p>
              </div>
            ) : (
              <div className="mi-history-list">
                {sessions.map((item) => {
                  const pct =
                    item.total_questions > 0
                      ? Math.min(
                        100,
                        Math.round(
                          (item.answered_questions / item.total_questions) *
                          100
                        )
                      )
                      : 0;
                  const isLoadingItem = loadingSessionId === item.id;
                  const isDeletingItem = deletingSessionId === item.id;

                  return (
                    <article className="mi-history-item" key={item.id}>
                      <div className="mi-history-top">
                        <div>
                          <h3>{item.target_role}</h3>
                          <div className="mi-badge-row">
                            <span className="mi-pill is-persona">
                              {item.persona || "Technical Lead"}
                            </span>
                            <span className="mi-pill is-lavender">
                              {item.interview_type}
                            </span>
                            <span className="mi-pill is-blue">
                              {item.difficulty}
                            </span>
                            <span
                              className={`mi-pill ${item.status === "Completed"
                                ? "is-success"
                                : "is-warning"
                                }`}
                            >
                              {item.status}
                            </span>
                          </div>
                        </div>
                        <span className="mi-history-date">
                          {formatDate(item.created_at)}
                        </span>
                      </div>

                      <div className="mi-history-progress">
                        <span>
                          {item.answered_questions}/{item.total_questions} main
                          questions ({pct}%)
                        </span>
                        <div className="mi-progress-track is-sm">
                          <div
                            className="mi-progress-fill"
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </div>

                      <div className="mi-history-actions">
                        <button
                          type="button"
                          className="mi-btn mi-btn-soft mi-btn-sm"
                          disabled={isLoadingItem}
                          onClick={() => handleOpenSession(item.id)}
                        >
                          {isLoadingItem ? (
                            <Loader2 size={14} className="mi-spin" />
                          ) : item.status === "Completed" ? (
                            <Eye size={14} />
                          ) : (
                            <Play size={14} />
                          )}
                          {item.status === "Completed" ? "Review" : "Resume"}
                        </button>

                        {confirmDeleteId === item.id ? (
                          <>
                            <button
                              type="button"
                              className="mi-btn mi-btn-danger mi-btn-sm"
                              disabled={isDeletingItem}
                              onClick={() => handleDeleteSession(item.id)}
                            >
                              Confirm
                            </button>
                            <button
                              type="button"
                              className="mi-btn mi-btn-secondary mi-btn-sm"
                              onClick={() => setConfirmDeleteId(null)}
                            >
                              Cancel
                            </button>
                          </>
                        ) : (
                          <button
                            type="button"
                            className="mi-btn mi-btn-danger-ghost mi-btn-sm"
                            onClick={() => setConfirmDeleteId(item.id)}
                          >
                            <Trash2 size={14} />
                            Delete
                          </button>
                        )}
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );
}

export default MockInterviews;
