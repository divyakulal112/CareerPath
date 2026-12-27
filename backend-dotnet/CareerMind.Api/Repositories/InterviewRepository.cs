using System.Text.Json;
using CareerMind.Api.Data;
using CareerMind.Api.Interfaces;
using CareerMind.Api.Models;
using Microsoft.EntityFrameworkCore;

namespace CareerMind.Api.Repositories;

public sealed class InterviewRepository(CareerMindDbContext dbContext) : IInterviewRepository
{
    public Task<List<InterviewSession>> GetSessionsByProfileIdAsync(Guid profileId, CancellationToken cancellationToken = default) =>
        dbContext.InterviewSessions
            .AsNoTracking()
            .Where(s => s.ProfileId == profileId)
            .OrderByDescending(s => s.CreatedAt)
            .ToListAsync(cancellationToken);

    public Task<InterviewSession?> GetSessionByIdAsync(Guid sessionId, bool trackChanges = false, CancellationToken cancellationToken = default)
    {
        var query = trackChanges ? dbContext.InterviewSessions : dbContext.InterviewSessions.AsNoTracking();
        return query.FirstOrDefaultAsync(s => s.Id == sessionId, cancellationToken);
    }

    public async Task<InterviewSession> CreateSessionAsync(InterviewSession session, CancellationToken cancellationToken = default)
    {
        dbContext.InterviewSessions.Add(session);
        await dbContext.SaveChangesAsync(cancellationToken);
        return session;
    }

    public async Task<InterviewSession> SaveSessionAsync(InterviewSession session, CancellationToken cancellationToken = default)
    {
        await dbContext.SaveChangesAsync(cancellationToken);
        return session;
    }

    public async Task DeleteSessionAsync(InterviewSession session, CancellationToken cancellationToken = default)
    {
        dbContext.InterviewSessions.Remove(session);
        await dbContext.SaveChangesAsync(cancellationToken);
    }

    public Task<List<InterviewAnswer>> GetAnswersBySessionIdAsync(Guid sessionId, bool trackChanges = false, CancellationToken cancellationToken = default)
    {
        var query = trackChanges ? dbContext.InterviewAnswers : dbContext.InterviewAnswers.AsNoTracking();
        return query
            .Where(a => a.SessionId == sessionId)
            .OrderBy(a => a.QuestionOrder)
            .ToListAsync(cancellationToken);
    }

    public async Task<InterviewAnswer> CreateAnswerAsync(InterviewAnswer answer, CancellationToken cancellationToken = default)
    {
        dbContext.InterviewAnswers.Add(answer);
        await dbContext.SaveChangesAsync(cancellationToken);
        return answer;
    }

    public async Task<InterviewAnswer> SaveAnswerAsync(InterviewAnswer answer, CancellationToken cancellationToken = default)
    {
        await dbContext.SaveChangesAsync(cancellationToken);
        return answer;
    }

    public async Task<List<string>> GetRecentQuestionTextsAsync(
        Guid profileId,
        Guid? excludeSessionId = null,
        int sessionLimit = 4,
        int questionLimit = 24,
        CancellationToken cancellationToken = default)
    {
        var sessionIds = await dbContext.InterviewSessions
            .AsNoTracking()
            .Where(s => s.ProfileId == profileId && (!excludeSessionId.HasValue || s.Id != excludeSessionId.Value))
            .OrderByDescending(s => s.CreatedAt)
            .Select(s => s.Id)
            .Take(sessionLimit)
            .ToListAsync(cancellationToken);

        if (sessionIds.Count == 0)
        {
            return [];
        }

        var rawQuestions = await dbContext.InterviewAnswers
            .AsNoTracking()
            .Where(a => sessionIds.Contains(a.SessionId))
            .OrderByDescending(a => a.CreatedAt)
            .Select(a => a.QuestionText)
            .Take(questionLimit)
            .ToListAsync(cancellationToken);

        var seen = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        var result = new List<string>();
        foreach (var q in rawQuestions)
        {
            var trimmed = (q ?? string.Empty).Trim();
            if (!string.IsNullOrEmpty(trimmed) && seen.Add(trimmed))
            {
                result.Add(trimmed);
            }
        }

        return result;
    }

    public async Task<List<string>> GetStudentResumeProjectSnippetsAsync(
        Guid profileId,
        int maxProjects = 3,
        CancellationToken cancellationToken = default)
    {
        var latestExtracted = await dbContext.ResumeAnalyses
            .AsNoTracking()
            .Where(a => a.ProfileId == profileId)
            .OrderByDescending(a => a.CreatedAt)
            .Select(a => a.ExtractedData)
            .FirstOrDefaultAsync(cancellationToken);

        if (string.IsNullOrWhiteSpace(latestExtracted))
        {
            return [];
        }

        try
        {
            using var doc = JsonDocument.Parse(latestExtracted);
            if (!doc.RootElement.TryGetProperty("projects", out var projectsEl) || projectsEl.ValueKind != JsonValueKind.Array)
            {
                return [];
            }

            var snippets = new List<string>();
            foreach (var item in projectsEl.EnumerateArray())
            {
                var str = item.ValueKind == JsonValueKind.String ? item.GetString()?.Trim() : item.ToString().Trim();
                if (!string.IsNullOrWhiteSpace(str))
                {
                    snippets.Add(str.Length > 120 ? str[..120] : str);
                    if (snippets.Count >= maxProjects)
                    {
                        break;
                    }
                }
            }

            return snippets;
        }
        catch
        {
            return [];
        }
    }
}
