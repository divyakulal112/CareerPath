using System.Text.Json;
using System.Text.RegularExpressions;
using CareerMind.Api.DTOs;
using CareerMind.Api.Interfaces;
using CareerMind.Api.Middleware;
using CareerMind.Api.Models;
using CareerMind.Api.Validators;

namespace CareerMind.Api.Services;

public sealed partial class ResumeService(
    IResumeRepository resumeRepository,
    IProfileRepository profileRepository,
    ISupabaseStorageService storageService,
    IPdfResumeProcessor pdfProcessor,
    IGeminiResumeClient geminiClient,
    IResumeAnalysisJobManager jobManager,
    ICurrentUserService currentUser) : IResumeService
{
    private static readonly HashSet<string> ValidTemplates = new(StringComparer.Ordinal)
    {
        "classic",
        "modern",
        "graduate",
        "compact"
    };

    private static readonly JsonSerializerOptions SnakeCaseJson = new()
    {
        PropertyNamingPolicy = JsonNamingPolicy.SnakeCaseLower,
        PropertyNameCaseInsensitive = true
    };

    [GeneratedRegex(@"[^A-Za-z0-9_-]+")]
    private static partial Regex ExportSlugRegex();

    public async Task<List<ResumeDataDto>> ListMyResumesAsync(CancellationToken cancellationToken = default)
    {
        var userId = RequireUserId();
        var profileId = await profileRepository.GetProfileIdByUserIdAsync(userId, cancellationToken);
        if (!profileId.HasValue)
        {
            return [];
        }

        var resumes = await resumeRepository.GetResumesByProfileIdAsync(profileId.Value, cancellationToken);
        return resumes.Select(ToResumeDto).ToList();
    }

    public async Task<ResumeDataDto> CreateMyResumeAsync(
        ResumeCreateDto payload,
        CancellationToken cancellationToken = default)
    {
        var userId = RequireUserId();
        var title = StudentInputValidator.CleanRequiredText(payload.Title, "title", 2, 120);
        var template = StudentInputValidator.ValidateAllowedValue(payload.Template, ValidTemplates, "template");
        var normalizedContent = NormalizeResumeContent(payload.Content);

        var profileId = await profileRepository.GetProfileIdByUserIdAsync(userId, cancellationToken)
            ?? throw new ApiException(
                "Please save your Student Profile before saving a resume.",
                StatusCodes.Status400BadRequest,
                "PROFILE_REQUIRED");

        var now = DateTime.UtcNow;
        var entity = new Resume
        {
            ProfileId = profileId,
            Title = title,
            Template = template,
            Content = JsonSerializer.Serialize(normalizedContent, SnakeCaseJson),
            SourceType = "builder",
            CreatedAt = now,
            UpdatedAt = now
        };

        var created = await resumeRepository.CreateResumeAsync(entity, cancellationToken);
        return ToResumeDto(created);
    }

    public async Task<ResumeDataDto> UpdateMyResumeAsync(
        Guid resumeId,
        ResumeUpdateDto payload,
        CancellationToken cancellationToken = default)
    {
        var userId = RequireUserId();
        var existing = await GetOwnedResumeOrThrowAsync(userId, resumeId, trackChanges: true, cancellationToken);

        if (payload.Title is not null)
        {
            existing.Title = StudentInputValidator.CleanRequiredText(payload.Title, "title", 2, 120);
        }

        if (payload.Template is not null)
        {
            existing.Template = StudentInputValidator.ValidateAllowedValue(payload.Template, ValidTemplates, "template");
        }

        if (payload.Content is not null)
        {
            var normalizedContent = NormalizeResumeContent(payload.Content);
            existing.Content = JsonSerializer.Serialize(normalizedContent, SnakeCaseJson);
        }

        existing.UpdatedAt = DateTime.UtcNow;
        var saved = await resumeRepository.SaveResumeAsync(existing, cancellationToken);
        return ToResumeDto(saved);
    }

    public async Task<string> DeleteMyResumeAsync(Guid resumeId, CancellationToken cancellationToken = default)
    {
        var userId = RequireUserId();
        var existing = await GetOwnedResumeOrThrowAsync(userId, resumeId, trackChanges: true, cancellationToken);
        var storagePath = existing.StoragePath;

        await resumeRepository.DeleteResumeAsync(existing, cancellationToken);

        if (!string.IsNullOrWhiteSpace(storagePath))
        {
            await storageService.DeletePrivateResumePdfAsync(storagePath, cancellationToken);
        }

        return existing.Id.ToString();
    }

    public (byte[] PdfBytes, string FileName) ExportResumePdf(ResumeExportRequestDto payload)
    {
        var title = string.IsNullOrWhiteSpace(payload.Title) ? "CareerMind Resume" : payload.Title.Trim();
        if (title.Length > 120)
        {
            throw StudentInputValidator.ValidationError("title must be at most 120 characters.");
        }

        var template = StudentInputValidator.ValidateAllowedValue(payload.Template, ValidTemplates, "template");
        var normalizedContent = NormalizeResumeContent(payload.Content);
        var pdfBytes = pdfProcessor.RenderResumePdf(title, template, normalizedContent);

        var safeSlug = ExportSlugRegex().Replace(title, "_");
        if (safeSlug.Length > 60) safeSlug = safeSlug[..60];
        if (string.IsNullOrWhiteSpace(safeSlug)) safeSlug = "CareerMind_Resume";

        return (pdfBytes, $"{safeSlug}.pdf");
    }

    public async Task<ResumeAnalysisResultDto> AnalyzeUploadedPdfAsync(
        string fileName,
        byte[] fileBytes,
        string? targetRole,
        CancellationToken cancellationToken = default)
    {
        var userId = RequireUserId();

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
        var (storagePath, storageSaved) = await storageService.UploadPrivateResumePdfAsync(
            userId, safeName, fileBytes, cancellationToken);

        var geminiAnalysis = await geminiClient.AnalyzeResumeAsync(rawText, cleanRole, cancellationToken);
        var aiNote = geminiAnalysis.Status == "succeeded"
            ? $"Contextual resume intelligence generated by Google Gemini ({geminiAnalysis.Model})."
            : (geminiAnalysis.ErrorMessage ?? "Google Gemini analysis failed. Structural checks remain available below.");

        return new ResumeAnalysisResultDto(
            FileName: safeName,
            StoragePath: storagePath,
            StorageSaved: storageSaved,
            ExtractedData: extracted,
            MissingSections: missingSections,
            UnclearItems: unclearItems,
            Suggestions: suggestions,
            CareerMatch: careerMatch,
            AiFeedbackStatus: geminiAnalysis.Status,
            AiFeedbackNote: aiNote,
            GeminiAnalysis: geminiAnalysis);
    }

    public async Task<ResumeAnalysisJobDataDto> StartAsyncAnalysisJobAsync(
        string fileName,
        byte[] fileBytes,
        string? targetRole,
        CancellationToken cancellationToken = default)
    {
        var userId = RequireUserId();
        return await jobManager.StartJobAsync(userId, fileName, fileBytes, targetRole, cancellationToken);
    }

    public ResumeAnalysisJobDataDto PollAnalysisJob(Guid jobId)
    {
        var userId = RequireUserId();
        return jobManager.GetJob(userId, jobId);
    }

    public CareerMatchResultDto MatchRole(CareerMatchRequestDto payload)
    {
        var role = StudentInputValidator.CleanRequiredText(payload.TargetRole, "target_role", 2, 120);
        var skills = StudentInputValidator.NormalizeStringList(payload.Skills);
        return pdfProcessor.MatchResumeToRole(skills, role);
    }

    public async Task<List<SavedAnalysisDataDto>> ListMyAnalysesAsync(CancellationToken cancellationToken = default)
    {
        var userId = RequireUserId();
        var profileId = await profileRepository.GetProfileIdByUserIdAsync(userId, cancellationToken);
        if (!profileId.HasValue)
        {
            return [];
        }

        var rows = await resumeRepository.GetAnalysesByProfileIdAsync(profileId.Value, cancellationToken);
        return rows.Select(ToAnalysisDto).ToList();
    }

    public async Task<SavedAnalysisDataDto> SaveMyAnalysisAsync(
        SaveAnalysisRequestDto payload,
        CancellationToken cancellationToken = default)
    {
        var userId = RequireUserId();
        var fileName = StudentInputValidator.CleanRequiredText(payload.FileName, "file_name", 1, 200);

        var profileId = await profileRepository.GetProfileIdByUserIdAsync(userId, cancellationToken)
            ?? throw new ApiException(
                "Please save your Student Profile before saving a resume analysis.",
                StatusCodes.Status400BadRequest,
                "PROFILE_REQUIRED");

        Guid? parsedResumeId = null;
        if (!string.IsNullOrWhiteSpace(payload.ResumeId))
        {
            if (!Guid.TryParse(payload.ResumeId, out var rid))
            {
                throw StudentInputValidator.ValidationError("resume_id must be a valid UUID.");
            }
            await GetOwnedResumeOrThrowAsync(userId, rid, trackChanges: false, cancellationToken);
            parsedResumeId = rid;
        }

        var entity = new ResumeAnalysis
        {
            ProfileId = profileId,
            ResumeId = parsedResumeId,
            FileName = fileName,
            StoragePath = StudentInputValidator.CleanOptionalText(payload.StoragePath, "storage_path", 400),
            ExtractedData = JsonSerializer.Serialize(payload.ExtractedData, SnakeCaseJson),
            MissingSections = payload.MissingSections ?? [],
            UnclearItems = payload.UnclearItems ?? [],
            Suggestions = payload.Suggestions ?? [],
            TargetRole = StudentInputValidator.CleanOptionalText(payload.TargetRole, "target_role", 120),
            CareerMatch = payload.CareerMatch is not null
                ? JsonSerializer.Serialize(payload.CareerMatch, SnakeCaseJson)
                : null,
            AiFeedbackStatus = string.IsNullOrWhiteSpace(payload.AiFeedbackStatus)
                ? "unconfigured"
                : payload.AiFeedbackStatus.Trim(),
            CreatedAt = DateTime.UtcNow
        };

        var saved = await resumeRepository.CreateAnalysisAsync(entity, cancellationToken);
        var dto = ToAnalysisDto(saved);
        return payload.GeminiAnalysis is not null
            ? dto with { GeminiAnalysis = payload.GeminiAnalysis }
            : dto;
    }

    public async Task<string> DeleteMyAnalysisAsync(Guid analysisId, CancellationToken cancellationToken = default)
    {
        var userId = RequireUserId();
        var existing = await GetOwnedAnalysisOrThrowAsync(userId, analysisId, trackChanges: true, cancellationToken);
        var storagePath = existing.StoragePath;

        await resumeRepository.DeleteAnalysisAsync(existing, cancellationToken);

        if (!string.IsNullOrWhiteSpace(storagePath))
        {
            await storageService.DeletePrivateResumePdfAsync(storagePath, cancellationToken);
        }

        return existing.Id.ToString();
    }

    private Guid RequireUserId() =>
        currentUser.UserId ?? throw new ApiException(
            "Authentication required. Missing or invalid Bearer access token.",
            StatusCodes.Status401Unauthorized,
            "UNAUTHORIZED");

    private async Task<Resume> GetOwnedResumeOrThrowAsync(
        Guid userId,
        Guid resumeId,
        bool trackChanges,
        CancellationToken cancellationToken)
    {
        var ownedProfileId = await profileRepository.GetProfileIdByUserIdAsync(userId, cancellationToken);
        if (!ownedProfileId.HasValue)
        {
            throw new ApiException(
                "You are not authorized to access this resume.",
                StatusCodes.Status403Forbidden,
                "FORBIDDEN");
        }

        var resume = await resumeRepository.GetResumeByIdAsync(resumeId, trackChanges, cancellationToken);
        if (resume is null)
        {
            throw new ApiException("Resume not found.", StatusCodes.Status404NotFound, "RESUME_NOT_FOUND");
        }

        if (resume.ProfileId != ownedProfileId.Value)
        {
            throw new ApiException(
                "You are not authorized to access this resume.",
                StatusCodes.Status403Forbidden,
                "FORBIDDEN");
        }

        return resume;
    }

    private async Task<ResumeAnalysis> GetOwnedAnalysisOrThrowAsync(
        Guid userId,
        Guid analysisId,
        bool trackChanges,
        CancellationToken cancellationToken)
    {
        var ownedProfileId = await profileRepository.GetProfileIdByUserIdAsync(userId, cancellationToken);
        if (!ownedProfileId.HasValue)
        {
            throw new ApiException(
                "You are not authorized to access this resume analysis.",
                StatusCodes.Status403Forbidden,
                "FORBIDDEN");
        }

        var analysis = await resumeRepository.GetAnalysisByIdAsync(analysisId, trackChanges, cancellationToken);
        if (analysis is null)
        {
            throw new ApiException("Resume analysis not found.", StatusCodes.Status404NotFound, "ANALYSIS_NOT_FOUND");
        }

        if (analysis.ProfileId != ownedProfileId.Value)
        {
            throw new ApiException(
                "You are not authorized to access this resume analysis.",
                StatusCodes.Status403Forbidden,
                "FORBIDDEN");
        }

        return analysis;
    }

    private static ResumeContentDto NormalizeResumeContent(ResumeContentDto? content)
    {
        var src = content ?? new ResumeContentDto();
        var p = src.Personal ?? new PersonalDetailsDto();
        return new ResumeContentDto
        {
            Personal = new PersonalDetailsDto
            {
                FullName = p.FullName?.Trim() ?? string.Empty,
                Headline = p.Headline?.Trim() ?? string.Empty,
                Email = p.Email?.Trim() ?? string.Empty,
                Phone = p.Phone?.Trim() ?? string.Empty,
                Location = p.Location?.Trim() ?? string.Empty,
                Linkedin = p.Linkedin?.Trim() ?? string.Empty,
                Github = p.Github?.Trim() ?? string.Empty,
                Portfolio = p.Portfolio?.Trim() ?? string.Empty
            },
            Summary = src.Summary?.Trim() ?? string.Empty,
            Education = src.Education ?? [],
            Skills = StudentInputValidator.NormalizeStringList(src.Skills),
            Projects = src.Projects ?? [],
            Experience = src.Experience ?? [],
            Certifications = src.Certifications ?? []
        };
    }

    private static ResumeDataDto ToResumeDto(Resume entity)
    {
        ResumeContentDto content;
        try
        {
            content = JsonSerializer.Deserialize<ResumeContentDto>(entity.Content, SnakeCaseJson) ?? new ResumeContentDto();
        }
        catch (JsonException)
        {
            content = new ResumeContentDto();
        }

        return new ResumeDataDto(
            Id: entity.Id.ToString(),
            ProfileId: entity.ProfileId.ToString(),
            Title: string.IsNullOrWhiteSpace(entity.Title) ? "Untitled Resume" : entity.Title,
            Template: string.IsNullOrWhiteSpace(entity.Template) ? "classic" : entity.Template,
            Content: content,
            SourceType: string.IsNullOrWhiteSpace(entity.SourceType) ? "builder" : entity.SourceType,
            StoragePath: entity.StoragePath,
            FileName: entity.FileName,
            CreatedAt: entity.CreatedAt.ToUniversalTime().ToString("O"),
            UpdatedAt: entity.UpdatedAt.ToUniversalTime().ToString("O"));
    }

    private static SavedAnalysisDataDto ToAnalysisDto(ResumeAnalysis entity)
    {
        ExtractedResumeDataDto extracted;
        try
        {
            extracted = JsonSerializer.Deserialize<ExtractedResumeDataDto>(entity.ExtractedData, SnakeCaseJson)
                ?? new ExtractedResumeDataDto(new ExtractedContactDto(null, null, null, null, null, null), [], [], [], [], [], 0, 0, string.Empty);
        }
        catch (JsonException)
        {
            extracted = new ExtractedResumeDataDto(new ExtractedContactDto(null, null, null, null, null, null), [], [], [], [], [], 0, 0, string.Empty);
        }

        CareerMatchResultDto? careerMatch = null;
        if (!string.IsNullOrWhiteSpace(entity.CareerMatch))
        {
            try
            {
                careerMatch = JsonSerializer.Deserialize<CareerMatchResultDto>(entity.CareerMatch, SnakeCaseJson);
            }
            catch (JsonException)
            {
                careerMatch = null;
            }
        }

        return new SavedAnalysisDataDto(
            Id: entity.Id.ToString(),
            ProfileId: entity.ProfileId.ToString(),
            ResumeId: entity.ResumeId?.ToString(),
            FileName: string.IsNullOrWhiteSpace(entity.FileName) ? "resume.pdf" : entity.FileName,
            StoragePath: entity.StoragePath,
            ExtractedData: extracted,
            MissingSections: entity.MissingSections ?? [],
            UnclearItems: entity.UnclearItems ?? [],
            Suggestions: entity.Suggestions ?? [],
            TargetRole: entity.TargetRole,
            CareerMatch: careerMatch,
            AiFeedbackStatus: string.IsNullOrWhiteSpace(entity.AiFeedbackStatus) ? "unconfigured" : entity.AiFeedbackStatus,
            GeminiAnalysis: null,
            CreatedAt: entity.CreatedAt.ToUniversalTime().ToString("O"));
    }
}
