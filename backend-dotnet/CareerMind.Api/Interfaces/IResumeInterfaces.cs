using CareerMind.Api.DTOs;
using CareerMind.Api.Models;

namespace CareerMind.Api.Interfaces;

public interface IResumeRepository
{
    Task<List<Resume>> GetResumesByProfileIdAsync(Guid profileId, CancellationToken cancellationToken = default);
    Task<Resume?> GetResumeByIdAsync(Guid resumeId, bool trackChanges = false, CancellationToken cancellationToken = default);
    Task<Resume> CreateResumeAsync(Resume resume, CancellationToken cancellationToken = default);
    Task<Resume> SaveResumeAsync(Resume resume, CancellationToken cancellationToken = default);
    Task DeleteResumeAsync(Resume resume, CancellationToken cancellationToken = default);

    Task<List<ResumeAnalysis>> GetAnalysesByProfileIdAsync(Guid profileId, CancellationToken cancellationToken = default);
    Task<ResumeAnalysis?> GetAnalysisByIdAsync(Guid analysisId, bool trackChanges = false, CancellationToken cancellationToken = default);
    Task<ResumeAnalysis> CreateAnalysisAsync(ResumeAnalysis analysis, CancellationToken cancellationToken = default);
    Task DeleteAnalysisAsync(ResumeAnalysis analysis, CancellationToken cancellationToken = default);
}

public interface ISupabaseStorageService
{
    Task<(string? StoragePath, bool StorageSaved)> UploadPrivateResumePdfAsync(
        Guid userId,
        string sanitizedFileName,
        byte[] fileBytes,
        CancellationToken cancellationToken = default);

    Task<bool> DeletePrivateResumePdfAsync(
        string storagePath,
        CancellationToken cancellationToken = default);

    Task<byte[]> DownloadPrivateResumePdfAsync(
        string storagePath,
        CancellationToken cancellationToken = default);
}

public interface IPdfResumeProcessor
{
    (string RawText, int PageCount) ExtractTextFromPdf(byte[] fileBytes);
    ExtractedResumeDataDto ParseResumeText(string rawText, int pageCount);
    (List<string> MissingSections, List<string> UnclearItems, List<string> Suggestions) EvaluateResumeQuality(
        ExtractedResumeDataDto extracted,
        string rawText);
    CareerMatchResultDto MatchResumeToRole(IEnumerable<string> skills, string targetRole);
    string PrepareResumeTextForLlm(string rawText, int maxChars = 6000);
    byte[] RenderResumePdf(string title, string template, ResumeContentDto content);
    int GetPdfPageCount(byte[] pdfBytes);
    byte[] RenderPdfPageToPng(byte[] pdfBytes, int pageNumber, double zoom = 1.0);
    string SanitizeFileName(string fileName);
}

public interface IGeminiResumeClient
{
    bool IsConfigured { get; }
    string ConfiguredProvider { get; }
    string ConfiguredModel { get; }
    int RequestTimeoutMs { get; }

    Task<GeminiAnalysisBlockDto> AnalyzeResumeAsync(
        string rawText,
        string? targetRole,
        CancellationToken cancellationToken = default);
}

public interface IResumeAnalysisJobManager
{
    Task<ResumeAnalysisJobDataDto> StartJobAsync(
        Guid userId,
        string fileName,
        byte[] fileBytes,
        string? targetRole,
        CancellationToken cancellationToken = default);

    ResumeAnalysisJobDataDto GetJob(Guid userId, Guid jobId);
}

public interface IResumeService
{
    Task<List<ResumeDataDto>> ListMyResumesAsync(CancellationToken cancellationToken = default);
    Task<ResumeDataDto> CreateMyResumeAsync(ResumeCreateDto payload, CancellationToken cancellationToken = default);
    Task<ResumeDataDto> UpdateMyResumeAsync(Guid resumeId, ResumeUpdateDto payload, CancellationToken cancellationToken = default);
    Task<string> DeleteMyResumeAsync(Guid resumeId, CancellationToken cancellationToken = default);
    (byte[] PdfBytes, string FileName) ExportResumePdf(ResumeExportRequestDto payload);
    Task<ResumeAnalysisResultDto> AnalyzeUploadedPdfAsync(
        string fileName,
        byte[] fileBytes,
        string? targetRole,
        CancellationToken cancellationToken = default);
    Task<ResumeAnalysisJobDataDto> StartAsyncAnalysisJobAsync(
        string fileName,
        byte[] fileBytes,
        string? targetRole,
        CancellationToken cancellationToken = default);
    ResumeAnalysisJobDataDto PollAnalysisJob(Guid jobId);
    CareerMatchResultDto MatchRole(CareerMatchRequestDto payload);
    Task<List<SavedAnalysisDataDto>> ListMyAnalysesAsync(CancellationToken cancellationToken = default);
    Task<SavedAnalysisDataDto> SaveMyAnalysisAsync(SaveAnalysisRequestDto payload, CancellationToken cancellationToken = default);
    Task<string> DeleteMyAnalysisAsync(Guid analysisId, CancellationToken cancellationToken = default);
}
