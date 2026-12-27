using System.Text.Json;
using CareerMind.Api.DTOs;
using CareerMind.Api.Models;

namespace CareerMind.Api.Interfaces;

public sealed record StudentEligibilityContext(
    Guid ProfileId,
    string FullName,
    string? Course,
    string? Specialization,
    int? GraduationYear,
    int ProfileCompletionPct,
    HashSet<string> SkillsLower,
    int SkillsCount,
    bool HasResume);

public sealed record AdminPlacementOverviewSnapshot(
    List<StudentProfile> Profiles,
    List<StudentSkill> Skills,
    List<StudentApplication> Applications,
    HashSet<Guid> ProfileIdsWithResume);

public interface IPlacementRepository
{
    // Student & Shared Eligibility Context
    Task<StudentEligibilityContext?> GetStudentEligibilityContextByUserIdAsync(Guid userId, CancellationToken cancellationToken = default);
    Task<Dictionary<Guid, StudentEligibilityContext>> GetAllStudentEligibilityContextsAsync(CancellationToken cancellationToken = default);

    // Companies
    Task<List<PlacementCompany>> GetAllCompaniesAsync(CancellationToken cancellationToken = default);
    Task<PlacementCompany?> GetCompanyByIdAsync(Guid companyId, bool trackChanges = false, CancellationToken cancellationToken = default);
    Task<PlacementCompany> CreateCompanyAsync(PlacementCompany company, CancellationToken cancellationToken = default);
    Task<PlacementCompany> SaveCompanyAsync(PlacementCompany company, CancellationToken cancellationToken = default);

    // Drives
    Task<List<PlacementDrive>> GetDrivesAsync(string? statusFilter = null, Guid? companyId = null, CancellationToken cancellationToken = default);
    Task<PlacementDrive?> GetDriveByIdAsync(Guid driveId, bool trackChanges = false, CancellationToken cancellationToken = default);
    Task<PlacementDrive> CreateDriveAsync(PlacementDrive drive, CancellationToken cancellationToken = default);
    Task<PlacementDrive> SaveDriveAsync(PlacementDrive drive, CancellationToken cancellationToken = default);

    // Drive Applications & Status History
    Task<List<PlacementDriveApplication>> GetAllDriveApplicationsAsync(CancellationToken cancellationToken = default);
    Task<List<PlacementDriveApplication>> GetDriveApplicationsByDriveIdAsync(Guid driveId, CancellationToken cancellationToken = default);
    Task<List<PlacementDriveApplication>> GetDriveApplicationsByProfileIdAsync(Guid profileId, CancellationToken cancellationToken = default);
    Task<PlacementDriveApplication?> GetDriveApplicationByIdAsync(Guid applicationId, bool trackChanges = false, CancellationToken cancellationToken = default);
    Task<PlacementDriveApplication?> GetDriveApplicationByDriveAndProfileAsync(Guid driveId, Guid profileId, CancellationToken cancellationToken = default);
    Task<PlacementDriveApplication> CreateDriveApplicationWithHistoryAsync(
        PlacementDriveApplication application,
        PlacementApplicationStatusHistory initialHistory,
        CancellationToken cancellationToken = default);
    Task<PlacementDriveApplication> SaveDriveApplicationWithHistoryAsync(
        PlacementDriveApplication application,
        PlacementApplicationStatusHistory? newHistory,
        CancellationToken cancellationToken = default);
    Task<List<PlacementApplicationStatusHistory>> GetStatusHistoryByApplicationIdsAsync(
        IEnumerable<Guid> applicationIds,
        CancellationToken cancellationToken = default);

    // Institutional Overview (GET /api/admin/placements)
    Task<AdminPlacementOverviewSnapshot> GetAdminPlacementOverviewSnapshotAsync(CancellationToken cancellationToken = default);
}

public interface IStudentPlacementService
{
    Task<List<StudentPlacementDriveItemDto>> ListOpenDrivesAsync(CancellationToken cancellationToken = default);
    Task<StudentPlacementDriveItemDto> GetDriveDetailAsync(Guid driveId, CancellationToken cancellationToken = default);
    Task<StudentPlacementApplicationItemDto> ApplyToDriveAsync(Guid driveId, CancellationToken cancellationToken = default);
    Task<List<StudentPlacementApplicationItemDto>> ListMyApplicationsAsync(CancellationToken cancellationToken = default);
}

public interface IAdminPlacementService
{
    Task<PlacementSummaryDataDto> GetSummaryAsync(CancellationToken cancellationToken = default);
    Task<List<CompanyItemDto>> ListCompaniesAsync(CancellationToken cancellationToken = default);
    Task<CompanyItemDto> CreateCompanyAsync(CompanyCreateDto payload, CancellationToken cancellationToken = default);
    Task<CompanyItemDto> UpdateCompanyAsync(Guid companyId, JsonElement rawPatchBody, CancellationToken cancellationToken = default);
    Task<List<PlacementDriveItemDto>> ListDrivesAsync(string? statusFilter = null, Guid? companyId = null, CancellationToken cancellationToken = default);
    Task<PlacementDriveItemDto> CreateDriveAsync(PlacementDriveCreateDto payload, CancellationToken cancellationToken = default);
    Task<PlacementDriveItemDto> UpdateDriveAsync(Guid driveId, JsonElement rawPatchBody, CancellationToken cancellationToken = default);
    Task<PlacementDriveItemDto> UpdateDriveStatusAsync(Guid driveId, PlacementDriveStatusUpdateDto payload, CancellationToken cancellationToken = default);
    Task<List<DriveApplicationItemDto>> ListDriveApplicationsAsync(Guid driveId, CancellationToken cancellationToken = default);
    Task<DriveApplicationItemDto> CreateDriveApplicationAsync(Guid driveId, DriveApplicationCreateDto payload, CancellationToken cancellationToken = default);
    Task<DriveApplicationItemDto> UpdateDriveApplicationStatusAsync(Guid applicationId, DriveApplicationStatusUpdateDto payload, CancellationToken cancellationToken = default);
    Task<List<DriveEligibilityStudentItemDto>> ListDriveEligibilityAsync(Guid driveId, CancellationToken cancellationToken = default);
    Task<AdminPlacementsDataDto> GetAdminPlacementsOverviewAsync(CancellationToken cancellationToken = default);
}
