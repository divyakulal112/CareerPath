"""Google Gemini provider for contextual resume critique using the official google-genai SDK."""

from dataclasses import dataclass
import json
import logging
import random
import re
import threading
import time
from typing import Any, Iterator, List, Optional, Tuple

logger = logging.getLogger(__name__)

from google import genai
from google.genai import errors as genai_errors
from google.genai import types as genai_types
from pydantic import ValidationError

from app.ai.providers.base import BaseAIProvider
from app.schemas.interviews import (
    GeminiInterviewTurnDecision,
    GeminiNextQuestionDecision,
    GeminiOpeningQuestion,
    InterviewAnswerFeedback,
    InterviewOverallFeedback,
)
from app.schemas.resume import GeminiAnalysisBlock, GeminiResumeCritique
from app.services.resume_parser import prepare_resume_text_for_llm

MAX_RESUME_CHARS_FOR_LLM = 6000
DEFAULT_GEMINI_MODEL = "gemini-3.5-flash-lite"
MAX_OUTPUT_TOKENS = 4096
RESUME_MAX_OUTPUT_TOKENS = 2048
DEFAULT_REQUEST_TIMEOUT_MS = 60000  # 60s per attempt (general background calls)
RESUME_REQUEST_TIMEOUT_MS = 45000  # Default per-attempt timeout for resume analysis (configurable via AI_REQUEST_TIMEOUT_MS)
INTERACTIVE_OPENING_TIMEOUT_MS = 22000  # 22s fast interactive timeout for first question
MAX_SDK_RETRY_ATTEMPTS = 3  # 1 initial request + up to 2 transient retries
MAX_RESUME_ATTEMPTS = 3  # 1 initial + up to 2 bounded exponential-backoff retries for transient failures
MAX_RESUME_RETRY_AFTER_SEC = 10.0  # Do not wait longer than 10s on Retry-After in resume jobs
MAX_OPENING_RATE_LIMIT_ATTEMPTS = 2  # 1 initial + at most 1 bounded retry for temporary 429
MAX_INLINE_RETRY_AFTER_SEC = 8.0  # Do not block an interactive HTTP request longer than 8s waiting for Retry-After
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


@dataclass(frozen=True)
class GeminiErrorClassification:
    """Structured classification of a Gemini API/network failure (no secrets or PII)."""

    code: str
    message: str
    http_status: Optional[int] = None
    retryable: bool = True
    retry_after_seconds: Optional[float] = None


def _parse_retry_delay_seconds(raw_value: Any) -> Optional[float]:
    """Parse Retry-After header or Google RetryInfo.retryDelay (e.g. '12s', '4.5s', '15')."""
    if raw_value is None:
        return None
    text = str(raw_value).strip().lower()
    if not text:
        return None
    if text.endswith("s"):
        text = text[:-1].strip()
    try:
        val = float(text)
        return round(val, 2) if val >= 0 else None
    except ValueError:
        return None


def _extract_retry_after_seconds(exc: Exception) -> Optional[float]:
    """Extract retry delay from HTTP Retry-After header, Google RetryInfo details, or error message."""
    resp = getattr(exc, "response", None)
    headers = getattr(resp, "headers", None)
    if headers is not None:
        try:
            hdr_val = headers.get("retry-after") or headers.get("Retry-After")
            parsed = _parse_retry_delay_seconds(hdr_val)
            if parsed is not None:
                return parsed
        except Exception:
            pass

    details = getattr(exc, "details", None)
    if isinstance(details, dict):
        err_obj = details.get("error") if isinstance(details.get("error"), dict) else details
        detail_list = err_obj.get("details") if isinstance(err_obj, dict) else None
        if isinstance(detail_list, list):
            for item in detail_list:
                if not isinstance(item, dict):
                    continue
                if "retryinfo" in str(item.get("@type", "")).lower():
                    parsed = _parse_retry_delay_seconds(item.get("retryDelay"))
                    if parsed is not None:
                        return parsed

    match = re.search(r"retry\s+(?:in|after)\s+(\d+(?:\.\d+)?)\s*s", str(exc), re.IGNORECASE)
    if match:
        return _parse_retry_delay_seconds(match.group(1))
    return None


def _extract_quota_metadata_text(exc: Exception) -> Tuple[str, bool]:
    """Return lowercased quota metadata text and whether any QuotaFailure violation has quotaValue == 0."""
    parts: List[str] = [str(exc).lower()]
    zero_limit = False
    details = getattr(exc, "details", None)
    if isinstance(details, dict):
        err_obj = details.get("error") if isinstance(details.get("error"), dict) else details
        detail_list = err_obj.get("details") if isinstance(err_obj, dict) else None
        if isinstance(detail_list, list):
            for item in detail_list:
                if not isinstance(item, dict):
                    continue
                if "quotafailure" in str(item.get("@type", "")).lower():
                    violations = item.get("violations")
                    if isinstance(violations, list):
                        for v in violations:
                            if not isinstance(v, dict):
                                continue
                            for key in ("quotaId", "quotaMetric", "description", "subject"):
                                if v.get(key):
                                    parts.append(str(v[key]).lower())
                            if str(v.get("quotaValue", "")).strip() == "0":
                                zero_limit = True
    return " ".join(parts), zero_limit


def _is_timeout_exception(exc: Exception) -> bool:
    if isinstance(exc, TimeoutError):
        return True
    name = type(exc).__name__.lower()
    text = str(exc).lower()
    return "timeout" in name or "timed out" in text or "deadline" in text


def _extract_safe_api_error_detail(exc: Exception) -> str:
    """Extract a concise, secret-free Google API error message for server diagnostics."""
    raw = ""
    if isinstance(exc, genai_errors.APIError):
        raw = str(getattr(exc, "message", "") or "").strip()
        if not raw:
            details = getattr(exc, "details", None)
            if isinstance(details, dict):
                err_obj = details.get("error") if isinstance(details.get("error"), dict) else details
                raw = str(err_obj.get("message", "") or "").strip()
    if not raw:
        raw = type(exc).__name__
    # Redact any accidental API key pattern and normalize whitespace
    sanitized = re.sub(r"AIza[0-9A-Za-z_\-]{10,}", "[REDACTED_KEY]", raw)
    sanitized = re.sub(r"\s+", " ", sanitized).strip()
    return sanitized[:220]


