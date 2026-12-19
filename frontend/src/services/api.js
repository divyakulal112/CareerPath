import { supabase } from "../lib/supabase";

const RAW_API_BASE_URL = (import.meta.env.VITE_API_BASE_URL || "").trim();
const API_BASE_URL = (
  RAW_API_BASE_URL || (import.meta.env.DEV ? "http://127.0.0.1:8000" : "")
).replace(/\/+$/, "");

function buildApiUrl(path) {
  if (!API_BASE_URL) {
    throw new Error(
      "Backend API URL is not configured. Set VITE_API_BASE_URL in your deployment environment."
    );
  }
  return `${API_BASE_URL}${path}`;
}

async function parseErrorMessage(response, fallbackMessage) {
  try {
    const body = await response.json();
    if (typeof body?.detail === "string" && body.detail) {
      return body.detail;
    }
    if (typeof body?.error?.message === "string" && body.error.message) {
      return body.error.message;
    }
    if (typeof body?.message === "string" && body.message) {
      return body.message;
    }
  } catch {
    // Ignore JSON parse errors on non-JSON error responses
  }
  return fallbackMessage;
}

function authHeaders(accessToken, includeJson = false) {
  const headers = {};
  if (accessToken) {
    headers.Authorization = `Bearer ${accessToken}`;
  }
  if (includeJson) {
    headers["Content-Type"] = "application/json";
  }
  return headers;
}

/**
 * Retrieve the latest valid Supabase access token, refreshing automatically
 * if the active session is expired or within 60 seconds of expiry.
 */
async function resolveAccessToken(explicitToken = null, forceRefresh = false) {
  if (supabase) {
    try {
      if (forceRefresh) {
        const { data } = await supabase.auth.refreshSession();
        if (data?.session?.access_token) {
          return data.session.access_token;
        }
      }

      const { data } = await supabase.auth.getSession();
      const currentSession = data?.session;
      if (currentSession?.access_token) {
        const expiresAtMs = (currentSession.expires_at ?? 0) * 1000;
        const isExpiringSoon =
          expiresAtMs > 0 && expiresAtMs - Date.now() < 60_000;

        if (isExpiringSoon) {
          const { data: refreshed } = await supabase.auth.refreshSession();
          if (refreshed?.session?.access_token) {
            return refreshed.session.access_token;
          }
        }
        return currentSession.access_token;
      }
    } catch {
      // Fall back to explicit token if session lookup fails
    }
  }

  return explicitToken || null;
}

/**
 * Reusable authenticated fetch helper that automatically attaches the latest
 * Supabase Bearer access token and retries once after a session refresh on 401.
 */
export async function authenticatedFetch(
  path,
  {
    method = "GET",
    body = undefined,
    json = false,
    accessToken = null,
    signal = undefined,
  } = {}
) {
  const token = await resolveAccessToken(accessToken, false);
  if (!token) {
    throw new Error("Authentication required. Please sign in to continue.");
  }

  const buildInit = (bearer) => ({
    method,
    headers: authHeaders(bearer, json),
    body: json && body !== undefined ? JSON.stringify(body) : body,
    signal,
  });

  const url = buildApiUrl(path);
  let response = await fetch(url, buildInit(token));

  if (response.status === 401 && supabase) {
    const refreshedToken = await resolveAccessToken(null, true);
    if (refreshedToken && refreshedToken !== token) {
      response = await fetch(url, buildInit(refreshedToken));
    }
  }

  if (response.status === 401) {
    throw new Error("Your session has expired. Please sign in again.");
  }

  return response;
}

// Existing Career API
export async function getCareerData() {
  const response = await fetch(`${API_BASE_URL}/api/career`);

  if (!response.ok) {
    throw new Error(`Backend returned status ${response.status}`);
  }

  return response.json();
}

// Authenticated Student Profile APIs
export async function getMyProfile(accessToken, options = {}) {
  const response = await authenticatedFetch("/api/profiles/me", {
    accessToken,
    signal: options.signal,
  });

  if (!response.ok) {
    throw new Error(
      await parseErrorMessage(response, "Failed to load student profile.")
    );
  }

  const result = await response.json();
  return result.data ?? null;
}

export async function createProfile(profileData, accessToken) {
  const response = await authenticatedFetch("/api/profiles", {
    method: "POST",
    body: profileData,
    json: true,
    accessToken,
  });

  if (!response.ok) {
    throw new Error(
      await parseErrorMessage(response, "Failed to save student profile.")
    );
  }

  const result = await response.json();
  return result.data;
}

export async function updateMyProfile(profileData, accessToken) {
  const response = await authenticatedFetch("/api/profiles/me", {
    method: "PATCH",
    body: profileData,
    json: true,
    accessToken,
  });

  if (!response.ok) {
    throw new Error(
      await parseErrorMessage(response, "Failed to update student profile.")
    );
  }

  const result = await response.json();
  return result.data;
}

// Authenticated Student Skills APIs
export async function getMySkills(accessToken, options = {}) {
  const response = await authenticatedFetch("/api/skills/me", {
    accessToken,
    signal: options.signal,
  });

  if (!response.ok) {
    throw new Error(
      await parseErrorMessage(response, "Failed to fetch skills.")
    );
  }

  const result = await response.json();
  return Array.isArray(result.data) ? result.data : [];
}

// Get all skills for a student profile (owner-only)
export async function getSkills(profileId, accessToken) {
  const response = await authenticatedFetch(`/api/skills/${profileId}`, {
    accessToken,
  });

  if (!response.ok) {
    throw new Error(
      await parseErrorMessage(response, "Failed to fetch skills.")
    );
  }

  const result = await response.json();
  return Array.isArray(result.data) ? result.data : [];
}

// Add a new skill
export async function createSkill(skillData, accessToken) {
  const response = await fetch(`${API_BASE_URL}/api/skills`, {
    method: "POST",
    headers: authHeaders(accessToken, true),
    body: JSON.stringify(skillData),
  });

  if (!response.ok) {
    throw new Error(
      await parseErrorMessage(response, "Failed to create skill.")
    );
  }

  const result = await response.json();
  return result.data;
}

// Update an existing skill
export async function updateSkill(skillId, skillData, accessToken) {
  const response = await fetch(`${API_BASE_URL}/api/skills/${skillId}`, {
    method: "PATCH",
    headers: authHeaders(accessToken, true),
    body: JSON.stringify(skillData),
  });

  if (!response.ok) {
    throw new Error(
      await parseErrorMessage(response, "Failed to update skill.")
    );
  }

  const result = await response.json();
  return result.data;
}

