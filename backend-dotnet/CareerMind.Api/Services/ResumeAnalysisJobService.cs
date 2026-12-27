using System.Collections.Concurrent;
using System.Diagnostics;
using System.Security.Cryptography;
using System.Text;
using System.Threading.Channels;
using CareerMind.Api.DTOs;
using CareerMind.Api.Interfaces;
using CareerMind.Api.Middleware;

namespace CareerMind.Api.Services;

public sealed record ResumeJobWorkItem(
    Guid JobId,
    string Fingerprint,
    Guid UserId,
    string SafeFileName,
    byte[] FileBytes,
    string RawText,
    string? TargetRole);

/// <summary>
/// Thread-safe background job registry + Channel queue for asynchronous Gemini resume analysis
/// with SHA-256 deduplication, strict per-user ownership checks, and runtime safety ceiling.
/// </summary>
public sealed class ResumeAnalysisJobManager(
    IPdfResumeProcessor pdfProcessor,
    IServiceScopeFactory scopeFactory,
    ILogger<ResumeAnalysisJobManager> logger) : IResumeAnalysisJobManager
{
    private const int MaxStoredJobs = 100;
    private const int DefaultMaxRuntimeSec = 110;

    private sealed class JobRecord
    {
        public required Guid UserId { get; init; }
        public required string Fingerprint { get; init; }
        public required Stopwatch Elapsed { get; init; }
        public required int MaxRuntimeSec { get; init; }
        public required ResumeAnalysisJobDataDto Data { get; set; }
    }

    private readonly object _lock = new();
    private readonly Dictionary<Guid, JobRecord> _jobs = new();
    private readonly Dictionary<string, Guid> _activeFingerprints = new(StringComparer.Ordinal);
    private readonly Channel<ResumeJobWorkItem> _channel = Channel.CreateUnbounded<ResumeJobWorkItem>(
        new UnboundedChannelOptions { SingleReader = false, SingleWriter = false });

    internal ChannelReader<ResumeJobWorkItem> Reader => _channel.Reader;

    public async Task<ResumeAnalysisJobDataDto> StartJobAsync(
        Guid userId,
        string fileName,
        byte[] fileBytes,
        string? targetRole,
        CancellationToken cancellationToken = default)
    {
        var fingerprint = ComputeFingerprint(userId, fileBytes, targetRole);

        // Deduplicate in-flight identical upload
        lock (_lock)
        {
            if (_activeFingerprints.TryGetValue(fingerprint, out var existingId) &&
                _jobs.TryGetValue(existingId, out var existing) &&
                existing.Data.Status is "queued" or "processing")
            {
                return existing.Data with { Deduplicated = true };
            }
        }

        // Fast synchronous PDF validation & deterministic extraction
        string rawText;
        int pageCount;
        try
        {
            (rawText, pageCount) = pdfProcessor.ExtractTextFromPdf(fileBytes);
        }
        catch (ArgumentException ex)
        {
            throw new ApiException(ex.Message, StatusCodes.Status400BadRequest, "INVALID_PDF");
        }

        var extracted = pdfProcessor.ParseResumeText(rawText, pageCount);
        var (missingSections, unclearItems, suggestions) = pdfProcessor.EvaluateResumeQuality(extracted, rawText);
        var cleanRole = string.IsNullOrWhiteSpace(targetRole) ? null : targetRole.Trim();
        var careerMatch = cleanRole is not null ? pdfProcessor.MatchResumeToRole(extracted.Skills ?? [], cleanRole) : null;
        var safeName = pdfProcessor.SanitizeFileName(fileName);

        using var scope = scopeFactory.CreateScope();
        var geminiClient = scope.ServiceProvider.GetRequiredService<IGeminiResumeClient>();
        var storageService = scope.ServiceProvider.GetRequiredService<ISupabaseStorageService>();

        var jobId = Guid.NewGuid();
        var createdAt = DateTime.UtcNow.ToString("O");
        var sw = Stopwatch.StartNew();
        var modelName = geminiClient.ConfiguredModel;
        var maxRuntimeSec = Math.Max(DefaultMaxRuntimeSec, (int)(geminiClient.RequestTimeoutMs / 1000.0 * 3 + 20));

        if (geminiClient.IsConfigured)
        {
            var initialGemini = new GeminiAnalysisBlockDto("queued", "gemini", modelName, null, null, null, null, null);
            var initialResult = new ResumeAnalysisResultDto(
                FileName: safeName,
                StoragePath: null,
                StorageSaved: false,
                ExtractedData: extracted,
                MissingSections: missingSections,
                UnclearItems: unclearItems,
                Suggestions: suggestions,
                CareerMatch: careerMatch,
                AiFeedbackStatus: "queued",
                AiFeedbackNote: $"Running contextual Gemini analysis ({modelName}) in the background...",
                GeminiAnalysis: initialGemini);

            var jobData = new ResumeAnalysisJobDataDto(
                JobId: jobId.ToString(),
                Status: "queued",
                Deduplicated: false,
                FileName: safeName,
                TargetRole: cleanRole,
                CreatedAt: createdAt,
                StartedAt: null,
                CompletedAt: null,
                GeminiDurationMs: null,
                TotalDurationMs: null,
                ErrorMessage: null,
                Result: initialResult);

            lock (_lock)
            {
                _jobs[jobId] = new JobRecord
                {
                    UserId = userId,
                    Fingerprint = fingerprint,
                    Elapsed = sw,
                    MaxRuntimeSec = maxRuntimeSec,
                    Data = jobData
                };
                _activeFingerprints[fingerprint] = jobId;
            }

            await _channel.Writer.WriteAsync(
                new ResumeJobWorkItem(jobId, fingerprint, userId, safeName, fileBytes, rawText, cleanRole),
                cancellationToken);

            return jobData;
        }

        // Gemini not configured — upload to storage and complete immediately with deterministic checks
        var (storagePath, storageSaved) = await storageService.UploadPrivateResumePdfAsync(
            userId, safeName, fileBytes, cancellationToken);

        var unconfiguredMsg = geminiClient.ConfiguredProvider != "gemini"
            ? $"AI_PROVIDER is set to '{geminiClient.ConfiguredProvider}', not 'gemini'."
            : "Google Gemini is not configured. Set Gemini:ApiKey (or GEMINI_API_KEY) in your backend configuration.";

        var unconfiguredGemini = new GeminiAnalysisBlockDto(
            "unconfigured", geminiClient.ConfiguredProvider, modelName, null, "GEMINI_UNCONFIGURED", null, unconfiguredMsg, null);

        var immediateResult = new ResumeAnalysisResultDto(
            FileName: safeName,
            StoragePath: storagePath,
            StorageSaved: storageSaved,
            ExtractedData: extracted,
            MissingSections: missingSections,
            UnclearItems: unclearItems,
            Suggestions: suggestions,
            CareerMatch: careerMatch,
            AiFeedbackStatus: "unconfigured",
            AiFeedbackNote: unconfiguredMsg,
            GeminiAnalysis: unconfiguredGemini);

        var completedData = new ResumeAnalysisJobDataDto(
            JobId: jobId.ToString(),
            Status: "completed",
            Deduplicated: false,
            FileName: safeName,
            TargetRole: cleanRole,
            CreatedAt: createdAt,
            StartedAt: createdAt,
            CompletedAt: DateTime.UtcNow.ToString("O"),
            GeminiDurationMs: null,
            TotalDurationMs: (int)sw.ElapsedMilliseconds,
            ErrorMessage: null,
            Result: immediateResult);

        lock (_lock)
        {
            _jobs[jobId] = new JobRecord
            {
                UserId = userId,
                Fingerprint = fingerprint,
                Elapsed = sw,
                MaxRuntimeSec = maxRuntimeSec,
                Data = completedData
            };
            EvictOldJobsLocked();
        }

        return completedData;
    }

    public ResumeAnalysisJobDataDto GetJob(Guid userId, Guid jobId)
    {
        lock (_lock)
        {
            if (!_jobs.TryGetValue(jobId, out var record))
            {
                throw new ApiException(
                    "Resume analysis job not found or expired.",
                    StatusCodes.Status404NotFound,
                    "JOB_NOT_FOUND");
            }

            if (record.UserId != userId)
            {
                throw new ApiException(
                    "You are not authorized to access this resume analysis job.",
                    StatusCodes.Status403Forbidden,
                    "FORBIDDEN");
            }

            if (record.Data.Status is "queued" or "processing" &&
                record.Elapsed.Elapsed.TotalSeconds > record.MaxRuntimeSec)
            {
                const string timeoutMsg =
                    "Background Gemini analysis exceeded the maximum wait time. Deterministic checks remain available below—please click Retry.";

                var updatedResult = record.Data.Result is not null
                    ? record.Data.Result with
                    {
                        AiFeedbackStatus = "failed",
                        AiFeedbackNote = timeoutMsg,
                        GeminiAnalysis = record.Data.Result.GeminiAnalysis with
                        {
                            Status = "failed",
                            ErrorCode = "JOB_TIMEOUT",
                            ErrorMessage = timeoutMsg
                        }
                    }
                    : null;

                record.Data = record.Data with
                {
                    Status = "failed",
                    CompletedAt = DateTime.UtcNow.ToString("O"),
                    TotalDurationMs = (int)record.Elapsed.ElapsedMilliseconds,
                    ErrorMessage = timeoutMsg,
                    Result = updatedResult
                };

                if (_activeFingerprints.TryGetValue(record.Fingerprint, out var fpJobId) && fpJobId == jobId)
                {
                    _activeFingerprints.Remove(record.Fingerprint);
                }
            }

            return record.Data;
        }
    }

    internal async Task ProcessWorkItemAsync(ResumeJobWorkItem item, CancellationToken cancellationToken)
    {
        lock (_lock)
        {
            if (!_jobs.TryGetValue(item.JobId, out var rec))
            {
                return;
            }

            var processingResult = rec.Data.Result is not null
                ? rec.Data.Result with
                {
                    AiFeedbackStatus = "processing",
                    GeminiAnalysis = rec.Data.Result.GeminiAnalysis with { Status = "processing" }
                }
                : null;

            rec.Data = rec.Data with
            {
                Status = "processing",
                StartedAt = DateTime.UtcNow.ToString("O"),
                Result = processingResult
            };
        }

        try
        {
            using var scope = scopeFactory.CreateScope();
            var geminiClient = scope.ServiceProvider.GetRequiredService<IGeminiResumeClient>();
            var storageService = scope.ServiceProvider.GetRequiredService<ISupabaseStorageService>();

            var storageTask = storageService.UploadPrivateResumePdfAsync(
                item.UserId, item.SafeFileName, item.FileBytes, cancellationToken);
            var geminiTask = geminiClient.AnalyzeResumeAsync(
                item.RawText, item.TargetRole, cancellationToken);

            var geminiResult = await geminiTask;
            (string? StoragePath, bool StorageSaved) storageOutcome;
            try
            {
                storageOutcome = await storageTask;
            }
            catch
            {
                storageOutcome = (null, false);
            }

            lock (_lock)
            {
                if (!_jobs.TryGetValue(item.JobId, out var rec))
                {
                    return;
                }

                var totalMs = (int)rec.Elapsed.ElapsedMilliseconds;
                var terminalStatus = geminiResult.Status == "failed" ? "failed" : "completed";
                var aiNote = geminiResult.Status == "succeeded"
                    ? $"Contextual resume intelligence generated by Google Gemini ({geminiResult.Model})."
                    : (geminiResult.ErrorMessage ?? "Google Gemini analysis failed.");

                var updatedResult = rec.Data.Result is not null
                    ? rec.Data.Result with
                    {
                        StoragePath = storageOutcome.StorageSaved ? storageOutcome.StoragePath : rec.Data.Result.StoragePath,
                        StorageSaved = storageOutcome.StorageSaved || rec.Data.Result.StorageSaved,
                        GeminiAnalysis = geminiResult,
                        AiFeedbackStatus = geminiResult.Status,
                        AiFeedbackNote = aiNote
                    }
                    : null;

                rec.Data = rec.Data with
                {
                    Status = terminalStatus,
                    CompletedAt = DateTime.UtcNow.ToString("O"),
                    GeminiDurationMs = geminiResult.DurationMs,
                    TotalDurationMs = totalMs,
                    ErrorMessage = geminiResult.Status == "failed" ? geminiResult.ErrorMessage : null,
                    Result = updatedResult
                };
            }
        }
        catch (Exception ex) when (!cancellationToken.IsCancellationRequested)
        {
            logger.LogError(ex, "Background resume job {JobId} failed unexpectedly.", item.JobId);
            lock (_lock)
            {
                if (_jobs.TryGetValue(item.JobId, out var rec))
                {
                    var errMsg = $"Background Gemini analysis encountered an unexpected error ({ex.GetType().Name}). Deterministic checks remain available below.";
                    var modelName = rec.Data.Result?.GeminiAnalysis.Model ?? "gemini-3.5-flash-lite";
                    var updatedResult = rec.Data.Result is not null
                        ? rec.Data.Result with
                        {
                            AiFeedbackStatus = "failed",
                            AiFeedbackNote = errMsg,
                            GeminiAnalysis = new GeminiAnalysisBlockDto("failed", "gemini", modelName, null, "UNEXPECTED_ERROR", null, errMsg, null)
                        }
                        : null;

                    rec.Data = rec.Data with
                    {
                        Status = "failed",
                        CompletedAt = DateTime.UtcNow.ToString("O"),
                        TotalDurationMs = (int)rec.Elapsed.ElapsedMilliseconds,
                        ErrorMessage = errMsg,
                        Result = updatedResult
                    };
                }
            }
        }
        finally
        {
            lock (_lock)
            {
                if (_activeFingerprints.TryGetValue(item.Fingerprint, out var activeId) && activeId == item.JobId)
                {
                    _activeFingerprints.Remove(item.Fingerprint);
                }
                EvictOldJobsLocked();
            }
        }
    }

    private void EvictOldJobsLocked()
    {
        if (_jobs.Count <= MaxStoredJobs)
        {
            return;
        }

        var finished = _jobs
            .Where(kv => kv.Value.Data.Status is "completed" or "failed")
            .OrderByDescending(kv => kv.Value.Elapsed.ElapsedTicks)
            .Take(_jobs.Count - MaxStoredJobs)
            .Select(kv => kv.Key)
            .ToList();

        foreach (var id in finished)
        {
            _jobs.Remove(id);
        }
    }

    private static string ComputeFingerprint(Guid userId, byte[] fileBytes, string? targetRole)
    {
        using var sha = IncrementalHash.CreateHash(HashAlgorithmName.SHA256);
        sha.AppendData(Encoding.UTF8.GetBytes(userId.ToString()));
        sha.AppendData("|"u8);
        sha.AppendData(Encoding.UTF8.GetBytes((targetRole ?? string.Empty).Trim().ToLowerInvariant()));
        sha.AppendData("|"u8);
        sha.AppendData(fileBytes);
        return Convert.ToHexStringLower(sha.GetHashAndReset());
    }
}

/// <summary>
/// Hosted background worker consuming queued resume analysis jobs from <see cref="ResumeAnalysisJobManager"/>.
/// </summary>
public sealed class ResumeAnalysisBackgroundService(
    ResumeAnalysisJobManager jobManager) : BackgroundService
{
    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        await foreach (var item in jobManager.Reader.ReadAllAsync(stoppingToken))
        {
            await jobManager.ProcessWorkItemAsync(item, stoppingToken);
        }
    }
}
