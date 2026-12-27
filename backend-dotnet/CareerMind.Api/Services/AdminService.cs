using System.Text.Json;
using CareerMind.Api.DTOs;
using CareerMind.Api.Interfaces;
using CareerMind.Api.Middleware;
using CareerMind.Api.Models;

namespace CareerMind.Api.Services;

public sealed class AdminService(
    IAdminRepository adminRepository,
    ISupabaseStorageService storageService,
    IPdfResumeProcessor pdfProcessor) : IAdminService
{
    private static readonly HashSet<string> SubmittedStatuses = new(StringComparer.Ordinal)
    {
        "Applied", "Interview", "Offer", "Rejected", "Withdrawn"
    };

    private static readonly JsonSerializerOptions SnakeCaseJson = new()
    {
        PropertyNamingPolicy = JsonNamingPolicy.SnakeCaseLower,
        PropertyNameCaseInsensitive = true
    };

    public async Task<AdminOverviewDataDto> GetOverviewAsync(CancellationToken cancellationToken = default)
    {
        var dataset = await adminRepository.LoadSharedDatasetAsync(cancellationToken);
        var summaries = BuildStudentSummaries(dataset);
        var totalStudents = summaries.Count;

        var profilesCompleted = summaries.Count(s => s.ProfileCompletionPct == 100);
        var avgCompletion = totalStudents > 0
            ? (int)Math.Round(summaries.Average(s => s.ProfileCompletionPct))
            : 0;
        var studentsWithSkills = summaries.Count(s => s.SkillsCount > 0);
        var studentsWithResumes = summaries.Count(s => s.ResumesCount > 0 || s.ResumeAnalysesCount > 0);

        var totalTasks = summaries.Sum(s => s.RoadmapTasksTotal);
        var doneTasks = summaries.Sum(s => s.RoadmapTasksCompleted);
        var overallRoadmapPct = totalTasks > 0 ? (int)Math.Round(doneTasks * 100.0 / totalTasks) : 0;

        var submittedApps = dataset.Applications.Count(a => SubmittedStatuses.Contains(a.Status ?? "Saved"));
        var interviewsCount = dataset.Applications.Count(a => a.Status == "Interview");
        var offersCount = dataset.Applications.Count(a => a.Status == "Offer");

        return new AdminOverviewDataDto(
            TotalStudents: totalStudents,
            ProfilesCompleted: profilesCompleted,
            AverageProfileCompletionPct: avgCompletion,
            StudentsWithSkills: studentsWithSkills,
            StudentsWithResumes: studentsWithResumes,
            TotalCareerGoals: dataset.Goals.Count,
            TotalRoadmapTasks: totalTasks,
            CompletedRoadmapTasks: doneTasks,
            OverallRoadmapProgressPct: overallRoadmapPct,
            TotalApplications: dataset.Applications.Count,
            SubmittedApplications: submittedApps,
            InterviewsCount: interviewsCount,
            OffersCount: offersCount,
            CompletedMockInterviews: summaries.Sum(s => s.CompletedMockInterviews),
            TotalAchievementsUnlocked: dataset.Achievements.Count);
    }

    public async Task<AdminStudentListDataDto> ListStudentsAsync(
        string? search,
        string? course,
        int? graduationYear,
        string readiness,
        int page,
        int pageSize,
        CancellationToken cancellationToken = default)
    {
        var dataset = await adminRepository.LoadSharedDatasetAsync(cancellationToken);
        var allSummaries = BuildStudentSummaries(dataset);

        var availableCourses = allSummaries
            .Where(s => !string.IsNullOrWhiteSpace(s.Course))
            .Select(s => s.Course!.Trim())
            .Distinct(StringComparer.Ordinal)
            .OrderBy(c => c, StringComparer.Ordinal)
            .ToList();

        var availableYears = allSummaries
            .Where(s => s.GraduationYear.HasValue)
            .Select(s => s.GraduationYear!.Value)
            .Distinct()
            .OrderBy(y => y)
            .ToList();

        IEnumerable<AdminStudentSummaryDto> filtered = allSummaries;

        if (!string.IsNullOrWhiteSpace(search))
        {
            var needle = search.Trim();
            filtered = filtered.Where(s =>
                s.FullName.Contains(needle, StringComparison.OrdinalIgnoreCase) ||
                (s.Course ?? string.Empty).Contains(needle, StringComparison.OrdinalIgnoreCase) ||
                (s.Specialization ?? string.Empty).Contains(needle, StringComparison.OrdinalIgnoreCase) ||
                (s.TargetRole ?? string.Empty).Contains(needle, StringComparison.OrdinalIgnoreCase));
        }

        if (!string.IsNullOrWhiteSpace(course))
        {
            var targetCourse = course.Trim();
            filtered = filtered.Where(s => string.Equals(s.Course?.Trim(), targetCourse, StringComparison.OrdinalIgnoreCase));
        }

        if (graduationYear.HasValue)
        {
            filtered = filtered.Where(s => s.GraduationYear == graduationYear.Value);
        }

        filtered = (readiness ?? "all").Trim().ToLowerInvariant() switch
        {
            "complete" => filtered.Where(s => s.ProfileCompletionPct == 100),
            "incomplete" => filtered.Where(s => s.ProfileCompletionPct < 100),
            _ => filtered
        };

        var filteredList = filtered.ToList();
        var total = filteredList.Count;
        var safeSize = Math.Clamp(pageSize, 1, 50);
        var totalPages = total > 0 ? (int)Math.Ceiling(total / (double)safeSize) : 0;
        var safePage = totalPages > 0 ? Math.Clamp(page, 1, totalPages) : 1;
        var pageItems = filteredList.Skip((safePage - 1) * safeSize).Take(safeSize).ToList();

        return new AdminStudentListDataDto(
            Items: pageItems,
            Total: total,
            Page: safePage,
            PageSize: safeSize,
            TotalPages: totalPages,
            AvailableCourses: availableCourses,
            AvailableGraduationYears: availableYears);
    }

    public async Task<AdminStudentDetailDataDto> GetStudentDetailAsync(
        Guid profileId,
        CancellationToken cancellationToken = default)
    {
        var snap = await adminRepository.LoadStudentDetailSnapshotAsync(profileId, cancellationToken)
            ?? throw new ApiException("Student profile not found.", StatusCodes.Status404NotFound, "STUDENT_NOT_FOUND");

        var tasksByGoal = snap.Tasks
            .Where(t => t.GoalId.HasValue)
            .GroupBy(t => t.GoalId!.Value)
            .ToDictionary(g => g.Key, g => g.ToList());
        var totalTasks = 0;
        var doneTasks = 0;
        var goalItems = new List<AdminStudentGoalItemDto>();

        foreach (var g in snap.Goals)
        {
            var gTasks = tasksByGoal.TryGetValue(g.Id, out var list) ? list : [];
            var gTotal = gTasks.Count;
            var gDone = gTasks.Count(t => t.Status == "Completed");
            totalTasks += gTotal;
            doneTasks += gDone;

            goalItems.Add(new AdminStudentGoalItemDto(
                Id: g.Id.ToString(),
                TargetRole: g.TargetRole,
                Industry: g.Industry,
                TargetDate: g.TargetDate?.ToString("yyyy-MM-dd"),
                Priority: string.IsNullOrWhiteSpace(g.Priority) ? "Medium" : g.Priority,
                Status: string.IsNullOrWhiteSpace(g.Status) ? "Not Started" : g.Status,
                TasksTotal: gTotal,
                TasksCompleted: gDone,
                ProgressPct: gTotal > 0 ? (int)Math.Round(gDone * 100.0 / gTotal) : 0));
        }

        var summary = new AdminStudentSummaryDto(
            ProfileId: snap.Profile.Id.ToString(),
            FullName: string.IsNullOrWhiteSpace(snap.Profile.FullName) ? "Unnamed Student" : snap.Profile.FullName.Trim(),
            Course: snap.Profile.Course,
            Specialization: snap.Profile.Specialization,
            GraduationYear: snap.Profile.GraduationYear,
            TargetRole: snap.Profile.TargetRole,
            ProfileCompletionPct: ComputeProfileCompletionPct(snap.Profile),
            SkillsCount: snap.Skills.Count,
            CareerGoalsCount: snap.Goals.Count,
            RoadmapTasksTotal: totalTasks,
            RoadmapTasksCompleted: doneTasks,
            RoadmapProgressPct: totalTasks > 0 ? (int)Math.Round(doneTasks * 100.0 / totalTasks) : 0,
            ResumesCount: snap.Resumes.Count,
            ResumeAnalysesCount: snap.ResumeAnalyses.Count,
            ApplicationsCount: snap.Applications.Count,
            InterviewsStageCount: snap.Applications.Count(a => a.Status == "Interview"),
            OffersCount: snap.Applications.Count(a => a.Status == "Offer"),
            CompletedMockInterviews: snap.Interviews.Count(i => i.Status == "Completed"),
            AchievementsUnlocked: snap.Achievements.Count,
            CreatedAt: snap.Profile.CreatedAt?.ToString("O"));

        var combinedResumes = snap.Resumes.Select(r => new AdminStudentResumeItemDto(
            Id: r.Id.ToString(),
            RecordKind: "resume",
            Title: !string.IsNullOrWhiteSpace(r.Title) ? r.Title : (!string.IsNullOrWhiteSpace(r.FileName) ? r.FileName : "Untitled Resume"),
            FileName: r.FileName,
            Template: string.IsNullOrWhiteSpace(r.Template) ? "classic" : r.Template,
            SourceType: string.IsNullOrWhiteSpace(r.SourceType) ? "builder" : r.SourceType,
            TargetRole: null,
            HasPdf: !string.IsNullOrWhiteSpace(r.StoragePath) || string.Equals(r.SourceType ?? "builder", "builder", StringComparison.OrdinalIgnoreCase),
            CreatedAt: r.CreatedAt.ToString("O"),
            UpdatedAt: r.UpdatedAt.ToString("O"))).ToList();

        combinedResumes.AddRange(snap.ResumeAnalyses.Select(a =>
        {
            var fn = string.IsNullOrWhiteSpace(a.FileName) ? "Uploaded Resume.pdf" : a.FileName;
            return new AdminStudentResumeItemDto(
                Id: a.Id.ToString(),
                RecordKind: "uploaded_pdf",
                Title: fn,
                FileName: fn,
                Template: null,
                SourceType: "upload",
                TargetRole: a.TargetRole,
                HasPdf: !string.IsNullOrWhiteSpace(a.StoragePath),
                CreatedAt: a.CreatedAt.ToString("O"),
                UpdatedAt: a.CreatedAt.ToString("O"));
        }));

        var interests = (snap.Profile.Interests ?? []).Where(i => !string.IsNullOrWhiteSpace(i)).Select(i => i.Trim()).ToList();

        return new AdminStudentDetailDataDto(
            Summary: summary,
            Interests: interests,
            Skills: snap.Skills
                .Where(s => !string.IsNullOrWhiteSpace(s.SkillName))
                .Select(s => new AdminStudentSkillItemDto(
                    s.SkillName,
                    string.IsNullOrWhiteSpace(s.Category) ? "Technical" : s.Category,
                    string.IsNullOrWhiteSpace(s.Proficiency) ? "Beginner" : s.Proficiency))
                .ToList(),
            CareerGoals: goalItems,
            Resumes: combinedResumes,
            Applications: snap.Applications.Select(a => new AdminStudentApplicationItemDto(
                a.Id.ToString(),
                a.Title,
                a.Company,
                a.OpportunityType,
                string.IsNullOrWhiteSpace(a.Status) ? "Saved" : a.Status,
                a.AppliedDate?.ToString("yyyy-MM-dd"),
                a.DeadlineDate?.ToString("yyyy-MM-dd"))).ToList(),
            MockInterviews: snap.Interviews.Select(i => new AdminStudentInterviewItemDto(
                i.Id.ToString(),
                i.TargetRole,
                string.IsNullOrWhiteSpace(i.InterviewType) ? "Mixed" : i.InterviewType,
                string.IsNullOrWhiteSpace(i.Difficulty) ? "Intermediate" : i.Difficulty,
                string.IsNullOrWhiteSpace(i.Persona) ? "Technical Lead" : i.Persona,
                string.IsNullOrWhiteSpace(i.Status) ? "In Progress" : i.Status,
                i.AnsweredQuestions,
                i.TotalQuestions,
                i.CreatedAt.ToString("O"))).ToList(),
            Achievements: snap.Achievements
                .Where(a => !string.IsNullOrWhiteSpace(a.AchievementKey))
                .Select(a => new AdminStudentAchievementItemDto(
                    a.AchievementKey,
                    string.IsNullOrWhiteSpace(a.Category) ? "Profile" : a.Category,
                    a.UnlockedAt.ToString("O")))
                .ToList());
    }

    public async Task<(byte[] PdfBytes, string Filename)> GetStudentResumePdfAsync(
        Guid profileId,
        Guid recordId,
        string recordKind,
        CancellationToken cancellationToken = default)
    {
        if (!await adminRepository.ProfileExistsAsync(profileId, cancellationToken))
        {
            throw new ApiException("Student profile not found.", StatusCodes.Status404NotFound, "STUDENT_NOT_FOUND");
        }

        if (string.Equals(recordKind, "uploaded_pdf", StringComparison.Ordinal))
        {
            var analysis = await adminRepository.GetStudentResumeAnalysisAsync(profileId, recordId, cancellationToken);
            if (analysis is null || analysis.ProfileId != profileId)
            {
                throw new ApiException("Uploaded resume not found for this student.", StatusCodes.Status404NotFound, "RESUME_NOT_FOUND");
            }

            if (string.IsNullOrWhiteSpace(analysis.StoragePath))
            {
                throw new ApiException("No stored PDF file is available for this resume record.", StatusCodes.Status404NotFound, "STORAGE_PATH_MISSING");
            }

            var pdfBytes = await storageService.DownloadPrivateResumePdfAsync(analysis.StoragePath, cancellationToken);
            var filename = pdfProcessor.SanitizeFileName(analysis.FileName ?? "student_resume.pdf");
            return (pdfBytes, filename);
        }

        if (string.Equals(recordKind, "resume", StringComparison.Ordinal))
        {
            var resume = await adminRepository.GetStudentResumeAsync(profileId, recordId, cancellationToken);
            if (resume is null || resume.ProfileId != profileId)
            {
                throw new ApiException("Resume not found for this student.", StatusCodes.Status404NotFound, "RESUME_NOT_FOUND");
            }

            if (!string.IsNullOrWhiteSpace(resume.StoragePath))
            {
                var pdfBytes = await storageService.DownloadPrivateResumePdfAsync(resume.StoragePath, cancellationToken);
                var filename = pdfProcessor.SanitizeFileName(resume.FileName ?? resume.Title ?? "student_resume.pdf");
                return (pdfBytes, filename);
            }

            var content = DeserializeResumeContent(resume.Content);
            var title = string.IsNullOrWhiteSpace(resume.Title) ? "Student_Resume" : resume.Title;
            var template = string.IsNullOrWhiteSpace(resume.Template) ? "classic" : resume.Template;
            var rendered = pdfProcessor.RenderResumePdf(title, template, content);
            return (rendered, pdfProcessor.SanitizeFileName(title));
        }

        throw new ApiException("Invalid resume record kind.", StatusCodes.Status400BadRequest, "INVALID_RECORD_KIND");
    }

    public async Task<AdminResumePdfMetaDto> GetStudentResumePdfMetaAsync(
        Guid profileId,
        Guid recordId,
        string recordKind,
        CancellationToken cancellationToken = default)
    {
        var (pdfBytes, filename) = await GetStudentResumePdfAsync(profileId, recordId, recordKind, cancellationToken);
        var pageCount = pdfProcessor.GetPdfPageCount(pdfBytes);
        return new AdminResumePdfMetaDto(filename, pageCount);
    }

    public async Task<byte[]> RenderStudentResumePagePngAsync(
        Guid profileId,
        Guid recordId,
        int pageNumber,
        string recordKind,
        double zoom,
        CancellationToken cancellationToken = default)
    {
        var (pdfBytes, _) = await GetStudentResumePdfAsync(profileId, recordId, recordKind, cancellationToken);
        return pdfProcessor.RenderPdfPageToPng(pdfBytes, pageNumber, zoom);
    }

    private static List<AdminStudentSummaryDto> BuildStudentSummaries(AdminSharedDatasetSnapshot dataset)
    {
        var skillsByProf = dataset.Skills
            .Where(s => s.ProfileId.HasValue)
            .GroupBy(s => s.ProfileId!.Value)
            .ToDictionary(g => g.Key, g => g.Count());
        var goalsByProf = dataset.Goals
            .Where(g => g.ProfileId.HasValue)
            .GroupBy(g => g.ProfileId!.Value)
            .ToDictionary(g => g.Key, g => g.Count());
        var goalToProf = dataset.Goals
            .Where(g => g.ProfileId.HasValue)
            .ToDictionary(g => g.Id, g => g.ProfileId!.Value);

        var tasksTotalByProf = new Dictionary<Guid, int>();
        var tasksDoneByProf = new Dictionary<Guid, int>();
        foreach (var t in dataset.Tasks)
        {
            if (!t.GoalId.HasValue || !goalToProf.TryGetValue(t.GoalId.Value, out var pid)) continue;
            tasksTotalByProf[pid] = tasksTotalByProf.GetValueOrDefault(pid) + 1;
            if (t.Status == "Completed")
            {
                tasksDoneByProf[pid] = tasksDoneByProf.GetValueOrDefault(pid) + 1;
            }
        }

        var resumesByProf = dataset.Resumes.GroupBy(r => r.ProfileId).ToDictionary(g => g.Key, g => g.Count());
        var analysesByProf = dataset.ResumeAnalyses.GroupBy(a => a.ProfileId).ToDictionary(g => g.Key, g => g.Count());

        var appsTotalByProf = new Dictionary<Guid, int>();
        var appsInterviewByProf = new Dictionary<Guid, int>();
        var appsOfferByProf = new Dictionary<Guid, int>();
        foreach (var a in dataset.Applications)
        {
            appsTotalByProf[a.ProfileId] = appsTotalByProf.GetValueOrDefault(a.ProfileId) + 1;
            if (a.Status == "Interview") appsInterviewByProf[a.ProfileId] = appsInterviewByProf.GetValueOrDefault(a.ProfileId) + 1;
            else if (a.Status == "Offer") appsOfferByProf[a.ProfileId] = appsOfferByProf.GetValueOrDefault(a.ProfileId) + 1;
        }

        var interviewsDoneByProf = dataset.Interviews
            .Where(i => i.Status == "Completed")
            .GroupBy(i => i.ProfileId)
            .ToDictionary(g => g.Key, g => g.Count());

        var achByProf = dataset.Achievements.GroupBy(a => a.ProfileId).ToDictionary(g => g.Key, g => g.Count());

        return dataset.Profiles
            .OrderByDescending(p => p.CreatedAt)
            .Select(p =>
            {
                var tTotal = tasksTotalByProf.GetValueOrDefault(p.Id);
                var tDone = tasksDoneByProf.GetValueOrDefault(p.Id);
                return new AdminStudentSummaryDto(
                    ProfileId: p.Id.ToString(),
                    FullName: string.IsNullOrWhiteSpace(p.FullName) ? "Unnamed Student" : p.FullName.Trim(),
                    Course: p.Course,
                    Specialization: p.Specialization,
                    GraduationYear: p.GraduationYear,
                    TargetRole: p.TargetRole,
                    ProfileCompletionPct: ComputeProfileCompletionPct(p),
                    SkillsCount: skillsByProf.GetValueOrDefault(p.Id),
                    CareerGoalsCount: goalsByProf.GetValueOrDefault(p.Id),
                    RoadmapTasksTotal: tTotal,
                    RoadmapTasksCompleted: tDone,
                    RoadmapProgressPct: tTotal > 0 ? (int)Math.Round(tDone * 100.0 / tTotal) : 0,
                    ResumesCount: resumesByProf.GetValueOrDefault(p.Id),
                    ResumeAnalysesCount: analysesByProf.GetValueOrDefault(p.Id),
                    ApplicationsCount: appsTotalByProf.GetValueOrDefault(p.Id),
                    InterviewsStageCount: appsInterviewByProf.GetValueOrDefault(p.Id),
                    OffersCount: appsOfferByProf.GetValueOrDefault(p.Id),
                    CompletedMockInterviews: interviewsDoneByProf.GetValueOrDefault(p.Id),
                    AchievementsUnlocked: achByProf.GetValueOrDefault(p.Id),
                    CreatedAt: p.CreatedAt?.ToString("O"));
            })
            .ToList();
    }

    private static int ComputeProfileCompletionPct(StudentProfile profile)
    {
        var completed = 0;
        if (!string.IsNullOrWhiteSpace(profile.FullName)) completed++;
        if (!string.IsNullOrWhiteSpace(profile.Course)) completed++;
        if (!string.IsNullOrWhiteSpace(profile.Specialization)) completed++;
        if (!string.IsNullOrWhiteSpace(profile.TargetRole)) completed++;
        if (profile.GraduationYear.HasValue) completed++;
        if (profile.Interests is { Count: > 0 } && profile.Interests.Any(i => !string.IsNullOrWhiteSpace(i))) completed++;
        return (int)Math.Round(completed * 100.0 / 6.0);
    }

    private static ResumeContentDto DeserializeResumeContent(string? json)
    {
        if (string.IsNullOrWhiteSpace(json)) return new ResumeContentDto();
        try
        {
            return JsonSerializer.Deserialize<ResumeContentDto>(json, SnakeCaseJson) ?? new ResumeContentDto();
        }
        catch
        {
            return new ResumeContentDto();
        }
    }
}
