using CareerMind.Api.DTOs;
using CareerMind.Api.Interfaces;
using CareerMind.Api.Middleware;
using CareerMind.Api.Models;
using CareerMind.Api.Validators;

namespace CareerMind.Api.Services;

public sealed class ProfileService(
    IProfileRepository profileRepository,
    ICurrentUserService currentUser) : IProfileService
{
    public async Task<StudentProfileDataDto?> GetMyProfileAsync(CancellationToken cancellationToken = default)
    {
        var userId = RequireUserId();
        var profile = await profileRepository.GetByUserIdAsync(userId, trackChanges: false, cancellationToken);
        if (profile is null)
        {
            return null;
        }

        var technicalSkills = await profileRepository.GetTechnicalSkillNamesAsync(profile.Id, cancellationToken);
        return ToDto(profile, technicalSkills);
    }

    public async Task<StudentProfileDataDto> GetProfileByIdAsync(Guid profileId, CancellationToken cancellationToken = default)
    {
        var userId = RequireUserId();
        var profile = await GetOwnedProfileOrThrowAsync(userId, profileId, trackChanges: false, cancellationToken);
        var technicalSkills = await profileRepository.GetTechnicalSkillNamesAsync(profile.Id, cancellationToken);
        return ToDto(profile, technicalSkills);
    }

    public async Task<StudentProfileDataDto> CreateMyProfileAsync(
        StudentProfileCreateDto payload,
        CancellationToken cancellationToken = default)
    {
        var userId = RequireUserId();
        var fullName = StudentInputValidator.CleanOptionalText(payload.FullName, "full_name", 120)
            ?? currentUser.FullName
            ?? "CareerMind Student";
        var course = StudentInputValidator.CleanRequiredText(payload.Course, "course", 1, 120);
        var specialization = StudentInputValidator.CleanRequiredText(payload.Specialization, "specialization", 1, 120);
        var graduationYear = StudentInputValidator.ValidateGraduationYear(payload.GraduationYear);
        var targetRole = StudentInputValidator.CleanRequiredText(payload.TargetRole, "target_role", 1, 120);
        var interests = StudentInputValidator.NormalizeStringList(payload.Interests);
        var desiredTechnicalSkills = payload.TechnicalSkills is not null
            ? StudentInputValidator.NormalizeStringList(payload.TechnicalSkills)
            : null;

        var existing = await profileRepository.GetByUserIdAsync(userId, trackChanges: false, cancellationToken);
        if (existing is not null)
        {
            throw new ApiException(
                "Student profile already exists. Use update instead.",
                StatusCodes.Status409Conflict,
                "PROFILE_ALREADY_EXISTS");
        }

        var entity = new StudentProfile
        {
            UserId = userId,
            FullName = fullName,
            Course = course,
            Specialization = specialization,
            GraduationYear = graduationYear,
            TargetRole = targetRole,
            Interests = interests,
            CreatedAt = DateTime.UtcNow
        };

        var created = await profileRepository.CreateAsync(entity, cancellationToken);

        List<string> technicalSkills;
        if (desiredTechnicalSkills is not null)
        {
            await profileRepository.SyncTechnicalSkillsAsync(created.Id, desiredTechnicalSkills, cancellationToken);
            technicalSkills = desiredTechnicalSkills;
        }
        else
        {
            technicalSkills = await profileRepository.GetTechnicalSkillNamesAsync(created.Id, cancellationToken);
        }

        return ToDto(created, technicalSkills);
    }

    public async Task<StudentProfileDataDto> UpdateMyProfileAsync(
        StudentProfileUpdateDto payload,
        Guid? profileId = null,
        CancellationToken cancellationToken = default)
    {
        var userId = RequireUserId();

        var hasProfileFieldUpdate =
            payload.FullName is not null ||
            payload.Course is not null ||
            payload.Specialization is not null ||
            payload.GraduationYear.HasValue ||
            payload.TargetRole is not null ||
            payload.Interests is not null;

        var hasSkillsUpdate = payload.TechnicalSkills is not null;

        if (!hasProfileFieldUpdate && !hasSkillsUpdate)
        {
            throw new ApiException(
                "No fields provided for update.",
                StatusCodes.Status400BadRequest,
                "NO_UPDATE_FIELDS");
        }

        StudentProfile? existing;
        if (profileId.HasValue)
        {
            existing = await GetOwnedProfileOrThrowAsync(userId, profileId.Value, trackChanges: true, cancellationToken);
        }
        else
        {
            existing = await profileRepository.GetByUserIdAsync(userId, trackChanges: true, cancellationToken);
            if (existing is null)
            {
                throw new ApiException(
                    "Student profile not found.",
                    StatusCodes.Status404NotFound,
                    "PROFILE_NOT_FOUND");
            }
        }

        if (payload.FullName is not null)
        {
            var cleaned = StudentInputValidator.CleanOptionalText(payload.FullName, "full_name", 120);
            if (cleaned is not null)
            {
                existing.FullName = cleaned;
            }
        }

        if (payload.Course is not null)
        {
            existing.Course = StudentInputValidator.CleanRequiredText(payload.Course, "course", 1, 120);
        }

        if (payload.Specialization is not null)
        {
            existing.Specialization = StudentInputValidator.CleanRequiredText(payload.Specialization, "specialization", 1, 120);
        }

        if (payload.GraduationYear.HasValue)
        {
            existing.GraduationYear = StudentInputValidator.ValidateGraduationYear(payload.GraduationYear.Value);
        }

        if (payload.TargetRole is not null)
        {
            existing.TargetRole = StudentInputValidator.CleanRequiredText(payload.TargetRole, "target_role", 1, 120);
        }

        if (payload.Interests is not null)
        {
            existing.Interests = StudentInputValidator.NormalizeStringList(payload.Interests);
        }

        if (hasProfileFieldUpdate)
        {
            await profileRepository.SaveAsync(existing, cancellationToken);
        }

        List<string> technicalSkills;
        if (hasSkillsUpdate)
        {
            technicalSkills = StudentInputValidator.NormalizeStringList(payload.TechnicalSkills);
            await profileRepository.SyncTechnicalSkillsAsync(existing.Id, technicalSkills, cancellationToken);
        }
        else
        {
            technicalSkills = await profileRepository.GetTechnicalSkillNamesAsync(existing.Id, cancellationToken);
        }

        return ToDto(existing, technicalSkills);
    }

    public async Task<string> DeleteProfileByIdAsync(Guid profileId, CancellationToken cancellationToken = default)
    {
        var userId = RequireUserId();
        var existing = await GetOwnedProfileOrThrowAsync(userId, profileId, trackChanges: true, cancellationToken);
        await profileRepository.DeleteAsync(existing, cancellationToken);
        return existing.Id.ToString();
    }

    private Guid RequireUserId() =>
        currentUser.UserId ?? throw new ApiException(
            "Authentication required. Missing or invalid Bearer access token.",
            StatusCodes.Status401Unauthorized,
            "UNAUTHORIZED");

    private async Task<StudentProfile> GetOwnedProfileOrThrowAsync(
        Guid userId,
        Guid profileId,
        bool trackChanges,
        CancellationToken cancellationToken)
    {
        var profile = await profileRepository.GetByIdAsync(profileId, trackChanges, cancellationToken);
        if (profile is null)
        {
            throw new ApiException(
                "Student profile not found.",
                StatusCodes.Status404NotFound,
                "PROFILE_NOT_FOUND");
        }

        if (profile.UserId != userId)
        {
            throw new ApiException(
                "You are not authorized to access this profile.",
                StatusCodes.Status403Forbidden,
                "FORBIDDEN");
        }

        return profile;
    }

    private static StudentProfileDataDto ToDto(StudentProfile entity, List<string> technicalSkills) => new(
        Id: entity.Id.ToString(),
        UserId: entity.UserId?.ToString() ?? string.Empty,
        FullName: entity.FullName,
        Course: entity.Course,
        Specialization: entity.Specialization,
        GraduationYear: entity.GraduationYear,
        TargetRole: entity.TargetRole,
        Interests: entity.Interests ?? [],
        TechnicalSkills: technicalSkills,
        CreatedAt: entity.CreatedAt?.ToUniversalTime().ToString("O"));
}