// Delete a skill
export async function deleteSkill(skillId, accessToken) {
  const response = await fetch(`${API_BASE_URL}/api/skills/${skillId}`, {
    method: "DELETE",
    headers: authHeaders(accessToken),
  });

  if (!response.ok) {
    throw new Error(
      await parseErrorMessage(response, "Failed to delete skill.")
    );
  }

  return response.json();
}

// Authenticated Career Goals APIs
export async function getMyGoals(accessToken, options = {}) {
  const response = await authenticatedFetch("/api/goals/me", {
    accessToken,
    signal: options.signal,
  });

  if (!response.ok) {
    throw new Error(
      await parseErrorMessage(response, "Failed to load career goals.")
    );
  }

  const result = await response.json();
  return Array.isArray(result.data) ? result.data : [];
}

export async function createGoal(goalData, accessToken) {
  const response = await fetch(`${API_BASE_URL}/api/goals`, {
    method: "POST",
    headers: authHeaders(accessToken, true),
    body: JSON.stringify(goalData),
  });

  if (!response.ok) {
    throw new Error(
      await parseErrorMessage(response, "Failed to create career goal.")
    );
  }

  const result = await response.json();
  return result.data;
}

export async function updateGoal(goalId, goalData, accessToken) {
  const response = await fetch(`${API_BASE_URL}/api/goals/${goalId}`, {
    method: "PATCH",
    headers: authHeaders(accessToken, true),
    body: JSON.stringify(goalData),
  });

  if (!response.ok) {
    throw new Error(
      await parseErrorMessage(response, "Failed to update career goal.")
    );
  }

  const result = await response.json();
  return result.data;
}

export async function deleteGoal(goalId, accessToken) {
  const response = await fetch(`${API_BASE_URL}/api/goals/${goalId}`, {
    method: "DELETE",
    headers: authHeaders(accessToken),
  });

  if (!response.ok) {
    throw new Error(
      await parseErrorMessage(response, "Failed to delete career goal.")
    );
  }

  return response.json();
}

// Authenticated Learning Roadmap Tasks APIs
export async function getMyRoadmapTasks(accessToken, options = {}) {
  const query = options.goalId
    ? `?goal_id=${encodeURIComponent(options.goalId)}`
    : "";
  const response = await authenticatedFetch(`/api/roadmap-tasks/me${query}`, {
    accessToken,
    signal: options.signal,
  });

  if (!response.ok) {
    throw new Error(
      await parseErrorMessage(response, "Failed to load roadmap tasks.")
    );
  }

  const result = await response.json();
  return Array.isArray(result.data) ? result.data : [];
}

export async function createRoadmapTask(taskData, accessToken) {
  const response = await fetch(`${API_BASE_URL}/api/roadmap-tasks`, {
    method: "POST",
    headers: authHeaders(accessToken, true),
    body: JSON.stringify(taskData),
  });

  if (!response.ok) {
    throw new Error(
      await parseErrorMessage(response, "Failed to create roadmap task.")
    );
  }

  const result = await response.json();
  return result.data;
}

export async function updateRoadmapTask(taskId, taskData, accessToken) {
  const response = await fetch(`${API_BASE_URL}/api/roadmap-tasks/${taskId}`, {
    method: "PATCH",
    headers: authHeaders(accessToken, true),
    body: JSON.stringify(taskData),
  });

  if (!response.ok) {
    throw new Error(
      await parseErrorMessage(response, "Failed to update roadmap task.")
    );
  }

  const result = await response.json();
  return result.data;
}

export async function deleteRoadmapTask(taskId, accessToken) {
  const response = await fetch(`${API_BASE_URL}/api/roadmap-tasks/${taskId}`, {
    method: "DELETE",
    headers: authHeaders(accessToken),
  });

  if (!response.ok) {
    throw new Error(
      await parseErrorMessage(response, "Failed to delete roadmap task.")
    );
  }

  return response.json();
}

// Authenticated Resume Builder, Analyzer & Career Matching APIs
export async function getMyResumes(accessToken, options = {}) {
  const response = await authenticatedFetch("/api/resumes/me", {
    accessToken,
    signal: options.signal,
  });

  if (!response.ok) {
    throw new Error(
      await parseErrorMessage(response, "Failed to load saved resumes.")
    );
  }

  const result = await response.json();
  return Array.isArray(result.data) ? result.data : [];
}

export async function createResume(resumeData, accessToken) {
  const response = await authenticatedFetch("/api/resumes", {
    method: "POST",
    body: resumeData,
    json: true,
    accessToken,
  });

  if (!response.ok) {
    throw new Error(
      await parseErrorMessage(response, "Failed to save resume.")
    );
  }

  const result = await response.json();
  return result.data;
}

export async function updateResume(resumeId, resumeData, accessToken) {
  const response = await authenticatedFetch(`/api/resumes/${resumeId}`, {
    method: "PATCH",
    body: resumeData,
    json: true,
    accessToken,
  });

  if (!response.ok) {
    throw new Error(
      await parseErrorMessage(response, "Failed to update resume.")
    );
  }

  const result = await response.json();
  return result.data;
}

export async function deleteResume(resumeId, accessToken) {
  const response = await authenticatedFetch(`/api/resumes/${resumeId}`, {
    method: "DELETE",
    accessToken,
  });

  if (!response.ok) {
    throw new Error(
      await parseErrorMessage(response, "Failed to delete resume.")
    );
  }

  return response.json();
}

export async function exportResumePdf(resumePayload, accessToken) {
  const response = await authenticatedFetch("/api/resumes/export-pdf", {
    method: "POST",
    body: resumePayload,
    json: true,
    accessToken,
  });

  if (!response.ok) {
    throw new Error(
      await parseErrorMessage(response, "Failed to export resume PDF.")
    );
  }

  return response.blob();
}

export async function analyzeResumePdf(file, targetRole, accessToken) {
  const formData = new FormData();
  formData.append("file", file);
  if (targetRole && targetRole.trim()) {
    formData.append("target_role", targetRole.trim());
  }

  const response = await authenticatedFetch("/api/resumes/analyze", {
    method: "POST",
    body: formData,
    accessToken,
  });

  if (!response.ok) {
    throw new Error(
      await parseErrorMessage(response, "Failed to analyze PDF resume.")
    );
  }

  const result = await response.json();
  return result.data;
}

