import { useEffect, useState } from "react";
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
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
} from "lucide-react";
import { useAuth } from "../context/AuthContext";
import {
  completeInterviewSession,
  deleteInterviewSession,
  getInterviewSession,
  getMyInterviewSessions,
  startInterviewSession,
  submitInterviewAnswer,
} from "../services/api";
import "../styles/mockInterviews.css";

const INTERVIEW_TYPES = ["Mixed", "Technical", "Behavioral", "HR"];
const DIFFICULTIES = ["Beginner", "Intermediate", "Advanced"];
const QUESTION_COUNTS = [3, 4, 5, 6, 7, 8];
const ROLE_SUGGESTIONS = [
  "Full Stack Developer",
  "Backend Developer",
  "Frontend Developer",
  "Python Developer",
  "Data Analyst",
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
    return (
      <section className="mi-feedback-card is-evaluated" aria-label="AI Answer Feedback">
        <div className="mi-feedback-head">
          <div className="mi-feedback-title">
            <Sparkles size={16} aria-hidden="true" />
            <h3>AI Answer Evaluation</h3>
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
        </div>

        <div className="mi-feedback-columns">
          {Array.isArray(fb.strengths) && fb.strengths.length > 0 && (
            <div className="mi-feedback-list-box is-emerald">
              <h4>Strengths</h4>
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
                <h4>Improvement Suggestions</h4>
                <ul>
                  {fb.areas_for_improvement.map((item, idx) => (
                    <li key={`imp-${idx}`}>{item}</li>
                  ))}
                </ul>
              </div>
            )}
        </div>

        {fb.actionable_tip && (
          <div className="mi-tip-box">
            <Lightbulb size={15} aria-hidden="true" />
            <span>
              <strong>Actionable Tip:</strong> {fb.actionable_tip}
            </span>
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
            <h3>AI Feedback Unavailable</h3>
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
          <h3>Evaluation Pending</h3>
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
    <section className="mi-card mi-overall-card" aria-label="Overall interview summary">
      <div className="mi-feedback-head">
        <div className="mi-feedback-title">
          <Trophy size={18} aria-hidden="true" />
          <h2>Overall Session Feedback</h2>
        </div>
        <span className="mi-pill is-success">Session Completed</span>
      </div>

      {!fb ? (
        <p className="mi-feedback-note">
          This session is marked completed. No AI overall summary was available when
          the session finished—you can still review all your submitted answers and
          question-level feedback below.
        </p>
      ) : (
        <div className="mi-overall-body">
          {fb.summary && <p className="mi-overall-summary">{fb.summary}</p>}

          <div className="mi-feedback-columns">
            {Array.isArray(fb.key_strengths) && fb.key_strengths.length > 0 && (
              <div className="mi-feedback-list-box is-emerald">
                <h4>Key Strengths</h4>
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
                  <h4>Priority Improvements</h4>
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
              <h4>Recommended Next Steps</h4>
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
  const [interviewType, setInterviewType] = useState("Mixed");
  const [difficulty, setDifficulty] = useState("Intermediate");
  const [questionCount, setQuestionCount] = useState(5);
  const [startingSession, setStartingSession] = useState(false);

  // Active workspace state
  const [activeSession, setActiveSession] = useState(null);
  const [loadingSessionId, setLoadingSessionId] = useState(null);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [draftsByOrder, setDraftsByOrder] = useState({});
  const [submittingAnswer, setSubmittingAnswer] = useState(false);
  const [completingSession, setCompletingSession] = useState(false);
  const [deletingSessionId, setDeletingSessionId] = useState(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState(null);

  // Feedback alerts
  const [error, setError] = useState("");
  const [statusMessage, setStatusMessage] = useState("");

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

  async function handleStartSession(event) {
    event.preventDefault();
    setError("");
    setStatusMessage("");

    if (targetRole.trim().length < 2) {
      setError("Please enter a target role (at least 2 characters).");
      return;
    }

    setStartingSession(true);
    try {
      const created = await startInterviewSession(
        {
          target_role: targetRole.trim(),
          interview_type: interviewType,
          difficulty,
          question_count: questionCount,
        },
        { accessToken }
      );
      setActiveSession(created);
      setCurrentIndex(0);
      setDraftsByOrder({});
      setStatusMessage("Mock interview session started. Answer Question 1 below.");
      await refreshHistory();
    } catch (err) {
      setError(err.message || "Unable to start mock interview session.");
    } finally {
      setStartingSession(false);
    }
  }

  async function handleOpenSession(sessionId) {
    setLoadingSessionId(sessionId);
    setError("");
    setStatusMessage("");
    try {
      const detail = await getInterviewSession(sessionId, { accessToken });
      setActiveSession(detail);
      setDraftsByOrder({});
      // Jump to first unanswered question if In Progress, else Question 1
      const firstUnansweredIdx = (detail.answers || []).findIndex(
        (ans) => !ans.answer_text
      );
      setCurrentIndex(
        detail.status === "In Progress" && firstUnansweredIdx >= 0
          ? firstUnansweredIdx
          : 0
      );
    } catch (err) {
      setError(err.message || "Unable to open interview session.");
    } finally {
      setLoadingSessionId(null);
    }
  }

  async function handleSubmitAnswer(event) {
    event.preventDefault();
    if (!activeSession || submittingAnswer) return;

    const currentQuestion = activeSession.answers?.[currentIndex];
    if (!currentQuestion || currentQuestion.answer_text) return;

    const draftText = (draftsByOrder[currentQuestion.question_order] || "").trim();
    if (draftText.length < 5) {
      setError("Please write a response of at least 5 characters before submitting.");
      return;
    }

    setSubmittingAnswer(true);
    setError("");
    setStatusMessage("");
    try {
      const savedAnswer = await submitInterviewAnswer(
        activeSession.id,
        {
          question_order: currentQuestion.question_order,
          answer_text: draftText,
        },
        { accessToken }
      );

      setActiveSession((prev) => {
        if (!prev) return prev;
        const updatedAnswers = prev.answers.map((ans) =>
          ans.question_order === savedAnswer.question_order ? savedAnswer : ans
        );
        const answeredCount = updatedAnswers.filter(
          (ans) => Boolean(ans.answer_text)
        ).length;
        return {
          ...prev,
          answered_questions: answeredCount,
          answers: updatedAnswers,
        };
      });

      setStatusMessage(
        savedAnswer.feedback_status === "evaluated"
          ? "Answer submitted and evaluated."
          : "Answer saved. AI feedback was unavailable for this response."
      );
      await refreshHistory();
    } catch (err) {
      setError(err.message || "Unable to submit your answer.");
    } finally {
      setSubmittingAnswer(false);
    }
  }

  async function handleCompleteSession() {
    if (!activeSession || completingSession) return;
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

  const currentQuestion = activeSession?.answers?.[currentIndex] ?? null;
  const totalQuestions = activeSession?.total_questions || activeSession?.answers?.length || 0;
  const answeredQuestions = activeSession?.answered_questions || 0;
  const progressPct =
    totalQuestions > 0 ? Math.round((answeredQuestions / totalQuestions) * 100) : 0;

  return (
    <div className="mi-page">
      {/* Page Header */}
      <header className="mi-hero">
        <div className="mi-hero-copy">
          <p className="mi-eyebrow">
            <MessageSquare size={14} aria-hidden="true" />
            CAREER TOOLS
          </p>
          <h1>Mock Interviews</h1>
          <p className="mi-hero-subtitle">
            Practice structured technical, behavioral, and HR interview questions
            for your target role and review honest, constructive feedback.
          </p>
        </div>

        {activeSession && (
          <button
            type="button"
            className="mi-btn mi-btn-secondary"
            onClick={() => {
              setActiveSession(null);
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

      {/* ACTIVE INTERVIEW WORKSPACE */}
      {activeSession ? (
        <div className="mi-workspace">
          <section className="mi-card mi-session-bar">
            <div className="mi-session-bar-top">
              <div>
                <h2>{activeSession.target_role}</h2>
                <div className="mi-badge-row">
                  <span className="mi-pill is-lavender">
                    {activeSession.interview_type}
                  </span>
                  <span className="mi-pill is-blue">
                    {activeSession.difficulty}
                  </span>
                  <span
                    className={`mi-pill ${
                      activeSession.status === "Completed"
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
                  Progress: <strong>{answeredQuestions}</strong> of{" "}
                  <strong>{totalQuestions}</strong> questions answered
                </span>
                <strong>{progressPct}%</strong>
              </div>
              <div
                className="mi-progress-track"
                role="progressbar"
                aria-label="Interview progress"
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

            <div className="mi-question-stepper" role="navigation" aria-label="Question navigator">
              {(activeSession.answers || []).map((ans, idx) => (
                <button
                  key={ans.id || ans.question_order}
                  type="button"
                  className={`mi-step-pill ${
                    idx === currentIndex ? "is-current" : ""
                  } ${ans.answer_text ? "is-answered" : ""}`}
                  onClick={() => {
                    setCurrentIndex(idx);
                    setError("");
                  }}
                >
                  Q{ans.question_order}
                </button>
              ))}
            </div>
          </section>

          <OverallFeedbackPanel session={activeSession} />

          {currentQuestion && (
            <section className="mi-card mi-question-card">
              <div className="mi-question-meta">
                <span className="mi-question-counter">
                  Question {currentQuestion.question_order} of {totalQuestions}
                </span>
                {currentQuestion.question_category && (
                  <span className="mi-pill is-lavender">
                    {currentQuestion.question_category}
                  </span>
                )}
              </div>

              <h3 className="mi-question-text">{currentQuestion.question_text}</h3>

              <form onSubmit={handleSubmitAnswer} className="mi-answer-form">
                <label htmlFor="mi-answer-textarea">
                  {currentQuestion.answer_text
                    ? "Your Submitted Answer"
                    : "Your Answer"}
                </label>
                <textarea
                  id="mi-answer-textarea"
                  rows="6"
                  value={
                    currentQuestion.answer_text ??
                    draftsByOrder[currentQuestion.question_order] ??
                    ""
                  }
                  disabled={
                    Boolean(currentQuestion.answer_text) ||
                    activeSession.status === "Completed" ||
                    submittingAnswer
                  }
                  onChange={(e) =>
                    setDraftsByOrder((prev) => ({
                      ...prev,
                      [currentQuestion.question_order]: e.target.value,
                    }))
                  }
                  placeholder="Structure your answer clearly with concrete examples, reasoning, and outcomes..."
                />

                <div className="mi-question-actions">
                  <div className="mi-nav-buttons">
                    <button
                      type="button"
                      className="mi-btn mi-btn-secondary mi-btn-sm"
                      disabled={currentIndex <= 0}
                      onClick={() => {
                        setCurrentIndex((i) => Math.max(0, i - 1));
                        setError("");
                      }}
                    >
                      <ChevronLeft size={15} />
                      Previous
                    </button>
                    <button
                      type="button"
                      className="mi-btn mi-btn-secondary mi-btn-sm"
                      disabled={currentIndex >= totalQuestions - 1}
                      onClick={() => {
                        setCurrentIndex((i) =>
                          Math.min(totalQuestions - 1, i + 1)
                        );
                        setError("");
                      }}
                    >
                      Next
                      <ChevronRight size={15} />
                    </button>
                  </div>

                  {!currentQuestion.answer_text &&
                    activeSession.status !== "Completed" && (
                      <button
                        type="submit"
                        className="mi-btn mi-btn-primary"
                        disabled={submittingAnswer}
                      >
                        {submittingAnswer ? (
                          <>
                            <Loader2 size={15} className="mi-spin" />
                            Submitting &amp; Evaluating...
                          </>
                        ) : (
                          <>
                            <Send size={15} />
                            Submit Answer
                          </>
                        )}
                      </button>
                    )}
                </div>
              </form>

              <AnswerFeedbackCard answer={currentQuestion} />
            </section>
          )}
        </div>
      ) : (
        /* SETUP SCREEN + INTERVIEW HISTORY */
        <div className="mi-landing-grid">
          <section className="mi-card mi-setup-card" aria-label="Interview setup">
            <div className="mi-card-head">
              <h2>Start a New Practice Session</h2>
              <p>
                Configure your target role, focus area, and difficulty to begin a
                guided interview session.
              </p>
            </div>

            <form className="mi-setup-form" onSubmit={handleStartSession}>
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
                      className={`mi-role-chip ${
                        targetRole === role ? "is-selected" : ""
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
                      className={`mi-option-btn ${
                        interviewType === type ? "is-selected" : ""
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
                      className={`mi-option-btn ${
                        difficulty === level ? "is-selected" : ""
                      }`}
                      onClick={() => setDifficulty(level)}
                    >
                      {level}
                    </button>
                  ))}
                </div>
              </div>

              <div className="mi-field">
                <label htmlFor="mi-qcount-select">Number of Questions</label>
                <select
                  id="mi-qcount-select"
                  value={questionCount}
                  onChange={(e) => setQuestionCount(Number(e.target.value))}
                >
                  {QUESTION_COUNTS.map((n) => (
                    <option key={n} value={n}>
                      {n} Questions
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
                    Preparing Questions...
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

          <section className="mi-card mi-history-card" aria-label="Interview history">
            <div className="mi-card-head">
              <h2>Interview History ({sessions.length})</h2>
              <p>Resume in-progress sessions or review completed feedback.</p>
            </div>

            {loadingHistory ? (
              <div className="mi-history-list" role="status" aria-label="Loading sessions">
                {[1, 2, 3].map((slot) => (
                  <div className="mi-skeleton-row" key={slot} aria-hidden="true" />
                ))}
              </div>
            ) : sessions.length === 0 ? (
              <div className="mi-empty-box">
                <MessageSquare size={24} aria-hidden="true" />
                <h3>No Mock Interviews Yet</h3>
                <p>
                  Start your first practice session on the left to build confidence
                  and track your preparation history.
                </p>
              </div>
            ) : (
              <div className="mi-history-list">
                {sessions.map((item) => {
                  const pct =
                    item.total_questions > 0
                      ? Math.round(
                          (item.answered_questions / item.total_questions) * 100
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
                            <span className="mi-pill is-lavender">
                              {item.interview_type}
                            </span>
                            <span className="mi-pill is-blue">
                              {item.difficulty}
                            </span>
                            <span
                              className={`mi-pill ${
                                item.status === "Completed"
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
                          {item.answered_questions}/{item.total_questions}{" "}
                          answered ({pct}%)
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
