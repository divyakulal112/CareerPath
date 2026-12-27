using System.Text.Json;
using CareerMind.Api.DTOs;
using CareerMind.Api.Interfaces;
using CareerMind.Api.Middleware;
using CareerMind.Api.Models;
using CareerMind.Api.Validators;

namespace CareerMind.Api.Services;

public sealed class ApplicationService(
    IApplicationRepository applicationRepository,
    IProfileRepository profileRepository,
    ICurrentUserService currentUser) : IApplicationService
{
    public async Task<List<ApplicationDataDto>> ListMyApplicationsAsync(
        string? statusFilter = null,
        CancellationToken cancellationToken = default)
    {
        var userId = RequireUserId();
        string? validatedStatus = null;
        if (!string.IsNullOrWhiteSpace(statusFilter))
        {
            validatedStatus = StudentInputValidator.ValidateAllowedValue(
                statusFilter,
                StudentInputValidator.ApplicationStatuses,
                "status");
        }

        var ownedProfileId = await profileRepository.GetProfileIdByUserIdAsync(userId, cancellationToken);
        if (!ownedProfileId.HasValue)
        {
            return [];
        }

        var apps = await applicationRepository.GetByProfileIdAsync(ownedProfileId.Value, validatedStatus, cancellationToken);
        return apps.Select(ToDto).ToList();
    }

    public async Task<ApplicationDataDto> CreateMyApplicationAsync(
        ApplicationCreateDto payload,
        CancellationToken cancellationToken = default)
    {
        var userId = RequireUserId();
        var title = StudentInputValidator.CleanRequiredText(payload.Title, "title", 2, 200);
        var source = string.IsNullOrWhiteSpace(payload.Source)
            ? "Manual"
            : StudentInputValidator.CleanRequiredText(payload.Source, "source", 1, 80);
        var externalId = StudentInputValidator.CleanOptionalText(payload.ExternalOpportunityId, "external_opportunity_id", 160);
        var sourceUrl = StudentInputValidator.ValidateOptionalHttpUrl(payload.SourceUrl, "source_url", 500);
        var company = StudentInputValidator.CleanOptionalText(payload.Company, "company", 160);
        var location = StudentInputValidator.CleanOptionalText(payload.Location, "location", 160);
        var opportunityType = StudentInputValidator.CleanOptionalText(payload.OpportunityType, "opportunity_type", 80);
        var workMode = StudentInputValidator.CleanOptionalText(payload.WorkMode, "work_mode", 80);
        var skills = StudentInputValidator.NormalizeStringList(payload.Skills);
        var status = string.IsNullOrWhiteSpace(payload.Status)
            ? "Saved"
            : StudentInputValidator.ValidateAllowedValue(payload.Status, StudentInputValidator.ApplicationStatuses, "status");
        var appliedDate = StudentInputValidator.ParseOptionalIsoDate(payload.AppliedDate, "applied_date");
        var deadlineDate = StudentInputValidator.ParseOptionalIsoDate(payload.DeadlineDate, "deadline_date");
        var notes = StudentInputValidator.CleanOptionalText(payload.Notes, "notes", 2000);

        var ownedProfileId = await profileRepository.GetProfileIdByUserIdAsync(userId, cancellationToken);
        if (!ownedProfileId.HasValue)
        {
            throw new ApiException(
                "Please complete and save your Student Profile before tracking applications.",
                StatusCodes.Status400BadRequest,
                "PROFILE_REQUIRED");
        }

        if (externalId is not null)
        {
            var duplicate = await applicationRepository.ExistsExternalOpportunityAsync(
                ownedProfileId.Value,
                source,
                externalId,
                cancellationToken);

            if (duplicate)
            {
                throw new ApiException(
                    "This opportunity is already saved in your Application Tracker.",
                    StatusCodes.Status409Conflict,
                    "DUPLICATE_APPLICATION");
            }
        }

        var now = DateTime.UtcNow;
        var entity = new StudentApplication
        {
            ProfileId = ownedProfileId.Value,
            ExternalOpportunityId = externalId,
            Source = source,
            SourceUrl = sourceUrl,
            Title = title,
            Company = company,
            Location = location,
            OpportunityType = opportunityType,
            WorkMode = workMode,
            Skills = skills,
            Status = status,
            AppliedDate = appliedDate,
            DeadlineDate = deadlineDate,
            Notes = notes,
            CreatedAt = now,
            UpdatedAt = now
        };

        var created = await applicationRepository.CreateAsync(entity, cancellationToken);
        return ToDto(created);
    }

    public async Task<ApplicationDataDto> UpdateMyApplicationAsync(
        Guid applicationId,
        JsonElement rawPatchBody,
        CancellationToken cancellationToken = default)
    {
        var userId = RequireUserId();
        if (rawPatchBody.ValueKind != JsonValueKind.Object)
        {
            throw StudentInputValidator.ValidationError("Request body must be a JSON object.");
        }

        var existing = await GetOwnedApplicationOrThrowAsync(userId, applicationId, trackChanges: true, cancellationToken);

        if (rawPatchBody.TryGetProperty("source", out var sourceEl) && sourceEl.ValueKind != JsonValueKind.Null)
        {
            existing.Source = StudentInputValidator.CleanRequiredText(sourceEl.GetString(), "source", 1, 80);
        }

        if (rawPatchBody.TryGetProperty("source_url", out var sourceUrlEl))
        {
            existing.SourceUrl = sourceUrlEl.ValueKind == JsonValueKind.Null
                ? null
                : StudentInputValidator.ValidateOptionalHttpUrl(sourceUrlEl.GetString(), "source_url", 500);
        }

        if (rawPatchBody.TryGetProperty("title", out var titleEl) && titleEl.ValueKind != JsonValueKind.Null)
        {
            existing.Title = StudentInputValidator.CleanRequiredText(titleEl.GetString(), "title", 2, 200);
        }

        if (rawPatchBody.TryGetProperty("company", out var companyEl))
        {
            existing.Company = companyEl.ValueKind == JsonValueKind.Null
                ? null
                : StudentInputValidator.CleanOptionalText(companyEl.GetString(), "company", 160);
        }

        if (rawPatchBody.TryGetProperty("location", out var locationEl))
        {
            existing.Location = locationEl.ValueKind == JsonValueKind.Null
                ? null
                : StudentInputValidator.CleanOptionalText(locationEl.GetString(), "location", 160);
        }

        if (rawPatchBody.TryGetProperty("opportunity_type", out var oppTypeEl))
        {
            existing.OpportunityType = oppTypeEl.ValueKind == JsonValueKind.Null
                ? null
                : StudentInputValidator.CleanOptionalText(oppTypeEl.GetString(), "opportunity_type", 80);
        }

        if (rawPatchBody.TryGetProperty("work_mode", out var workModeEl))
        {
            existing.WorkMode = workModeEl.ValueKind == JsonValueKind.Null
                ? null
                : StudentInputValidator.CleanOptionalText(workModeEl.GetString(), "work_mode", 80);
        }

        if (rawPatchBody.TryGetProperty("skills", out var skillsEl) && skillsEl.ValueKind != JsonValueKind.Null)
        {
            if (skillsEl.ValueKind != JsonValueKind.Array)
            {
                throw StudentInputValidator.ValidationError("skills must be an array of strings.");
            }

            var rawSkills = skillsEl.EnumerateArray()
                .Where(e => e.ValueKind == JsonValueKind.String)
                .Select(e => e.GetString()!);
            existing.Skills = StudentInputValidator.NormalizeStringList(rawSkills);
        }

        if (rawPatchBody.TryGetProperty("status", out var statusEl) && statusEl.ValueKind != JsonValueKind.Null)
        {
            existing.Status = StudentInputValidator.ValidateAllowedValue(
                statusEl.GetString(),
                StudentInputValidator.ApplicationStatuses,
                "status");
        }

        if (rawPatchBody.TryGetProperty("applied_date", out var appliedDateEl))
        {
            existing.AppliedDate = appliedDateEl.ValueKind == JsonValueKind.Null
                ? null
                : StudentInputValidator.ParseOptionalIsoDate(appliedDateEl.GetString(), "applied_date");
        }

        if (rawPatchBody.TryGetProperty("deadline_date", out var deadlineDateEl))
        {
            existing.DeadlineDate = deadlineDateEl.ValueKind == JsonValueKind.Null
                ? null
                : StudentInputValidator.ParseOptionalIsoDate(deadlineDateEl.GetString(), "deadline_date");
        }

        if (rawPatchBody.TryGetProperty("notes", out var notesEl))
        {
            existing.Notes = notesEl.ValueKind == JsonValueKind.Null
                ? null
                : StudentInputValidator.CleanOptionalText(notesEl.GetString(), "notes", 2000);
        }

        existing.UpdatedAt = DateTime.UtcNow;

        var saved = await applicationRepository.SaveAsync(existing, cancellationToken);
        return ToDto(saved);
    }

    public async Task<string> DeleteMyApplicationAsync(Guid applicationId, CancellationToken cancellationToken = default)
    {
        var userId = RequireUserId();
        var existing = await GetOwnedApplicationOrThrowAsync(userId, applicationId, trackChanges: true, cancellationToken);
        await applicationRepository.DeleteAsync(existing, cancellationToken);
        return existing.Id.ToString();
    }

    private Guid RequireUserId() =>
        currentUser.UserId ?? throw new ApiException(
            "Authentication required. Missing or invalid Bearer access token.",
            StatusCodes.Status401Unauthorized,
            "UNAUTHORIZED");

    private async Task<StudentApplication> GetOwnedApplicationOrThrowAsync(
        Guid userId,
        Guid applicationId,
        bool trackChanges,
        CancellationToken cancellationToken)
    {
        var ownedProfileId = await profileRepository.GetProfileIdByUserIdAsync(userId, cancellationToken);
        if (!ownedProfileId.HasValue)
        {
            throw new ApiException(
                "Application not found.",
                StatusCodes.Status404NotFound,
                "APPLICATION_NOT_FOUND");
        }

        var app = await applicationRepository.GetOwnedByIdAsync(applicationId, ownedProfileId.Value, trackChanges, cancellationToken);
        if (app is null)
        {
            throw new ApiException(
                "Application not found.",
                StatusCodes.Status404NotFound,
                "APPLICATION_NOT_FOUND");
        }

        return app;
    }

    private static ApplicationDataDto ToDto(StudentApplication entity) => new(
        Id: entity.Id.ToString(),
        ProfileId: entity.ProfileId.ToString(),
        ExternalOpportunityId: entity.ExternalOpportunityId,
        Source: entity.Source,
        SourceUrl: entity.SourceUrl,
        Title: entity.Title,
        Company: entity.Company,
        Location: entity.Location,
        OpportunityType: entity.OpportunityType,
        WorkMode: entity.WorkMode,
        Skills: entity.Skills ?? [],
        Status: entity.Status,
        AppliedDate: entity.AppliedDate?.ToString("yyyy-MM-dd"),
        DeadlineDate: entity.DeadlineDate?.ToString("yyyy-MM-dd"),
        Notes: entity.Notes,
        CreatedAt: entity.CreatedAt.ToUniversalTime().ToString("O"),
        UpdatedAt: entity.UpdatedAt.ToUniversalTime().ToString("O"));
}