export async function matchResumeToRole(skills, targetRole, accessToken) {
  const response = await authenticatedFetch("/api/resumes/match-role", {
    method: "POST",
    body: { skills, target_role: targetRole },
    json: true,
    accessToken,
  });

  if (!response.ok) {
    throw new Error(
      await parseErrorMessage(response, "Failed to compare skills with role.")
    );
  }

  const result = await response.json();
  return result.data;
}

export async function getMyResumeAnalyses(accessToken, options = {}) {
  const response = await authenticatedFetch("/api/resumes/analyses/me", {
    accessToken,
    signal: options.signal,
  });

  if (!response.ok) {
    throw new Error(
      await parseErrorMessage(response, "Failed to load saved analyses.")
    );
  }

  const result = await response.json();
  return Array.isArray(result.data) ? result.data : [];
}

export async function saveResumeAnalysis(analysisPayload, accessToken) {
  const response = await authenticatedFetch("/api/resumes/analyses", {
    method: "POST",
    body: analysisPayload,
    json: true,
    accessToken,
  });

  if (!response.ok) {
    throw new Error(
      await parseErrorMessage(response, "Failed to save resume analysis.")
    );
  }

  const result = await response.json();
  return result.data;
}

export async function deleteResumeAnalysis(analysisId, accessToken) {
  const response = await authenticatedFetch(
    `/api/resumes/analyses/${analysisId}`,
    {
      method: "DELETE",
      accessToken,
    }
  );

  if (!response.ok) {
    throw new Error(
      await parseErrorMessage(response, "Failed to delete saved analysis.")
    );
  }

  return response.json();
}


function createTimeoutSignal(timeoutMs, externalSignal) {
  const controller = new AbortController();
  const timerId = window.setTimeout(() => {
    controller.abort(new DOMException("Request timed out", "TimeoutError"));
  }, timeoutMs);

  const onExternalAbort = () => {
    window.clearTimeout(timerId);
    controller.abort(externalSignal?.reason);
  };

  if (externalSignal) {
    if (externalSignal.aborted) {
      onExternalAbort();
    } else {
      externalSignal.addEventListener("abort", onExternalAbort, { once: true });
    }
  }

  return {
    signal: controller.signal,
    cleanup: () => {
      window.clearTimeout(timerId);
      if (externalSignal) {
        externalSignal.removeEventListener("abort", onExternalAbort);
      }
    },
  };
}

export async function startResumeAnalysisJob(
  file,
  targetRole,
  accessToken,
  options = {}
) {
  const formData = new FormData();
  formData.append("file", file);
  if (targetRole && targetRole.trim()) {
    formData.append("target_role", targetRole.trim());
  }

  const { signal, cleanup } = createTimeoutSignal(
    options.timeoutMs ?? 20000,
    options.signal
  );

  try {
    const response = await authenticatedFetch("/api/resumes/analyze-async", {
      method: "POST",
      body: formData,
      accessToken,
      signal,
    });

    if (!response.ok) {
      throw new Error(
        await parseErrorMessage(response, "Failed to start PDF resume analysis.")
      );
    }

    const result = await response.json();
    return result.data;
  } catch (err) {
    if (err?.name === "TimeoutError" || (err?.name === "AbortError" && !options.signal?.aborted)) {
      throw new Error(
        "PDF upload timed out. Please check your connection and try again.",
        { cause: err }
      );
    }
    throw err;
  } finally {
    cleanup();
  }
}

export async function getResumeAnalysisJob(jobId, accessToken, options = {}) {
  const { signal, cleanup } = createTimeoutSignal(
    options.timeoutMs ?? 12000,
    options.signal
  );

  try {
    const response = await authenticatedFetch(
      `/api/resumes/analyze/jobs/${jobId}`,
      {
        accessToken,
        signal,
      }
    );

    if (!response.ok) {
      const error = new Error(
        await parseErrorMessage(response, "Failed to check resume analysis status.")
      );
      error.status = response.status;
      throw error;
    }

    const result = await response.json();
    return result.data;
  } catch (err) {
    if (err?.name === "TimeoutError" || (err?.name === "AbortError" && !options.signal?.aborted)) {
      const timeoutErr = new Error("Status check timed out while waiting for the backend.");
      timeoutErr.isTransient = true;
      throw timeoutErr;
    }
    throw err;
  } finally {
    cleanup();
  }
}


// Authenticated Career Explorer Opportunities API (Youth4work via FastAPI)
export async function getOpportunities(params = {}, options = {}) {
  const searchParams = new URLSearchParams();
  if (params.query && params.query.trim()) {
    searchParams.set("query", params.query.trim());
  }
  if (params.city && params.city.trim()) {
    searchParams.set("city", params.city.trim());
  }
  if (params.type && params.type.trim()) {
    searchParams.set("type", params.type.trim());
  }
  if (params.page) {
    searchParams.set("page", String(params.page));
  }

  const queryString = searchParams.toString();
  const path = queryString
    ? `/api/opportunities?${queryString}`
    : "/api/opportunities";

  const response = await authenticatedFetch(path, {
    accessToken: options.accessToken ?? null,
    signal: options.signal,
  });

  if (!response.ok) {
    throw new Error(
      await parseErrorMessage(
        response,
        "Failed to load opportunities from Career Explorer."
      )
    );
  }

  const result = await response.json();
  return result.data;
}


// Authenticated Student Application Tracker APIs
export async function getMyApplications(options = {}) {
  const query = options.status
    ? `?status=${encodeURIComponent(options.status)}`
    : "";
  const response = await authenticatedFetch(`/api/applications/me${query}`, {
    accessToken: options.accessToken ?? null,
    signal: options.signal,
  });

  if (!response.ok) {
    throw new Error(
      await parseErrorMessage(response, "Failed to load your applications.")
    );
  }

  const result = await response.json();
  return Array.isArray(result.data) ? result.data : [];
}

export async function createApplication(payload, options = {}) {
  const response = await authenticatedFetch("/api/applications", {
    method: "POST",
    body: payload,
    json: true,
    accessToken: options.accessToken ?? null,
    signal: options.signal,
  });

  if (!response.ok) {
    const message = await parseErrorMessage(
      response,
      "Failed to save application."
    );
    const err = new Error(message);
    err.status = response.status;
    throw err;
  }

  const result = await response.json();
  return result.data;
}

