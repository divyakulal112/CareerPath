using System.Globalization;
using System.Text.Json;
using CareerMind.Api.DTOs;
using CareerMind.Api.Interfaces;
using CareerMind.Api.Middleware;
using CareerMind.Api.Models;
using CareerMind.Api.Repositories;
using CareerMind.Api.Validators;

namespace CareerMind.Api.Services;

public sealed class AdminPlacementService(
    IPlacementRepository placementRepository,
    INotificationService notificationService,
    ICurrentUserService currentUser) : IAdminPlacementService
{
    private static readonly HashSet<string> ValidDriveStatuses = new(StringComparer.Ordinal)
    {
        "Open",
        "Closed",
        "Cancelled"
    };

    private static readonly HashSet<string> ValidDriveAppStatuses = new(StringComparer.Ordinal)
    {
        "Applied",
        "Shortlisted",
        "Interview",
        "Selected",
        "Rejected"
    };

    private static readonly HashSet<string> SubmittedOverviewStatuses = new(StringComparer.Ordinal)
    {
        "Applied",
        "Interview",
        "Offer",
        "Rejected",
        "Withdrawn"
    };

    public async Task<PlacementSummaryDataDto> GetSummaryAsync(CancellationToken cancellationToken = default)
    {
        var companies = await placementRepository.GetAllCompaniesAsync(cancellationToken);
        var drives = await placementRepository.GetDrivesAsync(cancellationToken: cancellationToken);
        var apps = await placementRepository.GetAllDriveApplicationsAsync(cancellationToken);

        var activeDrives = drives.Count(d => d.Status == "Open");
        var selectedStudents = apps
            .Where(a => a.Status == "Selected")
            .Select(a => a.ProfileId)
            .Distinct()
            .Count();

        return new PlacementSummaryDataDto(
            TotalCompanies: companies.Count,
            ActiveDrives: activeDrives,
            TotalDrives: drives.Count,
            TotalApplicants: apps.Count,
            SelectedStudents: selectedStudents);
    }

    public async Task<List<CompanyItemDto>> ListCompaniesAsync(CancellationToken cancellationToken = default)
    {
        var companies = await placementRepository.GetAllCompaniesAsync(cancellationToken);
        var drives = await placementRepository.GetDrivesAsync(cancellationToken: cancellationToken);
        var apps = await placementRepository.GetAllDriveApplicationsAsync(cancellationToken);

        var driveToCompany = drives.ToDictionary(d => d.Id, d => d.CompanyId);
        var drivesByCompany = drives.GroupBy(d => d.CompanyId).ToDictionary(g => g.Key, g => g.Count());
        var activeByCompany = drives.Where(d => d.Status == "Open").GroupBy(d => d.CompanyId).ToDictionary(g => g.Key, g => g.Count());

        var appsByCompany = new Dictionary<Guid, int>();
        var selectedByCompany = new Dictionary<Guid, int>();
        foreach (var app in apps)
        {
            if (driveToCompany.TryGetValue(app.DriveId, out var cid))
            {
                appsByCompany[cid] = appsByCompany.GetValueOrDefault(cid) + 1;
                if (app.Status == "Selected")
                {
                    selectedByCompany[cid] = selectedByCompany.GetValueOrDefault(cid) + 1;
                }
            }
        }

        return companies.Select(c => new CompanyItemDto(
            Id: c.Id.ToString(),
            Name: c.Name,
            Description: c.Description,
            Website: c.Website,
            Location: c.Location,
            Industry: c.Industry,
            DrivesCount: drivesByCompany.GetValueOrDefault(c.Id),
            ActiveDrivesCount: activeByCompany.GetValueOrDefault(c.Id),
            TotalApplicants: appsByCompany.GetValueOrDefault(c.Id),
            SelectedCount: selectedByCompany.GetValueOrDefault(c.Id),
            CreatedAt: c.CreatedAt.ToUniversalTime().ToString("O"),
            UpdatedAt: c.UpdatedAt.ToUniversalTime().ToString("O"))).ToList();
    }

    public async Task<CompanyItemDto> CreateCompanyAsync(
        CompanyCreateDto payload,
        CancellationToken cancellationToken = default)
    {
        var name = StudentInputValidator.CleanRequiredText(payload.Name, "name", 2, 160);
        var description = StudentInputValidator.CleanOptionalText(payload.Description, "description", 2000);
        var website = StudentInputValidator.ValidateOptionalHttpUrl(payload.Website, "website", 400);
        var location = StudentInputValidator.CleanOptionalText(payload.Location, "location", 160);
        var industry = StudentInputValidator.CleanOptionalText(payload.Industry, "industry", 120);

        var now = DateTime.UtcNow;
        var entity = new PlacementCompany
        {
            Name = name,
            Description = description,
            Website = website,
            Location = location,
            Industry = industry,
            CreatedBy = currentUser.UserId,
            CreatedAt = now,
            UpdatedAt = now
        };

        var created = await placementRepository.CreateCompanyAsync(entity, cancellationToken);
        return new CompanyItemDto(
            Id: created.Id.ToString(),
            Name: created.Name,
            Description: created.Description,
            Website: created.Website,
            Location: created.Location,
            Industry: created.Industry,
            DrivesCount: 0,
            ActiveDrivesCount: 0,
            TotalApplicants: 0,
            SelectedCount: 0,
            CreatedAt: created.CreatedAt.ToUniversalTime().ToString("O"),
            UpdatedAt: created.UpdatedAt.ToUniversalTime().ToString("O"));
    }

    public async Task<CompanyItemDto> UpdateCompanyAsync(
        Guid companyId,
        JsonElement rawPatchBody,
        CancellationToken cancellationToken = default)
    {
        if (rawPatchBody.ValueKind != JsonValueKind.Object)
        {
            throw StudentInputValidator.ValidationError("Request body must be a JSON object.");
        }

        var existing = await placementRepository.GetCompanyByIdAsync(companyId, trackChanges: true, cancellationToken)
            ?? throw new ApiException("Company not found.", StatusCodes.Status404NotFound, "COMPANY_NOT_FOUND");

        if (rawPatchBody.TryGetProperty("name", out var nameEl) && nameEl.ValueKind != JsonValueKind.Null)
        {
            existing.Name = StudentInputValidator.CleanRequiredText(nameEl.GetString(), "name", 2, 160);
        }
        if (rawPatchBody.TryGetProperty("description", out var descEl))
        {
            existing.Description = descEl.ValueKind == JsonValueKind.Null
                ? null
                : StudentInputValidator.CleanOptionalText(descEl.GetString(), "description", 2000);
        }
        if (rawPatchBody.TryGetProperty("website", out var webEl))
        {
            existing.Website = webEl.ValueKind == JsonValueKind.Null
                ? null
                : StudentInputValidator.ValidateOptionalHttpUrl(webEl.GetString(), "website", 400);
        }
        if (rawPatchBody.TryGetProperty("location", out var locEl))
        {
            existing.Location = locEl.ValueKind == JsonValueKind.Null
                ? null
                : StudentInputValidator.CleanOptionalText(locEl.GetString(), "location", 160);
        }
        if (rawPatchBody.TryGetProperty("industry", out var indEl))
        {
            existing.Industry = indEl.ValueKind == JsonValueKind.Null
                ? null
                : StudentInputValidator.CleanOptionalText(indEl.GetString(), "industry", 120);
        }

        existing.UpdatedAt = DateTime.UtcNow;
        await placementRepository.SaveCompanyAsync(existing, cancellationToken);

        var companies = await ListCompaniesAsync(cancellationToken);
        return companies.First(c => c.Id == existing.Id.ToString());
    }

    public async Task<List<PlacementDriveItemDto>> ListDrivesAsync(
        string? statusFilter = null,
        Guid? companyId = null,
        CancellationToken cancellationToken = default)
    {
        string? validatedStatus = null;
        if (!string.IsNullOrWhiteSpace(statusFilter))
        {
            validatedStatus = StudentInputValidator.ValidateAllowedValue(statusFilter, ValidDriveStatuses, "status");
        }

        var drives = await placementRepository.GetDrivesAsync(validatedStatus, companyId, cancellationToken);
        var apps = await placementRepository.GetAllDriveApplicationsAsync(cancellationToken);
        var appsByDrive = apps.GroupBy(a => a.DriveId).ToDictionary(g => g.Key, g => g.ToList());

        return drives.Select(d => ToAdminDriveDto(d, appsByDrive.GetValueOrDefault(d.Id, []))).ToList();
    }

    public async Task<PlacementDriveItemDto> CreateDriveAsync(
        PlacementDriveCreateDto payload,
        CancellationToken cancellationToken = default)
    {
        if (payload.CompanyId == Guid.Empty)
        {
            throw StudentInputValidator.ValidationError("company_id is required.");
        }

        var jobTitle = StudentInputValidator.CleanRequiredText(payload.JobTitle, "job_title", 2, 200);
        var jobDescription = StudentInputValidator.CleanOptionalText(payload.JobDescription, "job_description", 4000);
        var location = StudentInputValidator.CleanOptionalText(payload.Location, "location", 160);
        var salaryPackage = StudentInputValidator.CleanOptionalText(payload.SalaryPackage, "salary_package", 120);
        var eligibleCourses = StudentInputValidator.NormalizeStringList(payload.EligibleCourses);
        var eligibleYears = NormalizeYears(payload.EligibleGraduationYears);
        var requiredSkills = StudentInputValidator.NormalizeStringList(payload.RequiredSkills);

        if (payload.MinProfileCompletionPct < 0 || payload.MinProfileCompletionPct > 100)
        {
            throw StudentInputValidator.ValidationError("min_profile_completion_pct must be between 0 and 100.");
        }

        var company = await placementRepository.GetCompanyByIdAsync(payload.CompanyId, trackChanges: false, cancellationToken)
            ?? throw new ApiException("Selected company not found.", StatusCodes.Status404NotFound, "COMPANY_NOT_FOUND");

        var now = DateTime.UtcNow;
        var entity = new PlacementDrive
        {
            CompanyId = payload.CompanyId,
            Company = company,
            JobTitle = jobTitle,
            JobDescription = jobDescription,
            Location = location,
            SalaryPackage = salaryPackage,
            EligibleCourses = eligibleCourses,
            EligibleGraduationYears = eligibleYears,
            MinProfileCompletionPct = payload.MinProfileCompletionPct,
            RequireResume = payload.RequireResume,
            RequiredSkills = requiredSkills,
            ApplicationDeadline = payload.ApplicationDeadline?.ToUniversalTime(),
            Status = "Open",
            CreatedBy = currentUser.UserId,
            CreatedAt = now,
            UpdatedAt = now
        };

        var created = await placementRepository.CreateDriveAsync(entity, cancellationToken);
        created.Company = company;
        await NotifyEligibleStudentsAsync(created, company.Name, cancellationToken);

        return ToAdminDriveDto(created, []);
    }

    public async Task<PlacementDriveItemDto> UpdateDriveAsync(
        Guid driveId,
        JsonElement rawPatchBody,
        CancellationToken cancellationToken = default)
    {
        if (rawPatchBody.ValueKind != JsonValueKind.Object)
        {
            throw StudentInputValidator.ValidationError("Request body must be a JSON object.");
        }

        var existing = await placementRepository.GetDriveByIdAsync(driveId, trackChanges: true, cancellationToken)
            ?? throw new ApiException("Placement drive not found.", StatusCodes.Status404NotFound, "DRIVE_NOT_FOUND");

        if (rawPatchBody.TryGetProperty("company_id", out var cidEl) && cidEl.ValueKind != JsonValueKind.Null)
        {
            if (!Guid.TryParse(cidEl.GetString(), out var newCompanyId))
            {
                throw StudentInputValidator.ValidationError("company_id must be a valid UUID.");
            }
            var comp = await placementRepository.GetCompanyByIdAsync(newCompanyId, trackChanges: false, cancellationToken)
                ?? throw new ApiException("Selected company not found.", StatusCodes.Status404NotFound, "COMPANY_NOT_FOUND");
            existing.CompanyId = comp.Id;
            existing.Company = comp;
        }

        if (rawPatchBody.TryGetProperty("job_title", out var titleEl) && titleEl.ValueKind != JsonValueKind.Null)
        {
            existing.JobTitle = StudentInputValidator.CleanRequiredText(titleEl.GetString(), "job_title", 2, 200);
        }
        if (rawPatchBody.TryGetProperty("job_description", out var descEl))
        {
            existing.JobDescription = descEl.ValueKind == JsonValueKind.Null
                ? null
                : StudentInputValidator.CleanOptionalText(descEl.GetString(), "job_description", 4000);
        }
        if (rawPatchBody.TryGetProperty("location", out var locEl))
        {
            existing.Location = locEl.ValueKind == JsonValueKind.Null
                ? null
                : StudentInputValidator.CleanOptionalText(locEl.GetString(), "location", 160);
        }
        if (rawPatchBody.TryGetProperty("salary_package", out var salEl))
        {
            existing.SalaryPackage = salEl.ValueKind == JsonValueKind.Null
                ? null
                : StudentInputValidator.CleanOptionalText(salEl.GetString(), "salary_package", 120);
        }
        if (rawPatchBody.TryGetProperty("eligible_courses", out var coursesEl) && coursesEl.ValueKind != JsonValueKind.Null)
        {
            existing.EligibleCourses = ParseStringArray(coursesEl, "eligible_courses");
        }
        if (rawPatchBody.TryGetProperty("eligible_graduation_years", out var yearsEl) && yearsEl.ValueKind != JsonValueKind.Null)
        {
            existing.EligibleGraduationYears = ParseYearArray(yearsEl);
        }
        if (rawPatchBody.TryGetProperty("min_profile_completion_pct", out var pctEl) && pctEl.ValueKind != JsonValueKind.Null)
        {
            if (!pctEl.TryGetInt32(out var pct) || pct < 0 || pct > 100)
            {
                throw StudentInputValidator.ValidationError("min_profile_completion_pct must be between 0 and 100.");
            }
            existing.MinProfileCompletionPct = pct;
        }
        if (rawPatchBody.TryGetProperty("require_resume", out var reqResEl) && reqResEl.ValueKind != JsonValueKind.Null)
        {
            existing.RequireResume = reqResEl.GetBoolean();
        }
        if (rawPatchBody.TryGetProperty("required_skills", out var reqSkillsEl) && reqSkillsEl.ValueKind != JsonValueKind.Null)
        {
            existing.RequiredSkills = ParseStringArray(reqSkillsEl, "required_skills");
        }
        if (rawPatchBody.TryGetProperty("application_deadline", out var dlEl))
        {
            if (dlEl.ValueKind == JsonValueKind.Null || string.IsNullOrWhiteSpace(dlEl.GetString()))
            {
                existing.ApplicationDeadline = null;
            }
            else if (DateTimeOffset.TryParse(dlEl.GetString(), CultureInfo.InvariantCulture, DateTimeStyles.AssumeUniversal, out var dto))
            {
                existing.ApplicationDeadline = dto.UtcDateTime;
            }
            else
            {
                throw StudentInputValidator.ValidationError("application_deadline must be a valid ISO-8601 timestamp.");
            }
        }

        existing.UpdatedAt = DateTime.UtcNow;
        await placementRepository.SaveDriveAsync(existing, cancellationToken);

        var companyName = existing.Company?.Name ?? "Campus Partner";
        if (existing.Status == "Open")
        {
            await NotifyEligibleStudentsAsync(existing, companyName, cancellationToken);
        }

        var apps = await placementRepository.GetDriveApplicationsByDriveIdAsync(driveId, cancellationToken);
        return ToAdminDriveDto(existing, apps);
    }

    public async Task<PlacementDriveItemDto> UpdateDriveStatusAsync(
        Guid driveId,
        PlacementDriveStatusUpdateDto payload,
        CancellationToken cancellationToken = default)
    {
        var newStatus = StudentInputValidator.ValidateAllowedValue(payload.Status, ValidDriveStatuses, "status");
        var existing = await placementRepository.GetDriveByIdAsync(driveId, trackChanges: true, cancellationToken)
            ?? throw new ApiException("Placement drive not found.", StatusCodes.Status404NotFound, "DRIVE_NOT_FOUND");

        var prevStatus = existing.Status;
        existing.Status = newStatus;
        existing.UpdatedAt = DateTime.UtcNow;
        await placementRepository.SaveDriveAsync(existing, cancellationToken);

        if (newStatus == "Open" && prevStatus != "Open")
        {
            await NotifyEligibleStudentsAsync(existing, existing.Company?.Name ?? "Campus Partner", cancellationToken);
        }

        var apps = await placementRepository.GetDriveApplicationsByDriveIdAsync(driveId, cancellationToken);
        return ToAdminDriveDto(existing, apps);
    }

    public async Task<List<DriveApplicationItemDto>> ListDriveApplicationsAsync(
        Guid driveId,
        CancellationToken cancellationToken = default)
    {
        var drive = await placementRepository.GetDriveByIdAsync(driveId, trackChanges: false, cancellationToken)
            ?? throw new ApiException("Placement drive not found.", StatusCodes.Status404NotFound, "DRIVE_NOT_FOUND");

        var apps = await placementRepository.GetDriveApplicationsByDriveIdAsync(driveId, cancellationToken);
        if (apps.Count == 0)
        {
            return [];
        }

        var students = await placementRepository.GetAllStudentEligibilityContextsAsync(cancellationToken);
        var history = await placementRepository.GetStatusHistoryByApplicationIdsAsync(apps.Select(a => a.Id), cancellationToken);
        var historyByApp = history
            .GroupBy(h => h.ApplicationId)
            .ToDictionary(g => g.Key, g => g.OrderByDescending(h => h.ChangedAt).ToList());

        return apps.Select(app =>
        {
            var student = students.GetValueOrDefault(app.ProfileId) ?? FallbackStudent(app.ProfileId);
            return ToAdminApplicationDto(app, student, drive, historyByApp.GetValueOrDefault(app.Id, []));
        }).ToList();
    }

    public async Task<DriveApplicationItemDto> CreateDriveApplicationAsync(
        Guid driveId,
        DriveApplicationCreateDto payload,
        CancellationToken cancellationToken = default)
    {
        if (payload.ProfileId == Guid.Empty)
        {
            throw StudentInputValidator.ValidationError("profile_id is required.");
        }

        var notes = StudentInputValidator.CleanOptionalText(payload.Notes, "notes", 1000);
        var drive = await placementRepository.GetDriveByIdAsync(driveId, trackChanges: false, cancellationToken)
            ?? throw new ApiException("Placement drive not found.", StatusCodes.Status404NotFound, "DRIVE_NOT_FOUND");

        if (drive.Status == "Cancelled")
        {
            throw new ApiException(
                "Cannot add applications to a cancelled placement drive.",
                StatusCodes.Status400BadRequest,
                "DRIVE_CANCELLED");
        }

        var students = await placementRepository.GetAllStudentEligibilityContextsAsync(cancellationToken);
        if (!students.TryGetValue(payload.ProfileId, out var student))
        {
            throw new ApiException("Student profile not found.", StatusCodes.Status404NotFound, "PROFILE_NOT_FOUND");
        }

        var dup = await placementRepository.GetDriveApplicationByDriveAndProfileAsync(driveId, payload.ProfileId, cancellationToken);
        if (dup is not null)
        {
            throw new ApiException(
                "This student has already applied to this placement drive.",
                StatusCodes.Status409Conflict,
                "DUPLICATE_APPLICATION");
        }

        var now = DateTime.UtcNow;
        var appEntity = new PlacementDriveApplication
        {
            DriveId = driveId,
            ProfileId = payload.ProfileId,
            Status = "Applied",
            Notes = notes,
            AppliedAt = now,
            UpdatedAt = now
        };

        var histEntity = new PlacementApplicationStatusHistory
        {
            FromStatus = null,
            ToStatus = "Applied",
            ChangedBy = currentUser.UserId,
            Note = notes ?? "Application recorded",
            ChangedAt = now
        };

        var created = await placementRepository.CreateDriveApplicationWithHistoryAsync(appEntity, histEntity, cancellationToken);
        return ToAdminApplicationDto(created, student, drive, [histEntity]);
    }

    public async Task<DriveApplicationItemDto> UpdateDriveApplicationStatusAsync(
        Guid applicationId,
        DriveApplicationStatusUpdateDto payload,
        CancellationToken cancellationToken = default)
    {
        var newStatus = StudentInputValidator.ValidateAllowedValue(payload.Status, ValidDriveAppStatuses, "status");
        var note = StudentInputValidator.CleanOptionalText(payload.Note, "note", 1000);

        var existing = await placementRepository.GetDriveApplicationByIdAsync(applicationId, trackChanges: true, cancellationToken)
            ?? throw new ApiException("Drive application not found.", StatusCodes.Status404NotFound, "APPLICATION_NOT_FOUND");

        var prevStatus = existing.Status;
        var now = DateTime.UtcNow;

        existing.Status = newStatus;
        existing.UpdatedAt = now;
        if (note is not null)
        {
            existing.Notes = note;
        }

        PlacementApplicationStatusHistory? historyEntry = null;
        if (prevStatus != newStatus || note is not null)
        {
            historyEntry = new PlacementApplicationStatusHistory
            {
                ApplicationId = existing.Id,
                FromStatus = prevStatus,
                ToStatus = newStatus,
                ChangedBy = currentUser.UserId,
                Note = note,
                ChangedAt = now
            };
        }

        await placementRepository.SaveDriveApplicationWithHistoryAsync(existing, historyEntry, cancellationToken);

        var drive = await placementRepository.GetDriveByIdAsync(existing.DriveId, trackChanges: false, cancellationToken)
            ?? throw new ApiException("Placement drive not found.", StatusCodes.Status404NotFound, "DRIVE_NOT_FOUND");

        if (prevStatus != newStatus)
        {
            await notificationService.CreateNotificationSafeAsync(
                profileId: existing.ProfileId,
                notificationType: "application",
                title: $"Application Status Update: {newStatus}",
                message: $"Your campus placement application for {drive.JobTitle} was updated from {prevStatus} to {newStatus}.",
                actionUrl: "/placement-opportunities?tab=applications",
                dedupeKey: $"placement_app_status:{existing.Id}:{newStatus}",
                cancellationToken: cancellationToken);
        }

        var students = await placementRepository.GetAllStudentEligibilityContextsAsync(cancellationToken);
        var student = students.GetValueOrDefault(existing.ProfileId) ?? FallbackStudent(existing.ProfileId);
        var history = await placementRepository.GetStatusHistoryByApplicationIdsAsync([existing.Id], cancellationToken);

        return ToAdminApplicationDto(existing, student, drive, history);
    }

    public async Task<List<DriveEligibilityStudentItemDto>> ListDriveEligibilityAsync(
        Guid driveId,
        CancellationToken cancellationToken = default)
    {
        var drive = await placementRepository.GetDriveByIdAsync(driveId, trackChanges: false, cancellationToken)
            ?? throw new ApiException("Placement drive not found.", StatusCodes.Status404NotFound, "DRIVE_NOT_FOUND");

        var students = await placementRepository.GetAllStudentEligibilityContextsAsync(cancellationToken);
        var apps = await placementRepository.GetDriveApplicationsByDriveIdAsync(driveId, cancellationToken);
        var appStatusByProfile = apps.ToDictionary(a => a.ProfileId, a => a.Status);

        return students.Values
            .Select(student =>
            {
                var eligibility = PlacementEligibilityEvaluator.Evaluate(student, drive);
                var applied = appStatusByProfile.TryGetValue(student.ProfileId, out var status);
                return new DriveEligibilityStudentItemDto(
                    ProfileId: student.ProfileId.ToString(),
                    StudentName: student.FullName,
                    Course: student.Course,
                    Specialization: student.Specialization,
                    GraduationYear: student.GraduationYear,
                    ProfileCompletionPct: student.ProfileCompletionPct,
                    HasResume: student.HasResume,
                    SkillsCount: student.SkillsCount,
                    AlreadyApplied: applied,
                    ApplicationStatus: applied ? status : null,
                    Eligibility: eligibility);
            })
            .OrderBy(x => !x.Eligibility.IsEligible)
            .ThenBy(x => x.StudentName, StringComparer.OrdinalIgnoreCase)
            .ToList();
    }

    public async Task<AdminPlacementsDataDto> GetAdminPlacementsOverviewAsync(
        CancellationToken cancellationToken = default)
    {
        var snapshot = await placementRepository.GetAdminPlacementOverviewSnapshotAsync(cancellationToken);

        var statusCounts = new Dictionary<string, int>(StringComparer.Ordinal);
        var applicants = new HashSet<Guid>();
        var interviewStudents = new HashSet<Guid>();
        var offerStudents = new HashSet<Guid>();

        var appsCountByProfile = new Dictionary<Guid, int>();
        var interviewsByProfile = new Dictionary<Guid, int>();
        var offersByProfile = new Dictionary<Guid, int>();

        foreach (var app in snapshot.Applications)
        {
            var st = string.IsNullOrWhiteSpace(app.Status) ? "Saved" : app.Status;
            statusCounts[st] = statusCounts.GetValueOrDefault(st) + 1;
            appsCountByProfile[app.ProfileId] = appsCountByProfile.GetValueOrDefault(app.ProfileId) + 1;

            if (SubmittedOverviewStatuses.Contains(st)) applicants.Add(app.ProfileId);
            if (st == "Interview")
            {
                interviewStudents.Add(app.ProfileId);
                interviewsByProfile[app.ProfileId] = interviewsByProfile.GetValueOrDefault(app.ProfileId) + 1;
            }
            if (st == "Offer")
            {
                offerStudents.Add(app.ProfileId);
                offersByProfile[app.ProfileId] = offersByProfile.GetValueOrDefault(app.ProfileId) + 1;
            }
        }

        var funnel = new AdminPlacementFunnelDto(
            TotalApplications: snapshot.Applications.Count,
            Saved: statusCounts.GetValueOrDefault("Saved"),
            Applied: statusCounts.GetValueOrDefault("Applied"),
            Interview: statusCounts.GetValueOrDefault("Interview"),
            Offer: statusCounts.GetValueOrDefault("Offer"),
            Rejected: statusCounts.GetValueOrDefault("Rejected"),
            Withdrawn: statusCounts.GetValueOrDefault("Withdrawn"),
            UniqueApplicants: applicants.Count,
            StudentsWithInterviews: interviewStudents.Count,
            StudentsWithOffers: offerStudents.Count);

        var cohorts = snapshot.Profiles
            .GroupBy(p => (
                Course: string.IsNullOrWhiteSpace(p.Course) ? "Unspecified Course" : p.Course.Trim(),
                Year: p.GraduationYear))
            .OrderBy(g => g.Key.Year ?? 9999)
            .ThenBy(g => g.Key.Course, StringComparer.OrdinalIgnoreCase)
            .Select(g =>
            {
                var members = g.ToList();
                var avgPct = members.Count > 0
                    ? (int)Math.Round(members.Average(PlacementRepository.ComputeProfileCompletionPct), MidpointRounding.ToEven)
                    : 0;
                return new AdminPlacementCohortItemDto(
                    Course: g.Key.Course,
                    GraduationYear: g.Key.Year,
                    StudentCount: members.Count,
                    AvgProfileCompletionPct: avgPct,
                    StudentsWithResume: members.Count(m => snapshot.ProfileIdsWithResume.Contains(m.Id)),
                    ApplicationsCount: members.Sum(m => appsCountByProfile.GetValueOrDefault(m.Id)),
                    InterviewsCount: members.Sum(m => interviewsByProfile.GetValueOrDefault(m.Id)),
                    OffersCount: members.Sum(m => offersByProfile.GetValueOrDefault(m.Id)));
            })
            .ToList();

        var skillDisplay = new Dictionary<string, string>(StringComparer.Ordinal);
        var skillStudents = new Dictionary<string, HashSet<Guid>>(StringComparer.Ordinal);
        foreach (var skill in snapshot.Skills)
        {
            if (!skill.ProfileId.HasValue || string.IsNullOrWhiteSpace(skill.SkillName))
            {
                continue;
            }
            var raw = skill.SkillName.Trim();
            var key = raw.ToLowerInvariant();
            skillDisplay.TryAdd(key, raw);
            if (!skillStudents.TryGetValue(key, out var set))
            {
                set = [];
                skillStudents[key] = set;
            }
            set.Add(skill.ProfileId.Value);
        }

        var topSkills = skillStudents
            .OrderByDescending(kv => kv.Value.Count)
            .ThenBy(kv => skillDisplay[kv.Key], StringComparer.OrdinalIgnoreCase)
            .Take(12)
            .Select(kv => new AdminTopSkillItemDto(skillDisplay[kv.Key], kv.Value.Count))
            .ToList();

        return new AdminPlacementsDataDto(funnel, cohorts, topSkills);
    }

    private async Task NotifyEligibleStudentsAsync(
        PlacementDrive drive,
        string companyName,
        CancellationToken cancellationToken)
    {
        if (drive.Status != "Open")
        {
            return;
        }

        var students = await placementRepository.GetAllStudentEligibilityContextsAsync(cancellationToken);
        var deadlineLabel = drive.ApplicationDeadline.HasValue
            ? drive.ApplicationDeadline.Value.ToUniversalTime().ToString("MMM dd, yyyy", CultureInfo.InvariantCulture)
            : "Open until filled";
        var companyLabel = string.IsNullOrWhiteSpace(companyName) ? "Campus Partner" : companyName.Trim();
        var dedupeKey = $"placement_drive_published:{drive.Id}";
        var actionUrl = $"/placement-opportunities?drive={drive.Id}";

        foreach (var student in students.Values)
        {
            var elig = PlacementEligibilityEvaluator.Evaluate(student, drive);
            if (!elig.IsEligible)
            {
                continue;
            }

            await notificationService.CreateNotificationSafeAsync(
                profileId: student.ProfileId,
                notificationType: "application",
                title: $"Placement Drive: {companyLabel} — {drive.JobTitle}",
                message: $"New campus placement drive announced by {companyLabel} for {drive.JobTitle}. Eligibility: Eligible · Application deadline: {deadlineLabel}.",
                actionUrl: actionUrl,
                dedupeKey: dedupeKey,
                cancellationToken: cancellationToken);
        }
    }

    private static List<int> NormalizeYears(IEnumerable<int>? years) =>
        years is null
            ? []
            : years.Where(y => y is >= 1980 and <= 2040).Distinct().OrderBy(y => y).ToList();

    private static List<string> ParseStringArray(JsonElement el, string fieldName)
    {
        if (el.ValueKind != JsonValueKind.Array)
        {
            throw StudentInputValidator.ValidationError($"{fieldName} must be an array of strings.");
        }

        return StudentInputValidator.NormalizeStringList(
            el.EnumerateArray().Where(x => x.ValueKind == JsonValueKind.String).Select(x => x.GetString()!));
    }

    private static List<int> ParseYearArray(JsonElement el)
    {
        if (el.ValueKind != JsonValueKind.Array)
        {
            throw StudentInputValidator.ValidationError("eligible_graduation_years must be an array of integers.");
        }

        var years = new List<int>();
        foreach (var item in el.EnumerateArray())
        {
            if (item.ValueKind == JsonValueKind.Number && item.TryGetInt32(out var y))
            {
                years.Add(y);
            }
        }

        return NormalizeYears(years);
    }

    private static StudentEligibilityContext FallbackStudent(Guid profileId) => new(
        ProfileId: profileId,
        FullName: "Unnamed Student",
        Course: null,
        Specialization: null,
        GraduationYear: null,
        ProfileCompletionPct: 0,
        SkillsLower: new HashSet<string>(StringComparer.Ordinal),
        SkillsCount: 0,
        HasResume: false);

    private static PlacementDriveItemDto ToAdminDriveDto(
        PlacementDrive drive,
        List<PlacementDriveApplication> apps) => new(
            Id: drive.Id.ToString(),
            CompanyId: drive.CompanyId.ToString(),
            CompanyName: drive.Company?.Name ?? "Unknown Company",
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
            Status: drive.Status,
            ApplicantsCount: apps.Count,
            ShortlistedCount: apps.Count(a => a.Status == "Shortlisted"),
            InterviewCount: apps.Count(a => a.Status == "Interview"),
            SelectedCount: apps.Count(a => a.Status == "Selected"),
            CreatedAt: drive.CreatedAt.ToUniversalTime().ToString("O"),
            UpdatedAt: drive.UpdatedAt.ToUniversalTime().ToString("O"));

    private static DriveApplicationItemDto ToAdminApplicationDto(
        PlacementDriveApplication app,
        StudentEligibilityContext student,
        PlacementDrive drive,
        List<PlacementApplicationStatusHistory> history) => new(
            Id: app.Id.ToString(),
            DriveId: app.DriveId.ToString(),
            ProfileId: app.ProfileId.ToString(),
            StudentName: student.FullName,
            Course: student.Course,
            Specialization: student.Specialization,
            GraduationYear: student.GraduationYear,
            ProfileCompletionPct: student.ProfileCompletionPct,
            HasResume: student.HasResume,
            Status: app.Status,
            Notes: app.Notes,
            AppliedAt: app.AppliedAt.ToUniversalTime().ToString("O"),
            UpdatedAt: app.UpdatedAt.ToUniversalTime().ToString("O"),
            Eligibility: PlacementEligibilityEvaluator.Evaluate(student, drive),
            StatusHistory: history
                .OrderByDescending(h => h.ChangedAt)
                .Select(h => new StatusHistoryItemDto(
                    Id: h.Id.ToString(),
                    FromStatus: h.FromStatus,
                    ToStatus: h.ToStatus,
                    ChangedBy: h.ChangedBy?.ToString(),
                    Note: h.Note,
                    ChangedAt: h.ChangedAt.ToUniversalTime().ToString("O")))
                .ToList());
}
