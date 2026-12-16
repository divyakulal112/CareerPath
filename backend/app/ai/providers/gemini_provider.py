"""Google Gemini provider for contextual resume critique using the official google-genai SDK."""

import json
import time
from typing import List, Optional, Tuple

from google import genai
from google.genai import errors as genai_errors
from google.genai import types as genai_types
from pydantic import ValidationError

from app.ai.providers.base import BaseAIProvider
from app.schemas.interviews import (
    InterviewAnswerFeedback,
    InterviewOverallFeedback,
)
from app.schemas.resume import GeminiAnalysisBlock, GeminiResumeCritique

MAX_RESUME_CHARS_FOR_LLM = 10000
MAX_OUTPUT_TOKENS = 4096
DEFAULT_REQUEST_TIMEOUT_MS = 60000  # 60s per attempt (runs in background job)
MAX_SDK_RETRY_ATTEMPTS = 3  # 1 initial request + up to 2 transient retries
RETRY_INITIAL_DELAY_SEC = 2.0
RETRY_MAX_DELAY_SEC = 10.0
RETRY_EXP_BASE = 2.0
RETRY_JITTER = 0.5
TRANSIENT_HTTP_STATUS_CODES = [408, 429, 500, 502, 503, 504]

RESUME_CRITIQUE_SYSTEM_INSTRUCTION = """You are CareerMind's technical resume reviewer.
Analyze the resume text for the target role and return concise, high-signal structured JSON.
Rules:
- Base every point strictly on the provided resume text. Never invent metrics, projects, degrees, or experience.
- Cite actual weak/vague bullets from the resume, explain what truthful evidence is needed, and give a truthful rewrite using [placeholders] where numbers are missing.
- Keep lists concise (up to 4 items each) and specific. Never claim hiring probability."""


def _is_timeout_exception(exc: Exception) -> bool:
    if isinstance(exc, TimeoutError):
        return True
    name = type(exc).__name__.lower()
    text = str(exc).lower()
    return "timeout" in name or "timed out" in text or "deadline" in text