export async function updateApplication(applicationId, payload, options = {}) {
  const response = await authenticatedFetch(
    `/api/applications/${applicationId}`,
    {
      method: "PATCH",
      body: payload,
      json: true,
      accessToken: options.accessToken ?? null,
      signal: options.signal,
    }
  );

  if (!response.ok) {
    throw new Error(
      await parseErrorMessage(response, "Failed to update application.")
    );
  }

  const result = await response.json();
  return result.data;
}

export async function deleteApplication(applicationId, options = {}) {
  const response = await authenticatedFetch(
    `/api/applications/${applicationId}`,
    {
      method: "DELETE",
      accessToken: options.accessToken ?? null,
      signal: options.signal,
    }
  );

  if (!response.ok) {
    throw new Error(
      await parseErrorMessage(response, "Failed to delete application.")
    );
  }

  return response.json();
}


// Authenticated Mock Interview APIs
export async function startInterviewSession(payload, options = {}) {
  const response = await authenticatedFetch("/api/interviews/sessions", {
    method: "POST",
    body: payload,
    json: true,
    accessToken: options.accessToken ?? null,
    signal: options.signal,
  });

  if (!response.ok) {
    throw new Error(
      await parseErrorMessage(response, "Failed to start mock interview session.")
    );
  }

  const result = await response.json();
  return result.data;
}

export async function startInterviewSessionStream(payload, options = {}) {
  const response = await authenticatedFetch("/api/interviews/sessions/stream", {
    method: "POST",
    body: payload,
    json: true,
    accessToken: options.accessToken ?? null,
    signal: options.signal,
  });

  if (!response.ok) {
    throw new Error(
      await parseErrorMessage(response, "Failed to start mock interview session.")
    );
  }

  if (!response.body || typeof response.body.getReader !== "function") {
    const fallbackText = await response.text();
    const lines = fallbackText.split("\n").filter((l) => l.trim());
    let donePayload = null;
    for (const line of lines) {
      const evt = JSON.parse(line);
      if (evt.type === "delta" && evt.text) {
        options.onDelta?.(evt.text);
      } else if (evt.type === "error") {
        const err = new Error(evt.message || "Failed to generate first question.");
        err.code = evt.code;
        err.sessionId = evt.session_id ?? null;
        err.retryable = evt.retryable !== false;
        err.retryAfterSeconds =
          typeof evt.retry_after_seconds === "number" ? evt.retry_after_seconds : null;
        throw err;
      } else if (evt.type === "done") {
        donePayload = evt;
      }
    }
    if (!donePayload?.data) {
      throw new Error("Interview stream ended before the opening question was ready.");
    }
    return donePayload;
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let donePayload = null;

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });

    let newlineIdx = buffer.indexOf("\n");
    while (newlineIdx !== -1) {
      const line = buffer.slice(0, newlineIdx).trim();
      buffer = buffer.slice(newlineIdx + 1);
      if (line) {
        const evt = JSON.parse(line);
        if (evt.type === "status") {
          options.onStatus?.(evt);
        } else if (evt.type === "delta" && evt.text) {
          options.onDelta?.(evt.text);
        } else if (evt.type === "error") {
          const err = new Error(
            evt.message || "Unable to generate your first interview question."
          );
          err.code = evt.code;
          err.sessionId = evt.session_id ?? null;
          err.retryable = evt.retryable !== false;
          err.retryAfterSeconds =
            typeof evt.retry_after_seconds === "number" ? evt.retry_after_seconds : null;
          throw err;
        } else if (evt.type === "done") {
          donePayload = evt;
        }
      }
      newlineIdx = buffer.indexOf("\n");
    }
  }

  const remaining = buffer.trim();
  if (remaining) {
    const evt = JSON.parse(remaining);
    if (evt.type === "error") {
      const err = new Error(
        evt.message || "Unable to generate your first interview question."
      );
      err.code = evt.code;
      err.sessionId = evt.session_id ?? null;
      err.retryable = evt.retryable !== false;
      err.retryAfterSeconds =
        typeof evt.retry_after_seconds === "number" ? evt.retry_after_seconds : null;
      throw err;
    } else if (evt.type === "done") {
      donePayload = evt;
    }
  }

  if (!donePayload?.data) {
    throw new Error("Interview stream ended before the opening question was ready.");
  }
  return donePayload;
}

export async function getMyInterviewSessions(options = {}) {
  const response = await authenticatedFetch("/api/interviews/sessions/me", {
    accessToken: options.accessToken ?? null,
    signal: options.signal,
  });

  if (!response.ok) {
    throw new Error(
      await parseErrorMessage(response, "Failed to load interview history.")
    );
  }

  const result = await response.json();
  return Array.isArray(result.data) ? result.data : [];
}

export async function getInterviewSession(sessionId, options = {}) {
  const response = await authenticatedFetch(
    `/api/interviews/sessions/${sessionId}`,
    {
      accessToken: options.accessToken ?? null,
      signal: options.signal,
    }
  );

  if (!response.ok) {
    throw new Error(
      await parseErrorMessage(response, "Failed to load interview session.")
    );
  }

  const result = await response.json();
  return result.data;
}

export async function submitInterviewAnswer(sessionId, payload, options = {}) {
  const response = await authenticatedFetch(
    `/api/interviews/sessions/${sessionId}/answers`,
    {
      method: "POST",
      body: payload,
      json: true,
      accessToken: options.accessToken ?? null,
      signal: options.signal,
    }
  );

  if (!response.ok) {
    throw new Error(
      await parseErrorMessage(response, "Failed to submit interview answer.")
    );
  }

  const result = await response.json();
  return {
    answer: result.data,
    next_question: result.next_question ?? null,
    session_ready_to_complete: Boolean(result.session_ready_to_complete),
  };
}

export async function completeInterviewSession(sessionId, options = {}) {
  const response = await authenticatedFetch(
    `/api/interviews/sessions/${sessionId}/complete`,
    {
      method: "PATCH",
      accessToken: options.accessToken ?? null,
      signal: options.signal,
    }
  );

  if (!response.ok) {
    throw new Error(
      await parseErrorMessage(response, "Failed to complete interview session.")
    );
  }

  const result = await response.json();
  return result.data;
}

