using CareerMind.Api.DTOs;
using CareerMind.Api.Interfaces;
using CareerMind.Api.Middleware;
using CareerMind.Api.Models;
using CareerMind.Api.Validators;

namespace CareerMind.Api.Services;

public sealed class SkillService(
    ISkillRepository skillRepository,
    IProfileRepository profileRepository,
    ICurrentUserService currentUser) : ISkillService
{
    public async Task<List<SkillDataDto>> ListMySkillsAsync(
        Guid? requestedProfileId = null,
        CancellationToken cancellationToken = default)
    {
        var userId = RequireUserId();
        var ownedProfileId = await profileRepository.GetProfileIdByUserIdAsync(userId, cancellationToken);

        if (requestedProfileId.HasValue)
        {
            if (!ownedProfileId.HasValue || requestedProfileId.Value != ownedProfileId.Value)
            {
                throw new ApiException(
                    "You are not authorized to access skills for this profile.",
                    StatusCodes.Status403Forbidden,
                    "FORBIDDEN");
            }
        }

        if (!ownedProfileId.HasValue)
        {
            return [];
        }

        var skills = await skillRepository.GetByProfileIdAsync(ownedProfileId.Value, cancellationToken);
        return skills.Select(ToDto).ToList();
    }

    public async Task<SkillDataDto> CreateMySkillAsync(
        SkillCreateDto payload,
        CancellationToken cancellationToken = default)
    {
        var userId = RequireUserId();
        var skillName = StudentInputValidator.CleanRequiredText(payload.SkillName, "skill_name", 2, 120);
        var category = StudentInputValidator.ValidateAllowedValue(payload.Category, StudentInputValidator.SkillCategories, "category");
        var proficiency = StudentInputValidator.ValidateAllowedValue(payload.Proficiency, StudentInputValidator.SkillProficiencies, "proficiency");
        var description = StudentInputValidator.CleanOptionalText(payload.Description, "description", 240);

        var ownedProfileId = await profileRepository.GetProfileIdByUserIdAsync(userId, cancellationToken);
        if (!ownedProfileId.HasValue)
        {
            throw new ApiException(
                "Please create your Student Profile first before adding skills.",
                StatusCodes.Status400BadRequest,
                "PROFILE_REQUIRED");
        }

        var duplicate = await skillRepository.ExistsDuplicateNameAsync(
            ownedProfileId.Value,
            skillName,
            excludeSkillId: null,
            cancellationToken);

        if (duplicate)
        {
            throw new ApiException(
                "This skill is already in your inventory.",
                StatusCodes.Status409Conflict,
                "DUPLICATE_SKILL");
        }

        var entity = new StudentSkill
        {
            ProfileId = ownedProfileId.Value,
            SkillName = skillName,
            Category = category,
            Proficiency = proficiency,
            Description = description,
            CreatedAt = DateTime.UtcNow
        };

        var created = await skillRepository.CreateAsync(entity, cancellationToken);
        return ToDto(created);
    }

    public async Task<SkillDataDto> UpdateMySkillAsync(
        Guid skillId,
        SkillUpdateDto payload,
        CancellationToken cancellationToken = default)
    {
        var userId = RequireUserId();
        if (payload.SkillName is null &&
            payload.Category is null &&
            payload.Proficiency is null &&
            payload.Description is null)
        {
            throw new ApiException(
                "No fields provided for update.",
                StatusCodes.Status400BadRequest,
                "NO_UPDATE_FIELDS");
        }

        var existing = await GetOwnedSkillOrThrowAsync(userId, skillId, trackChanges: true, cancellationToken);
        var ownedProfileId = existing.ProfileId!.Value;

        if (payload.SkillName is not null)
        {
            var cleanedName = StudentInputValidator.CleanRequiredText(payload.SkillName, "skill_name", 2, 120);
            var duplicate = await skillRepository.ExistsDuplicateNameAsync(
                ownedProfileId,
                cleanedName,
                excludeSkillId: skillId,
                cancellationToken);

            if (duplicate)
            {
                throw new ApiException(
                    "Another skill with this name already exists.",
                    StatusCodes.Status409Conflict,
                    "DUPLICATE_SKILL");
            }

            existing.SkillName = cleanedName;
        }

        if (payload.Category is not null)
        {
            existing.Category = StudentInputValidator.ValidateAllowedValue(payload.Category, StudentInputValidator.SkillCategories, "category");
        }

        if (payload.Proficiency is not null)
        {
            existing.Proficiency = StudentInputValidator.ValidateAllowedValue(payload.Proficiency, StudentInputValidator.SkillProficiencies, "proficiency");
        }

        if (payload.Description is not null)
        {
            existing.Description = StudentInputValidator.CleanOptionalText(payload.Description, "description", 240);
        }

        var saved = await skillRepository.SaveAsync(existing, cancellationToken);
        return ToDto(saved);
    }

    public async Task<string> DeleteMySkillAsync(Guid skillId, CancellationToken cancellationToken = default)
    {
        var userId = RequireUserId();
        var existing = await GetOwnedSkillOrThrowAsync(userId, skillId, trackChanges: true, cancellationToken);
        await skillRepository.DeleteAsync(existing, cancellationToken);
        return existing.Id.ToString();
    }

    private Guid RequireUserId() =>
        currentUser.UserId ?? throw new ApiException(
            "Authentication required. Missing or invalid Bearer access token.",
            StatusCodes.Status401Unauthorized,
            "UNAUTHORIZED");

    private async Task<StudentSkill> GetOwnedSkillOrThrowAsync(
        Guid userId,
        Guid skillId,
        bool trackChanges,
        CancellationToken cancellationToken)
    {
        var ownedProfileId = await profileRepository.GetProfileIdByUserIdAsync(userId, cancellationToken);
        if (!ownedProfileId.HasValue)
        {
            throw new ApiException(
                "You are not authorized to access this skill.",
                StatusCodes.Status403Forbidden,
                "FORBIDDEN");
        }

        var skill = await skillRepository.GetByIdAsync(skillId, trackChanges, cancellationToken);
        if (skill is null)
        {
            throw new ApiException(
                "Skill not found.",
                StatusCodes.Status404NotFound,
                "SKILL_NOT_FOUND");
        }

        if (skill.ProfileId != ownedProfileId.Value)
        {
            throw new ApiException(
                "You are not authorized to modify this skill.",
                StatusCodes.Status403Forbidden,
                "FORBIDDEN");
        }

        return skill;
    }

    private static SkillDataDto ToDto(StudentSkill entity) => new(
        Id: entity.Id.ToString(),
        ProfileId: entity.ProfileId?.ToString() ?? string.Empty,
        SkillName: entity.SkillName,
        Category: entity.Category,
        Proficiency: entity.Proficiency,
        Description: entity.Description,
        CreatedAt: entity.CreatedAt?.ToUniversalTime().ToString("O"));
}
