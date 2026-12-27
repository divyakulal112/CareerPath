using CareerMind.Api.DTOs;
using CareerMind.Api.Models;

namespace CareerMind.Api.Interfaces;

public sealed record AdminSharedDatasetSnapshot(
    List<StudentProfile> Profiles,
    List<StudentSkill> Skills,
    List<CareerGoal> Goals,
    List<RoadmapTask> Tasks,
    List<Resume> Resumes,
    List<ResumeAnalysis> ResumeAnalyses,
    List<StudentApplication> Applications,
    List<InterviewSession> Interviews,
    List<StudentAchievement> Achievements);

public sealed record AdminStudentDetailSnapshot(
    StudentProfile Profile,
    List<StudentSkill> Skills,
    List<CareerGoal> Goals,
    List<RoadmapTask> Tasks,
    List<Resume> Resumes,
    List<ResumeAnalysis> ResumeAnalyses,
    List<StudentApplication> Applications,
    List<InterviewSession> Interviews,
    List<StudentAchievement> Achievements);

public interface IAdminRepository
{
    Task<AdminSharedDatasetSnapshot> LoadSharedDatasetAsync(CancellationToken cancellationToken = default);
    Task<AdminStudentDetailSnapshot?> LoadStudentDetailSnapshotAsync(Guid profileId, CancellationToken cancellationToken = default);
    Task<bool> ProfileExistsAsync(Guid profileId, CancellationToken cancellationToken = default);
    Task<Resume?> GetStudentResumeAsync(Guid profileId, Guid recordId, CancellationToken cancellationToken = default);
    Task<ResumeAnalysis?> GetStudentResumeAnalysisAsync(Guid profileId, Guid recordId, CancellationToken cancellationToken = default);
}

public interface IAdminService
{
    Task<AdminOverviewDataDto> GetOverviewAsync(CancellationToken cancellationToken = default);
    Task<AdminStudentListDataDto> ListStudentsAsync(
        string? search,
        string? course,
        int? graduationYear,
        string readiness,
        int page,
        int pageSize,
        CancellationToken cancellationToken = default);
    Task<AdminStudentDetailDataDto> GetStudentDetailAsync(Guid profileId, CancellationToken cancellationToken = default);
    Task<(byte[] PdfBytes, string Filename)> GetStudentResumePdfAsync(
        Guid profileId,
        Guid recordId,
        string recordKind,
        CancellationToken cancellationToken = default);
    Task<AdminResumePdfMetaDto> GetStudentResumePdfMetaAsync(
        Guid profileId,
        Guid recordId,
        string recordKind,
        CancellationToken cancellationToken = default);
    Task<byte[]> RenderStudentResumePagePngAsync(
        Guid profileId,
        Guid recordId,
        int pageNumber,
        string recordKind,
        double zoom,
        CancellationToken cancellationToken = default);
}