export async function deleteInterviewSession(sessionId, options = {}) {
  const response = await authenticatedFetch(
    `/api/interviews/sessions/${sessionId}`,
    {
      method: "DELETE",
      accessToken: options.accessToken ?? null,
      signal: options.signal,
    }
  );

  if (!response.ok) {
    throw new Error(
      await parseErrorMessage(response, "Failed to delete interview session.")
    );
  }

  return response.json();
}

export const NOTIFICATIONS_UPDATED_EVENT = "careermind:notifications-updated";

export function notifyNotificationBellRefresh() {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent(NOTIFICATIONS_UPDATED_EVENT));
  }
}

export function isSafeInternalActionUrl(url) {
  if (typeof url !== "string") return false;
  const trimmed = url.trim();
  return (
    trimmed.startsWith("/") &&
    !trimmed.includes("//") &&
    trimmed.length <= 255 &&
    !/[\r\n\t]/.test(trimmed)
  );
}

export async function getMyAchievements(options = {}) {
  const response = await authenticatedFetch("/api/achievements/me", {
    accessToken: options.accessToken ?? null,
    signal: options.signal,
  });

  if (!response.ok) {
    throw new Error(
      await parseErrorMessage(response, "Failed to load achievements.")
    );
  }

  const result = await response.json();
  if (result?.data?.summary?.newly_unlocked_count > 0) {
    notifyNotificationBellRefresh();
  }
  return result.data;
}

export async function getMyNotifications(options = {}) {
  const params = new URLSearchParams();
  if (options.unreadOnly) {
    params.set("unread_only", "true");
  }
  if (options.notificationType) {
    params.set("notification_type", options.notificationType);
  }
  if (typeof options.limit === "number") {
    params.set("limit", String(options.limit));
  }
  const qs = params.toString();
  const path = qs ? `/api/notifications/me?${qs}` : "/api/notifications/me";

  const response = await authenticatedFetch(path, {
    accessToken: options.accessToken ?? null,
    signal: options.signal,
  });

  if (!response.ok) {
    throw new Error(
      await parseErrorMessage(response, "Failed to load notifications.")
    );
  }

  const result = await response.json();
  return (
    result.data || {
      notifications: [],
      unread_count: 0,
      total_count: 0,
    }
  );
}

export async function markNotificationRead(notificationId, options = {}) {
  const response = await authenticatedFetch(
    `/api/notifications/${notificationId}/read`,
    {
      method: "PATCH",
      accessToken: options.accessToken ?? null,
      signal: options.signal,
    }
  );

  if (!response.ok) {
    throw new Error(
      await parseErrorMessage(response, "Failed to mark notification as read.")
    );
  }

  const result = await response.json();
  notifyNotificationBellRefresh();
  return result.data;
}

export async function markAllNotificationsRead(options = {}) {
  const response = await authenticatedFetch("/api/notifications/read-all", {
    method: "PATCH",
    accessToken: options.accessToken ?? null,
    signal: options.signal,
  });

  if (!response.ok) {
    throw new Error(
      await parseErrorMessage(
        response,
        "Failed to mark all notifications as read."
      )
    );
  }

  const result = await response.json();
  notifyNotificationBellRefresh();
  return result;
}

export async function deleteNotification(notificationId, options = {}) {
  const response = await authenticatedFetch(
    `/api/notifications/${notificationId}`,
    {
      method: "DELETE",
      accessToken: options.accessToken ?? null,
      signal: options.signal,
    }
  );

  if (!response.ok) {
    throw new Error(
      await parseErrorMessage(response, "Failed to delete notification.")
    );
  }

  const result = await response.json();
  notifyNotificationBellRefresh();
  return result;
}

// Authenticated College Administrator Portal APIs
export async function getAdminOverview(options = {}) {
  const response = await authenticatedFetch("/api/admin/overview", {
    accessToken: options.accessToken ?? null,
    signal: options.signal,
  });

  if (!response.ok) {
    throw new Error(
      await parseErrorMessage(response, "Failed to load admin overview.")
    );
  }

  const result = await response.json();
  return result.data;
}

export async function getAdminPlacements(options = {}) {
  const response = await authenticatedFetch("/api/admin/placements", {
    accessToken: options.accessToken ?? null,
    signal: options.signal,
  });

  if (!response.ok) {
    throw new Error(
      await parseErrorMessage(response, "Failed to load placement summary.")
    );
  }

  const result = await response.json();
  return result.data;
}

export async function getAdminStudents(filters = {}, options = {}) {
  const params = new URLSearchParams();
  if (typeof filters.search === "string" && filters.search.trim()) {
    params.set("search", filters.search.trim());
  }
  if (typeof filters.course === "string" && filters.course.trim()) {
    params.set("course", filters.course.trim());
  }
  if (
    filters.graduation_year !== undefined &&
    filters.graduation_year !== null &&
    String(filters.graduation_year).trim() !== ""
  ) {
    params.set("graduation_year", String(filters.graduation_year).trim());
  }
  if (
    typeof filters.readiness === "string" &&
    filters.readiness.trim() &&
    filters.readiness !== "all"
  ) {
    params.set("readiness", filters.readiness.trim());
  }
  if (typeof filters.page === "number" && filters.page >= 1) {
    params.set("page", String(filters.page));
  }
  if (typeof filters.page_size === "number" && filters.page_size >= 1) {
    params.set("page_size", String(filters.page_size));
  }

  const qs = params.toString();
  const path = qs ? `/api/admin/students?${qs}` : "/api/admin/students";

  const response = await authenticatedFetch(path, {
    accessToken: options.accessToken ?? null,
    signal: options.signal,
  });

  if (!response.ok) {
    throw new Error(
      await parseErrorMessage(response, "Failed to load student directory.")
    );
  }

  const result = await response.json();
  return (
    result.data || {
      items: [],
      total: 0,
      page: 1,
      page_size: 20,
      total_pages: 0,
      available_courses: [],
      available_graduation_years: [],
    }
  );
}

export async function getAdminStudentDetail(profileId, options = {}) {
  const response = await authenticatedFetch(
    `/api/admin/students/${encodeURIComponent(profileId)}`,
    {
      accessToken: options.accessToken ?? null,
      signal: options.signal,
    }
  );

  if (!response.ok) {
    throw new Error(
      await parseErrorMessage(response, "Failed to load student details.")
    );
  }

  const result = await response.json();
  return result.data;
}