class GeminiAIProvider(BaseAIProvider):
    """Concrete AI provider backed by Google Gemini via google-genai."""

    provider_name = "gemini"

    def __init__(
        self,
        api_key: str,
        model: str = "gemini-3.8-flash",
        timeout_ms: int = DEFAULT_REQUEST_TIMEOUT_MS,
        max_attempts: int = MAX_SDK_RETRY_ATTEMPTS,
        max_output_tokens: int = MAX_OUTPUT_TOKENS,
    ) -> None:
        self._api_key = (api_key or "").strip()
        self.model = (model or "gemini-3.8-flash").strip()
        self.timeout_ms = max(5000, int(timeout_ms))
        self.max_attempts = max(1, min(int(max_attempts), 4))
        self.max_output_tokens = max(400, int(max_output_tokens))

    def is_configured(self) -> bool:
        return bool(self._api_key)

    def _build_client(self) -> genai.Client:
        """Create a Google Gen AI SDK client with bounded exponential-backoff retries."""
        return genai.Client(
            api_key=self._api_key,
            http_options=genai_types.HttpOptions(
                timeout=self.timeout_ms,
                retry_options=genai_types.HttpRetryOptions(
                    attempts=self.max_attempts,
                    initial_delay=RETRY_INITIAL_DELAY_SEC,
                    max_delay=RETRY_MAX_DELAY_SEC,
                    exp_base=RETRY_EXP_BASE,
                    jitter=RETRY_JITTER,
                    http_status_codes=TRANSIENT_HTTP_STATUS_CODES,
                ),
            ),
        )

    def _generate_with_bounded_timeout_retry(
        self,
        client: genai.Client,
        user_prompt: str,
    ):
        """Run generate_content with official SDK HTTP retries plus bounded client-timeout retry."""
        config = genai_types.GenerateContentConfig(
            system_instruction=RESUME_CRITIQUE_SYSTEM_INSTRUCTION,
            response_mime_type="application/json",
            response_schema=GeminiResumeCritique,
            temperature=0.2,
            max_output_tokens=self.max_output_tokens,
        )

        # SDK HttpRetryOptions retries transient 408/429/500/502/503/504 and never retries
        # permanent 400/401/403/404 errors. This loop only catches local socket timeouts.
        for attempt in range(1, self.max_attempts + 1):
            try:
                return client.models.generate_content(
                    model=self.model,
                    contents=user_prompt,
                    config=config,
                )
            except genai_errors.APIError:
                raise
            except Exception as exc:
                if _is_timeout_exception(exc) and attempt < self.max_attempts:
                    delay = min(
                        RETRY_INITIAL_DELAY_SEC * (RETRY_EXP_BASE ** (attempt - 1)),
                        RETRY_MAX_DELAY_SEC,
                    )
                    time.sleep(delay)
                    continue
                raise

    def analyze_resume(
        self,
        raw_text: str,
        target_role: Optional[str] = None,
    ) -> GeminiAnalysisBlock:
        """Send extracted resume text and target role to Gemini and return structured critique."""
        if not self.is_configured():
            return GeminiAnalysisBlock(
                status="unconfigured",
                provider=self.provider_name,
                model=self.model,
                error_message="AI_API_KEY is not configured in backend/.env.",
            )

        trimmed_text = (raw_text or "").strip()[:MAX_RESUME_CHARS_FOR_LLM]
        if not trimmed_text:
            return GeminiAnalysisBlock(
                status="failed",
                provider=self.provider_name,
                model=self.model,
                error_message="No selectable text could be extracted from this PDF for Gemini to review.",
            )

        role_label = (
            (target_role or "").strip()
            or "General Software / Early-Career Technology Role"
        )
        user_prompt = f"Target Role: {role_label}\n\nResume Text:\n{trimmed_text}"

        started = time.perf_counter()
        try:
            client = self._build_client()
            response = self._generate_with_bounded_timeout_retry(client, user_prompt)
            elapsed_ms = int((time.perf_counter() - started) * 1000)

            parsed = getattr(response, "parsed", None)
            if isinstance(parsed, GeminiResumeCritique):
                critique = parsed
            else:
                raw_json = (getattr(response, "text", None) or "").strip()
                if not raw_json:
                    return GeminiAnalysisBlock(
                        status="failed",
                        provider=self.provider_name,
                        model=self.model,
                        duration_ms=elapsed_ms,
                        error_message="Gemini returned an empty response. Deterministic checks remain available below.",
                    )
                critique = GeminiResumeCritique.model_validate(json.loads(raw_json))

            if not critique.role_suitability.target_role:
                critique.role_suitability.target_role = role_label

            return GeminiAnalysisBlock(
                status="succeeded",
                provider=self.provider_name,
                model=self.model,
                duration_ms=elapsed_ms,
                critique=critique,
            )

        except genai_errors.APIError as exc:
            elapsed_ms = int((time.perf_counter() - started) * 1000)
            status_code = getattr(exc, "code", None)
            status_text = str(getattr(exc, "status", "") or "").upper()
            err_text = str(exc).lower()

            if status_code in {401, 403} or "api_key" in err_text or "permission" in err_text:
                friendly = "Gemini API key was rejected (invalid key or insufficient permissions)."
            elif status_code == 400 or status_text == "INVALID_ARGUMENT":
                friendly = "Gemini rejected the analysis request as invalid. Deterministic checks remain available below."
            elif status_code == 429 or status_text == "RESOURCE_EXHAUSTED" or "quota" in err_text:
                friendly = (
                    "Google Gemini rate limit or quota was exceeded (HTTP 429) after automatic retries. "
                    "Deterministic PyMuPDF checks remain available below—please try again later."
                )
            elif status_code == 404 or status_text == "NOT_FOUND":
                friendly = (
                    f"Configured Gemini model '{self.model}' was not found. "
                    "Check AI_MODEL in backend/.env."
                )
            elif status_code == 503 or status_text == "UNAVAILABLE" or "overloaded" in err_text:
                friendly = (
                    f"Google Gemini ({self.model}) is temporarily overloaded or unavailable (HTTP 503) "
                    "after automatic retries. Deterministic PyMuPDF checks remain available below—please try again shortly."
                )
            elif status_code in {408, 504} or status_text == "DEADLINE_EXCEEDED" or "deadline" in err_text:
                friendly = (
                    f"Google Gemini ({self.model}) timed out before finishing the review "
                    f"(HTTP {status_code or 504}) after automatic retries. "
                    "Deterministic PyMuPDF checks remain available below—please try again shortly."
                )
            else:
                friendly = (
                    f"Google Gemini request could not be completed (HTTP {status_code or 'unknown'}). "
                    "Deterministic PyMuPDF checks remain available below."
                )
            return GeminiAnalysisBlock(
                status="failed",
                provider=self.provider_name,
                model=self.model,
                duration_ms=elapsed_ms,
                error_message=friendly,
            )
        except (ValidationError, json.JSONDecodeError):
            elapsed_ms = int((time.perf_counter() - started) * 1000)
            return GeminiAnalysisBlock(
                status="failed",
                provider=self.provider_name,
                model=self.model,
                duration_ms=elapsed_ms,
                error_message="Gemini returned a malformed response that could not be parsed safely. Deterministic checks remain available below.",
            )
        except Exception as exc:
            elapsed_ms = int((time.perf_counter() - started) * 1000)
            if _is_timeout_exception(exc):
                msg = (
                    f"Google Gemini ({self.model}) request timed out after automatic retries. "
                    "Deterministic PyMuPDF checks remain available below—please try again shortly."
                )
            else:
                msg = (
                    f"Google Gemini analysis is temporarily unavailable ({type(exc).__name__}). "
                    "Deterministic PyMuPDF checks remain available below."
                )
            return GeminiAnalysisBlock(
                status="failed",
                provider=self.provider_name,
                model=self.model,
                duration_ms=elapsed_ms,
                error_message=msg,
            )

    def evaluate_interview_answer(
        self,
        target_role: str,
        interview_type: str,
        difficulty: str,
        question_text: str,
        answer_text: str,
    ) -> Tuple[str, Optional[InterviewAnswerFeedback], Optional[str]]:
        """Evaluate a student's mock interview answer using the existing Gemini client."""
        if not self.is_configured():
            return (
                "ai_unavailable",
                None,
                "AI provider is not configured. Answer was saved without AI feedback.",
            )

        system_instruction = (
            "You are CareerMind's constructive mock interview coach. "
            "Evaluate the candidate's answer strictly based on what they wrote. "
            "Assess relevance, clarity, completeness, strengths (up to 3), "
            "areas_for_improvement (up to 3), and one actionable_tip. "
            "Do not invent numerical scores or hiring probabilities. Return valid JSON."
        )
        prompt = (
            f"Target Role: {target_role}\n"
            f"Interview Type: {interview_type} | Difficulty: {difficulty}\n\n"
            f"Question: {question_text}\n\n"
            f"Candidate Answer:\n{answer_text[:4000]}"
        )

        config = genai_types.GenerateContentConfig(
            system_instruction=system_instruction,
            response_mime_type="application/json",
            response_schema=InterviewAnswerFeedback,
            temperature=0.2,
            max_output_tokens=2048,
        )

        try:
            client = self._build_client()
            response = None
            for attempt in range(1, self.max_attempts + 1):
                try:
                    response = client.models.generate_content(
                        model=self.model,
                        contents=prompt,
                        config=config,
                    )
                    break
                except genai_errors.APIError:
                    raise
                except Exception as exc:
                    if _is_timeout_exception(exc) and attempt < self.max_attempts:
                        delay = min(
                            RETRY_INITIAL_DELAY_SEC * (RETRY_EXP_BASE ** (attempt - 1)),
                            RETRY_MAX_DELAY_SEC,
                        )
                        time.sleep(delay)
                        continue
                    raise

            parsed = getattr(response, "parsed", None)
            if isinstance(parsed, InterviewAnswerFeedback):
                return "evaluated", parsed, None

            raw_json = (getattr(response, "text", None) or "").strip()
            if not raw_json:
                return (
                    "ai_unavailable",
                    None,
                    "AI feedback was empty. Your answer has been saved safely.",
                )
            feedback = InterviewAnswerFeedback.model_validate(json.loads(raw_json))
            return "evaluated", feedback, None

        except genai_errors.APIError as exc:
            code = getattr(exc, "code", None)
            return (
                "ai_unavailable",
                None,
                f"AI feedback is temporarily unavailable (HTTP {code or 'error'}). Your answer was saved.",
            )
        except (ValidationError, json.JSONDecodeError):
            return (
                "ai_unavailable",
                None,
                "AI feedback could not be parsed safely. Your answer was saved.",
            )
        except Exception:
            return (
                "ai_unavailable",
                None,
                "AI feedback is temporarily unavailable. Your answer was saved.",
            )

    def summarize_interview_session(
        self,
        target_role: str,
        interview_type: str,
        difficulty: str,
        qa_pairs: List[Tuple[str, str]],
    ) -> Tuple[Optional[InterviewOverallFeedback], Optional[str]]:
        """Generate a concise overall interview summary from answered Q&A pairs."""
        if not self.is_configured() or not qa_pairs:
            return None, None

        system_instruction = (
            "You are CareerMind's mock interview coach. Summarize the completed session "
            "grounded strictly in the candidate's submitted answers. Provide a concise "
            "summary, key_strengths (up to 3), priority_improvements (up to 3), and "
            "next_steps (up to 3). Do not invent scores or hiring predictions."
        )
        formatted = "\n\n".join(
            f"Q{idx}: {q}\nAnswer: {a[:1000]}"
            for idx, (q, a) in enumerate(qa_pairs[:8], start=1)
        )
        prompt = (
            f"Target Role: {target_role}\n"
            f"Interview Type: {interview_type} | Difficulty: {difficulty}\n\n"
            f"{formatted}"
        )

        config = genai_types.GenerateContentConfig(
            system_instruction=system_instruction,
            response_mime_type="application/json",
            response_schema=InterviewOverallFeedback,
            temperature=0.2,
            max_output_tokens=2048,
        )

        try:
            client = self._build_client()
            response = client.models.generate_content(
                model=self.model,
                contents=prompt,
                config=config,
            )
            parsed = getattr(response, "parsed", None)
            if isinstance(parsed, InterviewOverallFeedback):
                return parsed, None
            raw_json = (getattr(response, "text", None) or "").strip()
            if not raw_json:
                return None, "Overall AI summary was unavailable."
            return InterviewOverallFeedback.model_validate(json.loads(raw_json)), None
        except Exception:
            return None, "Overall AI summary is temporarily unavailable."