class GeminiAIProvider(BaseAIProvider):
    """Concrete AI provider backed by Google Gemini via google-genai."""

    provider_name = "gemini"

    def __init__(
        self,
        api_key: str,
        model: str = DEFAULT_GEMINI_MODEL,
        timeout_ms: int = DEFAULT_REQUEST_TIMEOUT_MS,
        max_attempts: int = MAX_SDK_RETRY_ATTEMPTS,
        max_output_tokens: int = MAX_OUTPUT_TOKENS,
        fallback_model: Optional[str] = None,
    ) -> None:
        self._api_key = (api_key or "").strip()
        self.model = (model or DEFAULT_GEMINI_MODEL).strip()
        cleaned_fallback = (fallback_model or "").strip()
        self.fallback_model = (
            cleaned_fallback if cleaned_fallback and cleaned_fallback != self.model else None
        )
        self.timeout_ms = max(5000, int(timeout_ms))
        self.max_attempts = max(1, min(int(max_attempts), 4))
        self.max_output_tokens = max(400, int(max_output_tokens))
        self._shared_client: Optional[genai.Client] = None
        self._interactive_client: Optional[genai.Client] = None
        self._resume_client: Optional[genai.Client] = None
        self._verified_models: dict[str, bool] = {}

    def is_configured(self) -> bool:
        return bool(self._api_key)

    def _build_client(self) -> genai.Client:
        """Return a reused Google Gen AI SDK client with bounded exponential-backoff retries."""
        if self._shared_client is None:
            self._shared_client = genai.Client(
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
        return self._shared_client

    def _get_interactive_client(self) -> genai.Client:
        """Return a reused low-latency Gemini client (single attempt, bounded timeout) for interactive turns."""
        if self._interactive_client is None:
            self._interactive_client = genai.Client(
                api_key=self._api_key,
                http_options=genai_types.HttpOptions(
                    timeout=INTERACTIVE_OPENING_TIMEOUT_MS,
                    retry_options=genai_types.HttpRetryOptions(attempts=1),
                ),
            )
        return self._interactive_client

    def _get_resume_client(self) -> genai.Client:
        """Return a reused Gemini client with configurable timeout and single SDK attempt (retries controlled explicitly)."""
        if self._resume_client is None:
            self._resume_client = genai.Client(
                api_key=self._api_key,
                http_options=genai_types.HttpOptions(
                    timeout=self.timeout_ms,
                    retry_options=genai_types.HttpRetryOptions(attempts=1),
                ),
            )
        return self._resume_client

    def _build_resume_config(
        self, model_name: Optional[str] = None
    ) -> genai_types.GenerateContentConfig:
        """Build a low-latency structured JSON config for resume critique."""
        active_model = (model_name or self.model or "").lower()
        config_kwargs: dict[str, Any] = {
            "system_instruction": RESUME_CRITIQUE_SYSTEM_INSTRUCTION,
            "response_mime_type": "application/json",
            "response_schema": GeminiResumeCritique,
            "temperature": 0.2,
            "max_output_tokens": min(self.max_output_tokens, RESUME_MAX_OUTPUT_TOKENS),
        }
        # Flash-Lite models reject ThinkingConfig(thinking_budget=0) with HTTP 400 INVALID_ARGUMENT
        if hasattr(genai_types, "ThinkingConfig") and "flash-lite" not in active_model:
            config_kwargs["thinking_config"] = genai_types.ThinkingConfig(
                thinking_budget=0
            )
        return genai_types.GenerateContentConfig(**config_kwargs)

    @staticmethod
    def _compute_resume_retry_delay(
        attempt: int, retry_after_seconds: Optional[float]
    ) -> Optional[float]:
        """Return bounded backoff delay for transient resume analysis failures, or None if too long."""
        if retry_after_seconds is not None:
            if retry_after_seconds > MAX_RESUME_RETRY_AFTER_SEC:
                return None
            return max(0.5, retry_after_seconds) + random.uniform(0.1, 0.4)
        base = min(RETRY_INITIAL_DELAY_SEC * (RETRY_EXP_BASE ** (attempt - 1)), 5.0)
        return base + random.uniform(0.1, 0.5)

    def _is_model_available(self, client: genai.Client, model_name: str) -> bool:
        """Verify that a fallback model exists for the configured API key and supports generateContent."""
        if model_name in self._verified_models:
            return self._verified_models[model_name]
        try:
            meta = client.models.get(model=model_name)
            actions = getattr(meta, "supported_actions", None)
            if isinstance(actions, (list, tuple, set)) and actions:
                supported = any("generatecontent" in str(a).lower() for a in actions)
            else:
                supported = meta is not None
            self._verified_models[model_name] = bool(supported)
            return bool(supported)
        except Exception:
            self._verified_models[model_name] = False
            return False

    def _format_resume_error_message(
        self,
        exc: Exception,
        info: GeminiErrorClassification,
        active_model: Optional[str] = None,
    ) -> str:
        """Build a concise, accurate error message for resume analysis failures."""
        model_label = active_model or self.model

        if info.code == "GEMINI_AUTH_ERROR":
            return (
                f"Gemini authentication or model access was rejected for '{model_label}' (HTTP {info.http_status or 401}). "
                "Verify GEMINI_API_KEY and model permissions in your backend environment variables."
            )
        if info.code == "GEMINI_INVALID_REQUEST":
            return (
                "Gemini rejected the resume analysis request (HTTP 400). "
                "Deterministic PyMuPDF checks remain available below."
            )
        if info.code == "GEMINI_MODEL_NOT_FOUND":
            return (
                f"Configured Gemini model '{model_label}' was not found or is unavailable to this API key (HTTP 404). "
                "Verify GEMINI_MODEL in your backend environment variables."
            )
        if info.code == "GEMINI_QUOTA_EXHAUSTED":
            return (
                f"Google Gemini quota for '{model_label}' is exhausted (HTTP 429). "
                "Deterministic PyMuPDF checks remain available below—please check your API quota or billing."
            )
        if info.code in {"GEMINI_RATE_LIMIT", "GEMINI_RATE_LIMIT_RPM", "GEMINI_RATE_LIMIT_TPM"}:
            wait_hint = (
                f" Please wait ~{int(round(info.retry_after_seconds))}s and click Retry."
                if info.retry_after_seconds and info.retry_after_seconds >= 1
                else " Please wait a moment and click Retry."
            )
            return (
                f"Google Gemini rate limit was reached (HTTP 429).{wait_hint} "
                "Deterministic PyMuPDF checks remain available below."
            )
        if info.code == "GEMINI_TIMEOUT":
            return (
                f"Google Gemini ({model_label}) timed out before finishing the review (HTTP 504). "
                "Deterministic PyMuPDF checks remain available below—please click Retry."
            )
        if info.code == "GEMINI_SERVER_ERROR":
            return (
                f"Google Gemini returned a temporary server error (HTTP {info.http_status or 500}) for '{model_label}'. "
                "Deterministic PyMuPDF checks remain available below—please click Retry shortly."
            )
        if info.code == "GEMINI_UNAVAILABLE":
            return (
                f"Google Gemini ({model_label}) is temporarily overloaded or unavailable (HTTP {info.http_status or 503}). "
                "Deterministic PyMuPDF checks remain available below—please click Retry shortly."
            )
        return (
            f"Google Gemini analysis could not be completed ({type(exc).__name__}). "
            "Deterministic PyMuPDF checks remain available below—please click Retry."
        )

    def _run_resume_generate(
        self,
        client: genai.Client,
        model_name: str,
        user_prompt: str,
        config: genai_types.GenerateContentConfig,
        role_label: str,
        started: float,
        attempt: int,
        char_count: int,
    ) -> GeminiAnalysisBlock:
        response = client.models.generate_content(
            model=model_name,
            contents=user_prompt,
            config=config,
        )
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
                    model=model_name,
                    duration_ms=elapsed_ms,
                    error_code="GEMINI_EMPTY_RESPONSE",
                    error_message="Gemini returned an empty response. Deterministic checks remain available below.",
                )
            critique = GeminiResumeCritique.model_validate(json.loads(raw_json))

        if not critique.role_suitability.target_role:
            critique.role_suitability.target_role = role_label

        logger.info(
            "gemini_resume_analysis attempt=%d model=%s chars=%d latency_ms=%d status=succeeded",
            attempt,
            model_name,
            char_count,
            elapsed_ms,
        )
        return GeminiAnalysisBlock(
            status="succeeded",
            provider=self.provider_name,
            model=model_name,
            duration_ms=elapsed_ms,
            critique=critique,
        )

    def analyze_resume(
        self,
        raw_text: str,
        target_role: Optional[str] = None,
    ) -> GeminiAnalysisBlock:
        """Send compacted resume text and target role to Gemini and return structured critique."""
        if not self.is_configured():
            return GeminiAnalysisBlock(
                status="unconfigured",
                provider=self.provider_name,
                model=self.model,
                error_code="GEMINI_UNCONFIGURED",
                error_message="GEMINI_API_KEY is not configured in backend environment variables.",
            )

        trimmed_text = prepare_resume_text_for_llm(
            raw_text or "", max_chars=MAX_RESUME_CHARS_FOR_LLM
        )
        if not trimmed_text:
            return GeminiAnalysisBlock(
                status="failed",
                provider=self.provider_name,
                model=self.model,
                error_code="EMPTY_RESUME_TEXT",
                error_message="No selectable text could be extracted from this PDF for Gemini to review.",
            )

        role_label = (
            (target_role or "").strip()
            or "General Software / Early-Career Technology Role"
        )
        user_prompt = f"Target Role: {role_label}\n\nResume Text:\n{trimmed_text}"
        config = self._build_resume_config()
        client = self._get_resume_client()

        started = time.perf_counter()
        retryable_codes = {
            "GEMINI_TIMEOUT",
            "GEMINI_SERVER_ERROR",
            "GEMINI_UNAVAILABLE",
            "GEMINI_RATE_LIMIT",
            "GEMINI_RATE_LIMIT_RPM",
            "GEMINI_RATE_LIMIT_TPM",
        }
        fallback_eligible_codes = retryable_codes | {"GEMINI_MODEL_NOT_FOUND"}

        last_exc: Optional[Exception] = None
        last_info: Optional[GeminiErrorClassification] = None

        for attempt in range(1, MAX_RESUME_ATTEMPTS + 1):
            try:
                return self._run_resume_generate(
                    client=client,
                    model_name=self.model,
                    user_prompt=user_prompt,
                    config=config,
                    role_label=role_label,
                    started=started,
                    attempt=attempt,
                    char_count=len(trimmed_text),
                )
            except (ValidationError, json.JSONDecodeError):
                elapsed_ms = int((time.perf_counter() - started) * 1000)
                logger.warning(
                    "gemini_resume_analysis attempt=%d model=%s latency_ms=%d status=malformed_json",
                    attempt,
                    self.model,
                    elapsed_ms,
                )
                return GeminiAnalysisBlock(
                    status="failed",
                    provider=self.provider_name,
                    model=self.model,
                    duration_ms=elapsed_ms,
                    error_code="GEMINI_MALFORMED_RESPONSE",
                    error_message="Gemini returned a malformed response that could not be parsed safely. Deterministic checks remain available below.",
                )
            except Exception as exc:
                info = self.classify_gemini_error(exc)
                last_exc = exc
                last_info = info
                elapsed_ms = int((time.perf_counter() - started) * 1000)
                api_status = (
                    str(getattr(exc, "status", "") or "none").upper()
                    if isinstance(exc, genai_errors.APIError)
                    else "none"
                )
                if info.code == "GEMINI_TIMEOUT":
                    timeout_origin = (
                        "gemini_server_deadline"
                        if isinstance(exc, genai_errors.APIError)
                        else "http_client_timeout"
                    )
                else:
                    timeout_origin = "none"
                safe_detail = _extract_safe_api_error_detail(exc)
                logger.warning(
                    "gemini_resume_analysis attempt=%d model=%s timeout_ms=%d chars=%d latency_ms=%d "
                    "exception_type=%s status_code=%s api_status=%s timeout_origin=%s category=%s retryable=%s api_message=%r",
                    attempt,
                    self.model,
                    self.timeout_ms,
                    len(trimmed_text),
                    elapsed_ms,
                    type(exc).__name__,
                    info.http_status,
                    api_status,
                    timeout_origin,
                    info.code,
                    info.retryable,
                    safe_detail,
                )

                if (
                    attempt < MAX_RESUME_ATTEMPTS
                    and info.retryable
                    and info.code in retryable_codes
                ):
                    delay = self._compute_resume_retry_delay(
                        attempt, info.retry_after_seconds
                    )
                    if delay is not None:
                        time.sleep(delay)
                        continue
                break

        # Safe fallback model — ONLY if configured, eligible, and verified available to this API key
        if (
            self.fallback_model
            and last_info is not None
            and last_info.code in fallback_eligible_codes
            and self._is_model_available(client, self.fallback_model)
        ):
            logger.info(
                "gemini_resume_analysis fallback_triggered primary_model=%s fallback_model=%s reason=%s",
                self.model,
                self.fallback_model,
                last_info.code,
            )
            try:
                return self._run_resume_generate(
                    client=client,
                    model_name=self.fallback_model,
                    user_prompt=user_prompt,
                    config=self._build_resume_config(self.fallback_model),
                    role_label=role_label,
                    started=started,
                    attempt=MAX_RESUME_ATTEMPTS + 1,
                    char_count=len(trimmed_text),
                )
            except Exception as fallback_exc:
                fallback_info = self.classify_gemini_error(fallback_exc)
                elapsed_ms = int((time.perf_counter() - started) * 1000)
                logger.warning(
                    "gemini_resume_analysis fallback_failed model=%s status_code=%s category=%s",
                    self.fallback_model,
                    fallback_info.http_status,
                    fallback_info.code,
                )
                return GeminiAnalysisBlock(
                    status="failed",
                    provider=self.provider_name,
                    model=self.fallback_model,
                    duration_ms=elapsed_ms,
                    error_code=fallback_info.code,
                    http_status=fallback_info.http_status,
                    error_message=self._format_resume_error_message(
                        fallback_exc, fallback_info, active_model=self.fallback_model
                    ),
                )

        elapsed_ms = int((time.perf_counter() - started) * 1000)
        if last_exc is not None and last_info is not None:
            return GeminiAnalysisBlock(
                status="failed",
                provider=self.provider_name,
                model=self.model,
                duration_ms=elapsed_ms,
                error_code=last_info.code,
                http_status=last_info.http_status,
                error_message=self._format_resume_error_message(last_exc, last_info),
            )

        return GeminiAnalysisBlock(
            status="failed",
            provider=self.provider_name,
            model=self.model,
            duration_ms=elapsed_ms,
            error_code="GEMINI_UNAVAILABLE",
            error_message="Google Gemini analysis could not be completed. Please click Retry.",
        )

    def evaluate_interview_answer(
        self,
        target_role: str,
        interview_type: str,
        difficulty: str,
        question_text: str,
        answer_text: str,
        persona: str = "Technical Lead",
        persona_instructions: str = "",
        question_category: Optional[str] = None,
    ) -> Tuple[str, Optional[InterviewAnswerFeedback], Optional[str]]:
        """Evaluate a student's mock interview answer separately from the interviewer conversation."""
        if not self.is_configured():
            return (
                "ai_unavailable",
                None,
                "AI provider is not configured. Answer was saved without AI feedback.",
            )

        persona_block = f"\nRole & Evaluation Lens ({persona}): {persona_instructions}" if persona_instructions else ""
        category_line = f" | Category: {question_category}" if question_category else ""
        system_instruction = (
            "You are CareerMind's independent post-interview evaluator (completely separate from the live interviewer). "
            "Evaluate the candidate's answer strictly using evidence from what they actually wrote.\n"
            f"{persona_block}\n"
            "Rules:\n"
            "- Assess relevance, clarity, completeness, and role_criteria_notes (how well the answer meets real-world "
            "expectations for the target role, interview type, and difficulty).\n"
            "- Provide strengths (up to 3), areas_for_improvement (up to 3), actionable_suggestions (up to 3), "
            "and one concise actionable_tip.\n"
            "- Quote or reference specific details or gaps from the candidate's answer.\n"
            "- Never invent facts, projects, metrics, numerical scores, hiring probabilities, or confidential company rubrics.\n"
            "- Return strictly valid JSON matching the schema."
        )
        prompt = (
            f"Target Role: {target_role}\n"
            f"Interview Type: {interview_type} | Difficulty: {difficulty} | Evaluator Lens: {persona}{category_line}\n\n"
            f"Question Asked:\n{question_text}\n\n"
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
        persona: str = "Technical Lead",
    ) -> Tuple[Optional[InterviewOverallFeedback], Optional[str]]:
        """Generate a concise overall interview summary from answered Q&A pairs."""
        if not self.is_configured() or not qa_pairs:
            return None, None

        system_instruction = (
            f"You are acting as a {persona} conducting a mock interview for CareerMind. "
            "Summarize the completed session grounded strictly in the candidate's submitted answers. "
            "Provide a concise summary, key_strengths (up to 3), priority_improvements (up to 3), "
            "and next_steps (up to 3). Never invent achievements, scores, or confidential company rubrics."
        )
        formatted = "\n\n".join(
            f"Q{idx}: {q}\nAnswer: {a[:1000]}"
            for idx, (q, a) in enumerate(qa_pairs[:10], start=1)
        )
        prompt = (
            f"Target Role: {target_role}\n"
            f"Persona: {persona} | Interview Type: {interview_type} | Difficulty: {difficulty}\n\n"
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

    def classify_gemini_error(self, exc: Exception) -> GeminiErrorClassification:
        """Classify Gemini errors into granular categories (RPM, TPM, daily/project quota, timeout, unavailable)."""
        if _is_timeout_exception(exc):
            return GeminiErrorClassification(
                code="GEMINI_TIMEOUT",
                message=f"Gemini ({self.model}) took too long to generate your first question. Please click Retry.",
                http_status=504,
                retryable=True,
                retry_after_seconds=None,
            )

        if isinstance(exc, genai_errors.APIError):
            code = getattr(exc, "code", None)
            status_text = str(getattr(exc, "status", "") or "").upper()
            retry_after = _extract_retry_after_seconds(exc)

            if code in {408, 504} or status_text == "DEADLINE_EXCEEDED":
                return GeminiErrorClassification(
                    code="GEMINI_TIMEOUT",
                    message=f"Gemini ({self.model}) timed out (HTTP {code or 504}). Please click Retry.",
                    http_status=int(code) if isinstance(code, int) else 504,
                    retryable=True,
                    retry_after_seconds=retry_after,
                )

            if code == 429 or status_text == "RESOURCE_EXHAUSTED":
                quota_text, zero_limit = _extract_quota_metadata_text(exc)
                wait_hint = (
                    f" Please wait about {int(round(retry_after))} seconds and click Retry."
                    if retry_after and retry_after >= 1
                    else " Please wait a moment and click Retry."
                )

                # Daily / project / zero-limit / long-window (>=5 min) quota exhaustion — do NOT retry
                is_long_cooldown = retry_after is not None and retry_after >= 300.0
                is_daily_or_project_exhausted = zero_limit or is_long_cooldown or any(
                    marker in quota_text
                    for marker in (
                        "perday",
                        "per_day",
                        "requestsperday",
                        "tokensperday",
                        "daily",
                        "rpd",
                        "tpd",
                        "free_tier_requests",
                        "free_tier_input_token",
                        "project quota",
                        "billing",
                        "plan and billing",
                    )
                )
                if is_daily_or_project_exhausted and (
                    is_long_cooldown
                    or not any(
                        m in quota_text
                        for m in ("perminute", "per_minute", "requestsperminute", "tokensperminute")
                    )
                ):
                    return GeminiErrorClassification(
                        code="GEMINI_QUOTA_EXHAUSTED",
                        message=(
                            f"Gemini daily or project quota for '{self.model}' is exhausted (HTTP 429). "
                            "Retrying immediately will not succeed—please check your Gemini API quota/billing or try again after quota reset."
                        ),
                        http_status=429,
                        retryable=False,
                        retry_after_seconds=retry_after,
                    )

                if any(
                    marker in quota_text
                    for marker in ("tokensperminute", "token", "tpm", "input_token", "output_token")
                ):
                    return GeminiErrorClassification(
                        code="GEMINI_RATE_LIMIT_TPM",
                        message=(
                            f"Temporary Gemini token-per-minute rate limit reached (HTTP 429).{wait_hint}"
                        ),
                        http_status=429,
                        retryable=True,
                        retry_after_seconds=retry_after,
                    )

                if any(
                    marker in quota_text
                    for marker in ("requestsperminute", "perminute", "per_minute", "rpm", "request")
                ):
                    return GeminiErrorClassification(
                        code="GEMINI_RATE_LIMIT_RPM",
                        message=(
                            f"Temporary Gemini requests-per-minute rate limit reached (HTTP 429).{wait_hint}"
                        ),
                        http_status=429,
                        retryable=True,
                        retry_after_seconds=retry_after,
                    )

                return GeminiErrorClassification(
                    code="GEMINI_RATE_LIMIT",
                    message=f"Temporary Gemini rate limit reached (HTTP 429).{wait_hint}",
                    http_status=429,
                    retryable=True,
                    retry_after_seconds=retry_after,
                )

            if code == 400 or status_text == "INVALID_ARGUMENT":
                return GeminiErrorClassification(
                    code="GEMINI_INVALID_REQUEST",
                    message="Gemini rejected the request as invalid (HTTP 400).",
                    http_status=400,
                    retryable=False,
                    retry_after_seconds=None,
                )

            if code in {401, 403} or status_text in {"UNAUTHENTICATED", "PERMISSION_DENIED"}:
                return GeminiErrorClassification(
                    code="GEMINI_AUTH_ERROR",
                    message="Gemini API key was rejected (HTTP 401/403). Check backend AI_API_KEY configuration.",
                    http_status=int(code) if isinstance(code, int) else 401,
                    retryable=False,
                    retry_after_seconds=None,
                )

            if code == 404 or status_text == "NOT_FOUND":
                return GeminiErrorClassification(
                    code="GEMINI_MODEL_NOT_FOUND",
                    message=f"Configured Gemini model '{self.model}' was not found (HTTP 404).",
                    http_status=404,
                    retryable=False,
                    retry_after_seconds=None,
                )

            if code == 500 or status_text == "INTERNAL":
                return GeminiErrorClassification(
                    code="GEMINI_SERVER_ERROR",
                    message=f"Gemini ({self.model}) encountered a temporary internal server error (HTTP 500). Please click Retry.",
                    http_status=500,
                    retryable=True,
                    retry_after_seconds=retry_after,
                )

            if code == 503 or status_text == "UNAVAILABLE":
                return GeminiErrorClassification(
                    code="GEMINI_UNAVAILABLE",
                    message=f"Gemini ({self.model}) is temporarily overloaded (HTTP 503). Please click Retry.",
                    http_status=503,
                    retryable=True,
                    retry_after_seconds=retry_after,
                )

            return GeminiErrorClassification(
                code="GEMINI_UNAVAILABLE",
                message=f"Gemini could not generate your first question (HTTP {code or 'error'}). Please click Retry.",
                http_status=int(code) if isinstance(code, int) else None,
                retryable=True,
                retry_after_seconds=retry_after,
            )

        return GeminiErrorClassification(
            code="GEMINI_UNAVAILABLE",
            message="Gemini is temporarily unavailable. Please click Retry.",
            http_status=None,
            retryable=True,
            retry_after_seconds=None,
        )

    def _classify_gemini_error(self, exc: Exception) -> Tuple[str, str]:
        """Backward-compatible wrapper returning (code, message)."""
        info = self.classify_gemini_error(exc)
        return info.code, info.message

    @staticmethod
    def _compute_rate_limit_backoff(
        attempt: int, retry_after_seconds: Optional[float]
    ) -> Optional[float]:
        """Compute bounded backoff with jitter for temporary 429; return None if wait exceeds interactive cap."""
        if retry_after_seconds is not None:
            if retry_after_seconds > MAX_INLINE_RETRY_AFTER_SEC:
                return None
            return max(0.25, retry_after_seconds) + random.uniform(0.1, 0.4)
        base = min(1.5 * (2 ** (attempt - 1)), 6.0)
        return base + random.uniform(0.1, 0.5)

    def _build_opening_question_request(
        self,
        target_role: str,
        interview_type: str,
        difficulty: str,
        persona: str,
        student_context: Optional[str] = None,
        recent_questions: Optional[List[str]] = None,
        focus_angle: Optional[str] = None,
        rejection_reason: Optional[str] = None,
    ) -> Tuple[str, genai_types.GenerateContentConfig]:
        """Build a lean, low-latency prompt & config for ONE opening interview question."""
        system_instruction = (
            f"You are a company {persona} starting a live job interview. "
            "Ask ONE realistic, conversational opening question (1-2 sentences, ending with '?'). "
            "Ground it in the role, difficulty, and listed skills/projects without inventing unstated experience. "
            "Output ONLY the question text—no preamble, bullets, labels, or evaluation."
        )

        lines = [
            f"Role: {target_role}",
            f"Type: {interview_type} | Difficulty: {difficulty}",
        ]
        if student_context:
            lines.append(f"Candidate: {student_context[:500]}")
        if focus_angle:
            lines.append(f"Angle: {focus_angle}")
        if recent_questions:
            avoid = "; ".join(q[:110] for q in recent_questions[:6])
            lines.append(f"Avoid repeating: {avoid}")
        if rejection_reason:
            lines.append(f"Fix: {rejection_reason}")

        prompt = "\n".join(lines)

        config_kwargs = {
            "system_instruction": system_instruction,
            "temperature": 0.7,
            "max_output_tokens": 180,
        }
        if hasattr(genai_types, "ThinkingConfig"):
            config_kwargs["thinking_config"] = genai_types.ThinkingConfig(
                thinking_budget=0
            )
        return prompt, genai_types.GenerateContentConfig(**config_kwargs)

    @staticmethod
    def _clean_opening_question_text(raw_text: str) -> str:
        text = (raw_text or "").strip()
        if text.startswith('"') and text.endswith('"') and len(text) > 2:
            text = text[1:-1].strip()
        return text

    def stream_opening_question(
        self,
        target_role: str,
        interview_type: str,
        difficulty: str,
        persona: str,
        student_context: Optional[str] = None,
        recent_questions: Optional[List[str]] = None,
        focus_angle: Optional[str] = None,
    ) -> Iterator[str]:
        """Stream text chunks for ONE opening question with bounded temporary-429 backoff and structured logging."""
        if not self.is_configured():
            raise RuntimeError("AI_NOT_CONFIGURED")

        prompt, config = self._build_opening_question_request(
            target_role=target_role,
            interview_type=interview_type,
            difficulty=difficulty,
            persona=persona,
            student_context=student_context,
            recent_questions=recent_questions,
            focus_angle=focus_angle,
        )
        client = self._get_interactive_client()
        started = time.perf_counter()

        for attempt in range(1, MAX_OPENING_RATE_LIMIT_ATTEMPTS + 1):
            emitted_any = False
            try:
                stream = client.models.generate_content_stream(
                    model=self.model,
                    contents=prompt,
                    config=config,
                )
                for chunk in stream:
                    piece = getattr(chunk, "text", None) or ""
                    if piece:
                        emitted_any = True
                        yield piece
                latency_ms = round((time.perf_counter() - started) * 1000.0, 1)
                logger.info(
                    "gemini_opening_stream request_count=%d model=%s latency_ms=%.1f status_code=200 failure_category=none",
                    attempt,
                    self.model,
                    latency_ms,
                )
                return
            except Exception as exc:
                info = self.classify_gemini_error(exc)
                latency_ms = round((time.perf_counter() - started) * 1000.0, 1)
                logger.warning(
                    "gemini_opening_stream request_count=%d model=%s latency_ms=%.1f status_code=%s failure_category=%s retryable=%s retry_after_sec=%s",
                    attempt,
                    self.model,
                    latency_ms,
                    info.http_status,
                    info.code,
                    info.retryable,
                    info.retry_after_seconds,
                )
                is_temp_429 = info.code in {
                    "GEMINI_RATE_LIMIT_RPM",
                    "GEMINI_RATE_LIMIT_TPM",
                    "GEMINI_RATE_LIMIT",
                }
                if (
                    not emitted_any
                    and is_temp_429
                    and info.retryable
                    and attempt < MAX_OPENING_RATE_LIMIT_ATTEMPTS
                ):
                    delay = self._compute_rate_limit_backoff(
                        attempt, info.retry_after_seconds
                    )
                    if delay is not None:
                        time.sleep(delay)
                        continue
                raise

    def generate_opening_question_with_status(
        self,
        target_role: str,
        interview_type: str,
        difficulty: str,
        persona: str,
        persona_instructions: str = "",
        student_context: Optional[str] = None,
        recent_questions: Optional[List[str]] = None,
        focus_angle: Optional[str] = None,
        session_seed: Optional[str] = None,
        rejection_reason: Optional[str] = None,
    ) -> Tuple[Optional[Tuple[str, str]], Optional[str], Optional[str]]:
        """Generate ONE fresh opening question with bounded temporary-429 backoff and structured logging."""
        _ = (persona_instructions, session_seed)  # kept for backward-compatible signature
        if not self.is_configured():
            return (
                None,
                "AI_NOT_CONFIGURED",
                "Gemini AI provider is not configured in backend/.env.",
            )

        prompt, config = self._build_opening_question_request(
            target_role=target_role,
            interview_type=interview_type,
            difficulty=difficulty,
            persona=persona,
            student_context=student_context,
            recent_questions=recent_questions,
            focus_angle=focus_angle,
            rejection_reason=rejection_reason,
        )

        client = self._get_interactive_client()
        started = time.perf_counter()

        for attempt in range(1, MAX_OPENING_RATE_LIMIT_ATTEMPTS + 1):
            try:
                response = client.models.generate_content(
                    model=self.model,
                    contents=prompt,
                    config=config,
                )
                cleaned = self._clean_opening_question_text(
                    getattr(response, "text", None) or ""
                )
                latency_ms = round((time.perf_counter() - started) * 1000.0, 1)
                if cleaned:
                    logger.info(
                        "gemini_opening_generate request_count=%d model=%s latency_ms=%.1f status_code=200 failure_category=none",
                        attempt,
                        self.model,
                        latency_ms,
                    )
                    category = interview_type if interview_type != "Mixed" else "Technical"
                    return (category, cleaned), None, None
                logger.warning(
                    "gemini_opening_generate request_count=%d model=%s latency_ms=%.1f status_code=200 failure_category=GEMINI_EMPTY",
                    attempt,
                    self.model,
                    latency_ms,
                )
                return (
                    None,
                    "GEMINI_EMPTY",
                    "Gemini returned an empty response. Please click Retry.",
                )
            except Exception as exc:
                info = self.classify_gemini_error(exc)
                latency_ms = round((time.perf_counter() - started) * 1000.0, 1)
                logger.warning(
                    "gemini_opening_generate request_count=%d model=%s latency_ms=%.1f status_code=%s failure_category=%s retryable=%s retry_after_sec=%s",
                    attempt,
                    self.model,
                    latency_ms,
                    info.http_status,
                    info.code,
                    info.retryable,
                    info.retry_after_seconds,
                )
                is_temp_429 = info.code in {
                    "GEMINI_RATE_LIMIT_RPM",
                    "GEMINI_RATE_LIMIT_TPM",
                    "GEMINI_RATE_LIMIT",
                }
                if (
                    is_temp_429
                    and info.retryable
                    and attempt < MAX_OPENING_RATE_LIMIT_ATTEMPTS
                ):
                    delay = self._compute_rate_limit_backoff(
                        attempt, info.retry_after_seconds
                    )
                    if delay is not None:
                        time.sleep(delay)
                        continue
                return None, info.code, info.message

        return (
            None,
            "GEMINI_RATE_LIMIT",
            "Temporary Gemini rate limit reached (HTTP 429). Please wait a moment and click Retry.",
        )

    def generate_opening_question(
        self,
        target_role: str,
        interview_type: str,
        difficulty: str,
        persona: str,
        persona_instructions: str,
        student_context: Optional[str] = None,
        recent_questions: Optional[List[str]] = None,
        focus_angle: Optional[str] = None,
        session_seed: Optional[str] = None,
        rejection_reason: Optional[str] = None,
    ) -> Optional[Tuple[str, str]]:
        """Generate a fresh, dynamic opening interview question tailored to role, persona, and candidate profile."""
        result, _code, _msg = self.generate_opening_question_with_status(
            target_role=target_role,
            interview_type=interview_type,
            difficulty=difficulty,
            persona=persona,
            persona_instructions=persona_instructions,
            student_context=student_context,
            recent_questions=recent_questions,
            focus_angle=focus_angle,
            session_seed=session_seed,
            rejection_reason=rejection_reason,
        )
        return result

    def plan_next_interview_question(
        self,
        target_role: str,
        interview_type: str,
        difficulty: str,
        persona: str,
        persona_instructions: str,
        current_question: str,
        answer_text: str,
        conversation_history: List[Tuple[str, str]],
        previous_questions: List[str],
        allow_follow_up: bool,
        need_next_main: bool,
        remaining_main_questions: int = 0,
        student_context: Optional[str] = None,
        recent_session_questions: Optional[List[str]] = None,
        focus_angle: Optional[str] = None,
        rejection_reason: Optional[str] = None,
    ) -> Optional[GeminiNextQuestionDecision]:
        """Generate the interviewer's next natural conversational turn (strictly separate from evaluation)."""
        if not self.is_configured():
            return None

        if not allow_follow_up and not need_next_main:
            return GeminiNextQuestionDecision(
                should_ask_follow_up=False,
                follow_up_question=None,
                next_main_question=None,
                next_question_category=None,
                adapted_difficulty=difficulty if difficulty in {"Beginner", "Intermediate", "Advanced"} else "Intermediate",
            )

        follow_up_rule = (
            "FOLLOW-UP DECISION:\n"
            "- Carefully analyze the candidate's latest answer.\n"
            "- Set should_ask_follow_up=true and write ONE targeted follow_up_question when:\n"
            "  * the answer is vague, overly high-level, or missing concrete examples (ask for clarification or a specific instance),\n"
            "  * the candidate makes an interesting technical claim, design choice, or project contribution worth probing deeper (trade-offs, failure modes, exact personal contribution, or decisions).\n"
            "- Set should_ask_follow_up=false if the candidate already answered thoroughly and concretely—do NOT ask a forced follow-up."
            if allow_follow_up
            else "FOLLOW-UP DECISION: Follow-ups are NOT allowed on this turn. You MUST set should_ask_follow_up=false and follow_up_question=null."
        )
        next_main_rule = (
            f"NEXT MAIN QUESTION ({remaining_main_questions} main question(s) remaining):\n"
            "- When should_ask_follow_up=false, you MUST provide next_main_question and next_question_category.\n"
            "- Open with a brief, natural 1-sentence conversational bridge/transition referencing what the candidate just discussed (without evaluating or grading them), followed by ONE clear, practical, scenario-based or problem-solving question.\n"
            "- Adapt difficulty naturally based on the candidate's responses so far (go deeper with edge cases/trade-offs if strong; focus on clear foundational reasoning if struggling) and record the level in adapted_difficulty."
            if need_next_main
            else "NEXT MAIN QUESTION: All main questions have already been asked. Set next_main_question=null and next_question_category=null."
        )

        system_instruction = (
            f"You are a real company {persona} conducting a live professional interview.\n"
            f"{persona_instructions}\n"
            "Strict Interviewer Rules:\n"
            "1. Speak naturally like an experienced human interviewer—no robotic phrasing, no bullet lists, and NEVER reveal evaluation critiques, scores, or coaching advice.\n"
            "2. Ask ONLY ONE clear question per turn (at most one question mark).\n"
            f"3. {follow_up_rule}\n"
            f"4. {next_main_rule}\n"
            "5. Never repeat or closely paraphrase any question from this session or recent past sessions.\n"
            "6. Never invent candidate projects, employers, or achievements.\n"
            "7. Return strictly valid JSON matching the schema."
        )

        bounded_history = conversation_history[-6:]
        history_text = (
            "\n".join(
                f"Turn {idx}:\nInterviewer: {q[:280]}\nCandidate: {a[:550]}"
                for idx, (q, a) in enumerate(bounded_history, start=1)
            )
            if bounded_history
            else "None (this was the opening question)."
        )
        asked_list = "\n".join(f"- {q[:220]}" for q in previous_questions[-16:])
        recent_block = ""
        if recent_session_questions:
            recent_items = "\n".join(f"- {q[:200]}" for q in recent_session_questions[:15])
            recent_block = f"\nQuestions Asked in Recent Prior Sessions (AVOID REPEATING):\n{recent_items}\n"
        context_block = f"\nCandidate Profile Context:\n{student_context[:1200]}\n" if student_context else ""
        angle_block = f"\nSuggested Next Topic Angle (if moving to a new main question): {focus_angle}\n" if focus_angle else ""
        retry_block = (
            f"\nIMPORTANT CORRECTION (previous draft rejected): {rejection_reason}. "
            "Produce a genuinely fresh, single, well-formed question.\n"
            if rejection_reason
            else ""
        )

        prompt = (
            f"Target Role: {target_role} | Persona: {persona} | Interview Type: {interview_type} | Base Difficulty: {difficulty}\n"
            f"{context_block}"
            f"{angle_block}"
            f"\nPrior Conversation (bounded):\n{history_text}\n"
            f"\nQuestions Already Asked in This Session (DO NOT REPEAT OR PARAPHRASE):\n{asked_list}\n"
            f"{recent_block}"
            f"{retry_block}"
            f"\nCurrent Question Just Answered:\n{current_question}\n\n"
            f"Candidate's Latest Answer:\n{answer_text[:4000]}"
        )

        config = genai_types.GenerateContentConfig(
            system_instruction=system_instruction,
            response_mime_type="application/json",
            response_schema=GeminiNextQuestionDecision,
            temperature=0.65,
            max_output_tokens=1536,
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
            if isinstance(parsed, GeminiNextQuestionDecision):
                return parsed
            raw_json = (getattr(response, "text", None) or "").strip()
            if not raw_json:
                return None
            return GeminiNextQuestionDecision.model_validate(json.loads(raw_json))
        except Exception:
            return None

    def evaluate_and_plan_next_turn(
        self,
        target_role: str,
        interview_type: str,
        difficulty: str,
        persona: str,
        persona_instructions: str,
        current_question: str,
        answer_text: str,
        conversation_history: List[Tuple[str, str]],
        previous_questions: List[str],
        allow_follow_up: bool,
        need_next_main: bool,
    ) -> Tuple[str, Optional[GeminiInterviewTurnDecision], Optional[str]]:
        """Evaluate the candidate's answer and decide whether to ask a follow-up or next main question."""
        if not self.is_configured():
            return (
                "ai_unavailable",
                None,
                "AI provider is not configured. Your answer was saved without AI feedback.",
            )

        follow_up_rule = (
            "You MAY set should_ask_follow_up=true and provide ONE concise, specific follow_up_question "
            "probing an interesting detail, vague claim, or trade-off in the candidate's actual answer. "
            "If the answer is already thorough, set should_ask_follow_up=false."
            if allow_follow_up
            else "Follow-ups are NOT allowed on this turn. You MUST set should_ask_follow_up=false and follow_up_question=null."
        )
        next_main_rule = (
            "When should_ask_follow_up is false, you MUST provide next_main_question (a fresh, non-repeating "
            "interview question aligned with the persona and role) and next_question_category."
            if need_next_main
            else "All main questions have already been asked. Set next_main_question=null."
        )

        system_instruction = (
            f"You are acting as a {persona} conducting a realistic mock interview for CareerMind.\n"
            f"{persona_instructions}\n"
            "Rules:\n"
            "1. Evaluate the candidate's latest answer using evidence strictly from what they wrote: "
            "relevance, clarity, completeness, strengths (up to 3), areas_for_improvement (up to 3), "
            "actionable_suggestions (up to 3), and one concise actionable_tip.\n"
            "2. Never invent achievements, numerical scores, hiring probabilities, or confidential company rubrics.\n"
            f"3. {follow_up_rule}\n"
            f"4. {next_main_rule}\n"
            "5. Never repeat or closely paraphrase any previously asked question.\n"
            "6. Return strictly valid JSON matching the schema."
        )

        bounded_history = conversation_history[-6:]
        history_text = (
            "\n".join(
                f"Turn {idx}: Q: {q[:260]}\nA: {a[:500]}"
                for idx, (q, a) in enumerate(bounded_history, start=1)
            )
            if bounded_history
            else "None (this is the first turn)."
        )
        asked_list = "\n".join(f"- {q[:220]}" for q in previous_questions[-12:])

        prompt = (
            f"Target Role: {target_role} | Persona: {persona} | Type: {interview_type} | Difficulty: {difficulty}\n\n"
            f"Prior Conversation (bounded):\n{history_text}\n\n"
            f"Previously Asked Questions (DO NOT REPEAT):\n{asked_list}\n\n"
            f"Current Question:\n{current_question}\n\n"
            f"Candidate's Latest Answer:\n{answer_text[:4000]}"
        )

        config = genai_types.GenerateContentConfig(
            system_instruction=system_instruction,
            response_mime_type="application/json",
            response_schema=GeminiInterviewTurnDecision,
            temperature=0.25,
            max_output_tokens=3072,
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
            if isinstance(parsed, GeminiInterviewTurnDecision):
                return "evaluated", parsed, None

            raw_json = (getattr(response, "text", None) or "").strip()
            if not raw_json:
                return (
                    "ai_unavailable",
                    None,
                    "AI feedback was empty. Your answer was saved safely.",
                )
            decision = GeminiInterviewTurnDecision.model_validate(json.loads(raw_json))
            return "evaluated", decision, None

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


_provider_cache_lock = threading.Lock()
_provider_cache: dict[Tuple[str, str, int, str], GeminiAIProvider] = {}


def get_cached_gemini_provider(
    api_key: str,
    model: str = DEFAULT_GEMINI_MODEL,
    timeout_ms: int = RESUME_REQUEST_TIMEOUT_MS,
    fallback_model: Optional[str] = None,
) -> GeminiAIProvider:
    """Return a shared GeminiAIProvider instance per (api_key, model, timeout_ms, fallback_model)."""
    normalized_timeout = max(5000, min(int(timeout_ms), 180000))
    cache_key = (
        (api_key or "").strip(),
        (model or DEFAULT_GEMINI_MODEL).strip(),
        normalized_timeout,
        (fallback_model or "").strip(),
    )
    with _provider_cache_lock:
        provider = _provider_cache.get(cache_key)
        if provider is None:
            provider = GeminiAIProvider(
                api_key=cache_key[0],
                model=cache_key[1],
                timeout_ms=cache_key[2],
                fallback_model=cache_key[3] or None,
            )
            _provider_cache[cache_key] = provider
        return provider