export async function fetchAdminStudentResumePdf(
  profileId,
  recordId,
  options = {}
) {
  const params = new URLSearchParams();
  params.set("record_kind", options.recordKind || "uploaded_pdf");
  if (options.download) {
    params.set("download", "true");
  }

  const response = await authenticatedFetch(
    `/api/admin/students/${encodeURIComponent(profileId)}/resumes/${encodeURIComponent(recordId)}/pdf?${params.toString()}`,
    {
      accessToken: options.accessToken ?? null,
      signal: options.signal,
    }
  );

  if (!response.ok) {
    throw new Error(
      await parseErrorMessage(response, "Failed to load student resume PDF.")
    );
  }

  const blob = await response.blob();
  const disposition = response.headers.get("content-disposition") || "";
  const match = disposition.match(/filename="?([^";\n]+)"?/i);
  const filename = match?.[1]?.trim() || options.fallbackFileName || "student_resume.pdf";
  return { blob, filename };
}

export async function getAdminStudentResumePdfMeta(
  profileId,
  recordId,
  options = {}
) {
  const params = new URLSearchParams();
  params.set("record_kind", options.recordKind || "uploaded_pdf");

  const response = await authenticatedFetch(
    `/api/admin/students/${encodeURIComponent(profileId)}/resumes/${encodeURIComponent(recordId)}/pdf/meta?${params.toString()}`,
    {
      accessToken: options.accessToken ?? null,
      signal: options.signal,
    }
  );

  if (!response.ok) {
    throw new Error(
      await parseErrorMessage(response, "Failed to inspect student resume PDF.")
    );
  }

  const result = await response.json();
  return result.data;
}

export async function fetchAdminStudentResumePageImage(
  profileId,
  recordId,
  pageNumber,
  options = {}
) {
  const params = new URLSearchParams();
  params.set("record_kind", options.recordKind || "uploaded_pdf");
  if (typeof options.zoom === "number") {
    params.set("zoom", String(options.zoom));
  }

  const response = await authenticatedFetch(
    `/api/admin/students/${encodeURIComponent(profileId)}/resumes/${encodeURIComponent(recordId)}/pdf/pages/${encodeURIComponent(String(pageNumber))}?${params.toString()}`,
    {
      accessToken: options.accessToken ?? null,
      signal: options.signal,
    }
  );

  if (!response.ok) {
    throw new Error(
      await parseErrorMessage(response, "Failed to render resume page preview.")
    );
  }

  return response.blob();
}

// Authenticated Admin Placement Management APIs
export async function getPlacementManagementSummary(options = {}) {
  const response = await authenticatedFetch(
    "/api/admin/placement-management/summary",
    {
      accessToken: options.accessToken ?? null,
      signal: options.signal,
    }
  );
  if (!response.ok) {
    throw new Error(
      await parseErrorMessage(
        response,
        "Failed to load placement management summary."
      )
    );
  }
  const result = await response.json();
  return result.data;
}

export async function getPlacementCompanies(options = {}) {
  const response = await authenticatedFetch(
    "/api/admin/placement-management/companies",
    {
      accessToken: options.accessToken ?? null,
      signal: options.signal,
    }
  );
  if (!response.ok) {
    throw new Error(
      await parseErrorMessage(response, "Failed to load companies.")
    );
  }
  const result = await response.json();
  return Array.isArray(result.data) ? result.data : [];
}

export async function createPlacementCompany(payload, options = {}) {
  const response = await authenticatedFetch(
    "/api/admin/placement-management/companies",
    {
      method: "POST",
      body: payload,
      json: true,
      accessToken: options.accessToken ?? null,
      signal: options.signal,
    }
  );
  if (!response.ok) {
    throw new Error(
      await parseErrorMessage(response, "Failed to create company.")
    );
  }
  const result = await response.json();
  return result.data;
}

export async function updatePlacementCompany(companyId, payload, options = {}) {
  const response = await authenticatedFetch(
    `/api/admin/placement-management/companies/${encodeURIComponent(companyId)}`,
    {
      method: "PATCH",
      body: payload,
      json: true,
      accessToken: options.accessToken ?? null,
      signal: options.signal,
    }
  );
  if (!response.ok) {
    throw new Error(
      await parseErrorMessage(response, "Failed to update company.")
    );
  }
  const result = await response.json();
  return result.data;
}

export async function getPlacementDrives(filters = {}, options = {}) {
  const params = new URLSearchParams();
  if (filters.status && filters.status !== "All") {
    params.set("status", filters.status);
  }
  if (filters.company_id) {
    params.set("company_id", filters.company_id);
  }
  const qs = params.toString();
  const path = qs
    ? `/api/admin/placement-management/drives?${qs}`
    : "/api/admin/placement-management/drives";

  const response = await authenticatedFetch(path, {
    accessToken: options.accessToken ?? null,
    signal: options.signal,
  });
  if (!response.ok) {
    throw new Error(
      await parseErrorMessage(response, "Failed to load placement drives.")
    );
  }
  const result = await response.json();
  return Array.isArray(result.data) ? result.data : [];
}

export async function createPlacementDrive(payload, options = {}) {
  const response = await authenticatedFetch(
    "/api/admin/placement-management/drives",
    {
      method: "POST",
      body: payload,
      json: true,
      accessToken: options.accessToken ?? null,
      signal: options.signal,
    }
  );
  if (!response.ok) {
    throw new Error(
      await parseErrorMessage(response, "Failed to create placement drive.")
    );
  }
  const result = await response.json();
  return result.data;
}

export async function updatePlacementDrive(driveId, payload, options = {}) {
  const response = await authenticatedFetch(
    `/api/admin/placement-management/drives/${encodeURIComponent(driveId)}`,
    {
      method: "PATCH",
      body: payload,
      json: true,
      accessToken: options.accessToken ?? null,
      signal: options.signal,
    }
  );
  if (!response.ok) {
    throw new Error(
      await parseErrorMessage(response, "Failed to update placement drive.")
    );
  }
  const result = await response.json();
  return result.data;
}

export async function updatePlacementDriveStatus(
  driveId,
  statusValue,
  options = {}
) {
  const response = await authenticatedFetch(
    `/api/admin/placement-management/drives/${encodeURIComponent(driveId)}/status`,
    {
      method: "PATCH",
      body: { status: statusValue },
      json: true,
      accessToken: options.accessToken ?? null,
      signal: options.signal,
    }
  );
  if (!response.ok) {
    throw new Error(
      await parseErrorMessage(response, "Failed to update drive status.")
    );
  }
  const result = await response.json();
  return result.data;
}

