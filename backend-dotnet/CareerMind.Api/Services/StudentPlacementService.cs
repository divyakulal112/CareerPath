using CareerMind.Api.DTOs;
using CareerMind.Api.Interfaces;
using CareerMind.Api.Middleware;
using CareerMind.Api.Models;

namespace CareerMind.Api.Services;

public sealed class StudentPlacementService(
    IPlacementRepository placementRepository,
    ICurrentUserService currentUser) : IStudentPlacementService
{
    public async Task<List<StudentPlacementDriveItemDto>> ListOpenDrivesAsync(
        CancellationToken cancellationToken = default)
    {
        var userId = RequireUserId();
        var student = await placementRepository.GetStudentEligibilityContextByUserIdAsync(userId, cancellationToken);
        var openDrives = await placementRepository.GetDrivesAsync(statusFilter: "Open", companyId: null, cancellationToken);
        if (openDrives.Count == 0)
        {
            return [];
        }

        var appsByDrive = new Dictionary<Guid, PlacementDriveApplication>();
        if (student is not null)
        {
            var myApps = await placementRepository.GetDriveApplicationsByProfileIdAsync(student.ProfileId, cancellationToken);
            foreach (var app in myApps)
            {
                appsByDrive[app.DriveId] = app;
            }
        }

        return openDrives
            .Select(drive => ToStudentDriveDto(drive, student, appsByDrive.GetValueOrDefault(drive.Id)))
            .ToList();
    }

    public async Task<StudentPlacementDriveItemDto> GetDriveDetailAsync(
        Guid driveId,
        CancellationToken cancellationToken = default)
    {
        var userId = RequireUserId();
        var drive = await placementRepository.GetDriveByIdAsync(driveId, trackChanges: false, cancellationToken)
            ?? throw new ApiException("Placement drive not found.", StatusCodes.Status404NotFound, "DRIVE_NOT_FOUND");

        var student = await placementRepository.GetStudentEligibilityContextByUserIdAsync(userId, cancellationToken);
        PlacementDriveApplication? existingApp = null;
        if (student is not null)
        {
            existingApp = await placementRepository.GetDriveApplicationByDriveAndProfileAsync(
                driveId,
                student.ProfileId,
                cancellationToken);
        }

        return ToStudentDriveDto(drive, student, existingApp);
    }

    public async Task<StudentPlacementApplicationItemDto> ApplyToDriveAsync(
        Guid driveId,
        CancellationToken cancellationToken = default)
    {
        var userId = RequireUserId();
        var student = await placementRepository.GetStudentEligibilityContextByUserIdAsync(userId, cancellationToken)
            ?? throw new ApiException(
                "Please complete and save your Student Profile before applying.",
                StatusCodes.Status400BadRequest,
                "PROFILE_REQUIRED");

        var drive = await placementRepository.GetDriveByIdAsync(driveId, trackChanges: false, cancellationToken)
            ?? throw new ApiException("Placement drive not found.", StatusCodes.Status404NotFound, "DRIVE_NOT_FOUND");

        if (!string.Equals(drive.Status, "Open", StringComparison.Ordinal))
        {
            throw new ApiException(
                "This placement drive is no longer accepting applications.",
                StatusCodes.Status400BadRequest,
                "DRIVE_NOT_OPEN");
        }

        if (PlacementEligibilityEvaluator.IsDeadlinePassed(drive.ApplicationDeadline))
        {
            throw new ApiException(
                "The application deadline for this placement drive has passed.",
                StatusCodes.Status400BadRequest,
                "DEADLINE_PASSED");
        }

        var eligibility = PlacementEligibilityEvaluator.Evaluate(student, drive);
        if (!eligibility.IsEligible)
        {
            var reasons = string.Join("; ", eligibility.UnmetCriteria);
            throw new ApiException(
                $"You do not meet the eligibility criteria for this drive: {reasons}",
                StatusCodes.Status403Forbidden,
                "INELIGIBLE");
        }

        var existing = await placementRepository.GetDriveApplicationByDriveAndProfileAsync(
            driveId,
            student.ProfileId,
            cancellationToken);
        if (existing is not null)
        {
            throw new ApiException(
                "You have already applied to this placement drive.",
                StatusCodes.Status409Conflict,
                "ALREADY_APPLIED");
        }

        var now = DateTime.UtcNow;
        var appEntity = new PlacementDriveApplication
        {
            DriveId = driveId,
            ProfileId = student.ProfileId,
            Status = "Applied",
            Notes = null,
            AppliedAt = now,
            UpdatedAt = now
        };

        var historyEntity = new PlacementApplicationStatusHistory
        {
            FromStatus = null,
            ToStatus = "Applied",
            ChangedBy = userId,
            Note = "Applied via Student Portal",
            ChangedAt = now
        };

        var created = await placementRepository.CreateDriveApplicationWithHistoryAsync(
            appEntity,
            historyEntity,
            cancellationToken);

        return ToStudentApplicationDto(created, drive, [historyEntity]);
    }

    public async Task<List<StudentPlacementApplicationItemDto>> ListMyApplicationsAsync(
        CancellationToken cancellationToken = default)
    {
        var userId = RequireUserId();
        var student = await placementRepository.GetStudentEligibilityContextByUserIdAsync(userId, cancellationToken);
        if (student is null)
        {
            return [];
        }

        var myApps = await placementRepository.GetDriveApplicationsByProfileIdAsync(student.ProfileId, cancellationToken);
        if (myApps.Count == 0)
        {
            return [];
        }

        var historyRows = await placementRepository.GetStatusHistoryByApplicationIdsAsync(
            myApps.Select(a => a.Id),
            cancellationToken);
        var historyByApp = historyRows
            .GroupBy(h => h.ApplicationId)
            .ToDictionary(g => g.Key, g => g.OrderByDescending(h => h.ChangedAt).ToList());

        return myApps
            .Select(app => ToStudentApplicationDto(
                app,
                app.Drive,
                historyByApp.GetValueOrDefault(app.Id, [])))
            .ToList();
    }

    private Guid RequireUserId() =>
        currentUser.UserId ?? throw new ApiException(
            "Authentication required. Missing or invalid Bearer access token.",
            StatusCodes.Status401Unauthorized,
            "UNAUTHORIZED");

    private static StudentPlacementDriveItemDto ToStudentDriveDto(
        PlacementDrive drive,
        StudentEligibilityContext? student,
        PlacementDriveApplication? existingApp)
    {
        var company = drive.Company;
        var companyInfo = new StudentPlacementCompanyInfoDto(
            Id: drive.CompanyId.ToString(),
            Name: string.IsNullOrWhiteSpace(company?.Name) ? "Campus Partner" : company.Name,
            Description: company?.Description,
            Website: company?.Website,
            Location: company?.Location,
            Industry: company?.Industry);

        var eligibility = student is not null
            ? PlacementEligibilityEvaluator.Evaluate(student, drive)
            : new EligibilityResultDto(
                IsEligible: false,
                MatchedSkills: [],
                MissingSkills: drive.RequiredSkills ?? [],
                UnmetCriteria: ["Complete your Student Profile before applying to campus placement drives."]);

        return new StudentPlacementDriveItemDto(
            Id: drive.Id.ToString(),
            Company: companyInfo,
            JobTitle: drive.JobTitle,
            JobDescription: drive.JobDescription,
            Location: drive.Location,
            SalaryPackage: drive.SalaryPackage,
            EligibleCourses: drive.EligibleCourses ?? [],
            EligibleGraduationYears: drive.EligibleGraduationYears ?? [],
            MinProfileCompletionPct: drive.MinProfileCompletionPct,
            RequireResume: drive.RequireResume,
            RequiredSkills: drive.RequiredSkills ?? [],
            ApplicationDeadline: drive.ApplicationDeadline?.ToUniversalTime().ToString("O"),
            IsDeadlinePassed: PlacementEligibilityEvaluator.IsDeadlinePassed(drive.ApplicationDeadline),
            Status: drive.Status,
            CreatedAt: drive.CreatedAt.ToUniversalTime().ToString("O"),
            Eligibility: eligibility,
            AlreadyApplied: existingApp is not null,
            ApplicationId: existingApp?.Id.ToString(),
            ApplicationStatus: existingApp?.Status,
            AppliedAt: existingApp?.AppliedAt.ToUniversalTime().ToString("O"));
    }

    private static StudentPlacementApplicationItemDto ToStudentApplicationDto(
        PlacementDriveApplication app,
        PlacementDrive? drive,
        List<PlacementApplicationStatusHistory> history) => new(
            Id: app.Id.ToString(),
            DriveId: app.DriveId.ToString(),
            JobTitle: drive?.JobTitle ?? "Placement Drive",
            CompanyName: string.IsNullOrWhiteSpace(drive?.Company?.Name) ? "Campus Partner" : drive.Company.Name,
            CompanyIndustry: drive?.Company?.Industry,
            Location: drive?.Location,
            SalaryPackage: drive?.SalaryPackage,
            DriveStatus: drive?.Status ?? "Open",
            ApplicationDeadline: drive?.ApplicationDeadline?.ToUniversalTime().ToString("O"),
            Status: app.Status,
            AppliedAt: app.AppliedAt.ToUniversalTime().ToString("O"),
            UpdatedAt: app.UpdatedAt.ToUniversalTime().ToString("O"),
            StatusHistory: history.Select(h => new StatusHistoryItemDto(
                Id: h.Id.ToString(),
                FromStatus: h.FromStatus,
                ToStatus: h.ToStatus,
                ChangedBy: h.ChangedBy?.ToString(),
                Note: h.Note,
                ChangedAt: h.ChangedAt.ToUniversalTime().ToString("O"))).ToList());
}