export async function getPlacementDriveApplications(driveId, options = {}) {
  const response = await authenticatedFetch(
    `/api/admin/placement-management/drives/${encodeURIComponent(driveId)}/applications`,
    {
      accessToken: options.accessToken ?? null,
      signal: options.signal,
    }
  );
  if (!response.ok) {
    throw new Error(
      await parseErrorMessage(response, "Failed to load drive applications.")
    );
  }
  const result = await response.json();
  return Array.isArray(result.data) ? result.data : [];
}

export async function createPlacementDriveApplication(
  driveId,
  payload,
  options = {}
) {
  const response = await authenticatedFetch(
    `/api/admin/placement-management/drives/${encodeURIComponent(driveId)}/applications`,
    {
      method: "POST",
      body: payload,
      json: true,
      accessToken: options.accessToken ?? null,
      signal: options.signal,
    }
  );
  if (!response.ok) {
    throw new Error(
      await parseErrorMessage(response, "Failed to record drive application.")
    );
  }
  const result = await response.json();
  return result.data;
}

export async function updatePlacementApplicationStatus(
  applicationId,
  payload,
  options = {}
) {
  const response = await authenticatedFetch(
    `/api/admin/placement-management/applications/${encodeURIComponent(applicationId)}/status`,
    {
      method: "PATCH",
      body: payload,
      json: true,
      accessToken: options.accessToken ?? null,
      signal: options.signal,
    }
  );
  if (!response.ok) {
    throw new Error(
      await parseErrorMessage(response, "Failed to update application status.")
    );
  }
  const result = await response.json();
  return result.data;
}

export async function getPlacementDriveEligibility(driveId, options = {}) {
  const response = await authenticatedFetch(
    `/api/admin/placement-management/drives/${encodeURIComponent(driveId)}/eligibility`,
    {
      accessToken: options.accessToken ?? null,
      signal: options.signal,
    }
  );
  if (!response.ok) {
    throw new Error(
      await parseErrorMessage(response, "Failed to evaluate student eligibility.")
    );
  }
  const result = await response.json();
  return Array.isArray(result.data) ? result.data : [];
}

// Authenticated Student Campus Placement Opportunities APIs
export async function getStudentPlacementDrives(options = {}) {
  const response = await authenticatedFetch("/api/placements/drives", {
    accessToken: options.accessToken ?? null,
    signal: options.signal,
  });
  if (!response.ok) {
    throw new Error(
      await parseErrorMessage(response, "Failed to load placement opportunities.")
    );
  }
  const result = await response.json();
  return Array.isArray(result.data) ? result.data : [];
}

export async function getStudentPlacementDriveDetail(driveId, options = {}) {
  const response = await authenticatedFetch(
    `/api/placements/drives/${encodeURIComponent(driveId)}`,
    {
      accessToken: options.accessToken ?? null,
      signal: options.signal,
    }
  );
  if (!response.ok) {
    throw new Error(
      await parseErrorMessage(response, "Failed to load placement drive details.")
    );
  }
  const result = await response.json();
  return result.data;
}

export async function applyToPlacementDrive(driveId, options = {}) {
  const response = await authenticatedFetch(
    `/api/placements/drives/${encodeURIComponent(driveId)}/apply`,
    {
      method: "POST",
      accessToken: options.accessToken ?? null,
      signal: options.signal,
    }
  );
  if (!response.ok) {
    throw new Error(
      await parseErrorMessage(
        response,
        "Failed to submit placement drive application."
      )
    );
  }
  const result = await response.json();
  return result.data;
}

export async function getMyPlacementApplications(options = {}) {
  const response = await authenticatedFetch("/api/placements/applications/me", {
    accessToken: options.accessToken ?? null,
    signal: options.signal,
  });
  if (!response.ok) {
    throw new Error(
      await parseErrorMessage(
        response,
        "Failed to load your campus placement applications."
      )
    );
  }
  const result = await response.json();
  return Array.isArray(result.data) ? result.data : [];
}

// Authenticated Admin Training & Event Management APIs
export async function getAdminTrainingDashboard(options = {}) {
  const response = await authenticatedFetch(
    "/api/admin/training-events/dashboard",
    {
      accessToken: options.accessToken ?? null,
      signal: options.signal,
    }
  );
  if (!response.ok) {
    throw new Error(
      await parseErrorMessage(response, "Failed to load training dashboard.")
    );
  }
  const result = await response.json();
  return result.data;
}

export async function getAdminTrainingEvents(filters = {}, options = {}) {
  const params = new URLSearchParams();
  if (filters.status && filters.status !== "All") {
    params.set("status", filters.status);
  }
  if (filters.category && filters.category !== "All") {
    params.set("category", filters.category);
  }
  const qs = params.toString();
  const path = qs
    ? `/api/admin/training-events?${qs}`
    : "/api/admin/training-events";
  const response = await authenticatedFetch(path, {
    accessToken: options.accessToken ?? null,
    signal: options.signal,
  });
  if (!response.ok) {
    throw new Error(
      await parseErrorMessage(response, "Failed to load training events.")
    );
  }
  const result = await response.json();
  return Array.isArray(result.data) ? result.data : [];
}

export async function createAdminTrainingEvent(payload, options = {}) {
  const response = await authenticatedFetch("/api/admin/training-events", {
    method: "POST",
    body: payload,
    json: true,
    accessToken: options.accessToken ?? null,
    signal: options.signal,
  });
  if (!response.ok) {
    throw new Error(
      await parseErrorMessage(response, "Failed to create training event.")
    );
  }
  const result = await response.json();
  return result.data;
}

export async function updateAdminTrainingEvent(eventId, payload, options = {}) {
  const response = await authenticatedFetch(
    `/api/admin/training-events/${encodeURIComponent(eventId)}`,
    {
      method: "PATCH",
      body: payload,
      json: true,
      accessToken: options.accessToken ?? null,
      signal: options.signal,
    }
  );
  if (!response.ok) {
    throw new Error(
      await parseErrorMessage(response, "Failed to update training event.")
    );
  }
  const result = await response.json();
  return result.data;
}

export async function updateAdminTrainingEventStatus(
  eventId,
  statusValue,
  options = {}
) {
  const response = await authenticatedFetch(
    `/api/admin/training-events/${encodeURIComponent(eventId)}/status`,
    {
      method: "PATCH",
      body: { status: statusValue },
      json: true,
      accessToken: options.accessToken ?? null,
      signal: options.signal,
    }
  );
  if (!response.ok) {
    throw new Error(
      await parseErrorMessage(response, "Failed to update event status.")
    );
  }
  const result = await response.json();
  return result.data;
}

export async function getAdminEventRegistrations(
  eventId,
  filters = {},
  options = {}
) {
  const params = new URLSearchParams();
  if (typeof filters.search === "string" && filters.search.trim()) {
    params.set("search", filters.search.trim());
  }
  if (filters.registration_status && filters.registration_status !== "All") {
    params.set("registration_status", filters.registration_status);
  }
  if (filters.attendance_status && filters.attendance_status !== "All") {
    params.set("attendance_status", filters.attendance_status);
  }
  const qs = params.toString();
  const path = qs
    ? `/api/admin/training-events/${encodeURIComponent(eventId)}/registrations?${qs}`
    : `/api/admin/training-events/${encodeURIComponent(eventId)}/registrations`;
  const response = await authenticatedFetch(path, {
    accessToken: options.accessToken ?? null,
    signal: options.signal,
  });
  if (!response.ok) {
    throw new Error(
      await parseErrorMessage(response, "Failed to load event registrations.")
    );
  }
  const result = await response.json();
  return Array.isArray(result.data) ? result.data : [];
}

export async function decideAdminEventRegistration(
  registrationId,
  registrationStatus,
  options = {}
) {
  const response = await authenticatedFetch(
    `/api/admin/training-events/registrations/${encodeURIComponent(registrationId)}/decision`,
    {
      method: "PATCH",
      body: { registration_status: registrationStatus },
      json: true,
      accessToken: options.accessToken ?? null,
      signal: options.signal,
    }
  );
  if (!response.ok) {
    throw new Error(
      await parseErrorMessage(response, "Failed to update registration decision.")
    );
  }
  const result = await response.json();
  return result.data;
}

export async function markAdminEventAttendance(
  registrationId,
  attendanceStatus,
  options = {}
) {
  const response = await authenticatedFetch(
    `/api/admin/training-events/registrations/${encodeURIComponent(registrationId)}/attendance`,
    {
      method: "PATCH",
      body: { attendance_status: attendanceStatus },
      json: true,
      accessToken: options.accessToken ?? null,
      signal: options.signal,
    }
  );
  if (!response.ok) {
    throw new Error(
      await parseErrorMessage(response, "Failed to record attendance.")
    );
  }
  const result = await response.json();
  return result.data;
}

export async function getAdminTrainingReports(options = {}) {
  const response = await authenticatedFetch(
    "/api/admin/training-events/reports/summary",
    {
      accessToken: options.accessToken ?? null,
      signal: options.signal,
    }
  );
  if (!response.ok) {
    throw new Error(
      await parseErrorMessage(response, "Failed to load training reports.")
    );
  }
  const result = await response.json();
  return Array.isArray(result.data) ? result.data : [];
}

export async function exportAdminTrainingAttendanceCsv(
  eventId = null,
  options = {}
) {
  const path = eventId
    ? `/api/admin/training-events/reports/export?event_id=${encodeURIComponent(eventId)}`
    : "/api/admin/training-events/reports/export";
  const response = await authenticatedFetch(path, {
    accessToken: options.accessToken ?? null,
    signal: options.signal,
  });
  if (!response.ok) {
    throw new Error(
      await parseErrorMessage(response, "Failed to export attendance CSV.")
    );
  }
  const blob = await response.blob();
  const disposition = response.headers.get("content-disposition") || "";
  const match = disposition.match(/filename="?([^";\n]+)"?/i);
  const filename =
    match?.[1]?.trim() ||
    (eventId
      ? `event_attendance_${eventId}.csv`
      : "training_events_attendance_summary.csv");
  return { blob, filename };
}

// Authenticated Student Training & Events APIs
export async function getStudentTrainingEvents(options = {}) {
  const response = await authenticatedFetch("/api/training-events", {
    accessToken: options.accessToken ?? null,
    signal: options.signal,
  });
  if (!response.ok) {
    throw new Error(
      await parseErrorMessage(response, "Failed to load training events.")
    );
  }
  const result = await response.json();
  return Array.isArray(result.data) ? result.data : [];
}

export async function getStudentTrainingEventDetail(eventId, options = {}) {
  const response = await authenticatedFetch(
    `/api/training-events/${encodeURIComponent(eventId)}`,
    {
      accessToken: options.accessToken ?? null,
      signal: options.signal,
    }
  );
  if (!response.ok) {
    throw new Error(
      await parseErrorMessage(response, "Failed to load training event details.")
    );
  }
  const result = await response.json();
  return result.data;
}

export async function registerStudentTrainingEvent(eventId, options = {}) {
  const response = await authenticatedFetch(
    `/api/training-events/${encodeURIComponent(eventId)}/register`,
    {
      method: "POST",
      accessToken: options.accessToken ?? null,
      signal: options.signal,
    }
  );
  if (!response.ok) {
    throw new Error(
      await parseErrorMessage(
        response,
        "Failed to register for training event."
      )
    );
  }
  const result = await response.json();
  return result.data;
}

export async function cancelStudentTrainingEvent(eventId, options = {}) {
  const response = await authenticatedFetch(
    `/api/training-events/${encodeURIComponent(eventId)}/cancel`,
    {
      method: "PATCH",
      accessToken: options.accessToken ?? null,
      signal: options.signal,
    }
  );
  if (!response.ok) {
    throw new Error(
      await parseErrorMessage(response, "Failed to cancel registration.")
    );
  }
  const result = await response.json();
  return result.data;
}

export async function getMyTrainingRegistrations(options = {}) {
  const response = await authenticatedFetch(
    "/api/training-events/registrations/me",
    {
      accessToken: options.accessToken ?? null,
      signal: options.signal,
    }
  );
  if (!response.ok) {
    throw new Error(
      await parseErrorMessage(
        response,
        "Failed to load your event registrations."
      )
    );
  }
  const result = await response.json();
  return Array.isArray(result.data) ? result.data : [];
}
