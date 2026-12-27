using CareerMind.Api.Data;
using CareerMind.Api.Interfaces;
using CareerMind.Api.Models;
using Microsoft.EntityFrameworkCore;

namespace CareerMind.Api.Repositories;

public sealed class ResumeRepository(CareerMindDbContext db) : IResumeRepository
{
    public async Task<List<Resume>> GetResumesByProfileIdAsync(
        Guid profileId,
        CancellationToken cancellationToken = default)
    {
        return await db.Resumes
            .AsNoTracking()
            .Where(r => r.ProfileId == profileId)
            .OrderByDescending(r => r.UpdatedAt)
            .ToListAsync(cancellationToken);
    }

    public async Task<Resume?> GetResumeByIdAsync(
        Guid resumeId,
        bool trackChanges = false,
        CancellationToken cancellationToken = default)
    {
        IQueryable<Resume> query = db.Resumes;
        if (!trackChanges) query = query.AsNoTracking();
        return await query.FirstOrDefaultAsync(r => r.Id == resumeId, cancellationToken);
    }

    public async Task<Resume> CreateResumeAsync(Resume resume, CancellationToken cancellationToken = default)
    {
        await db.Resumes.AddAsync(resume, cancellationToken);
        await db.SaveChangesAsync(cancellationToken);
        return resume;
    }

    public async Task<Resume> SaveResumeAsync(Resume resume, CancellationToken cancellationToken = default)
    {
        await db.SaveChangesAsync(cancellationToken);
        return resume;
    }

    public async Task DeleteResumeAsync(Resume resume, CancellationToken cancellationToken = default)
    {
        db.Resumes.Remove(resume);
        await db.SaveChangesAsync(cancellationToken);
    }

    public async Task<List<ResumeAnalysis>> GetAnalysesByProfileIdAsync(
        Guid profileId,
        CancellationToken cancellationToken = default)
    {
        return await db.ResumeAnalyses
            .AsNoTracking()
            .Where(a => a.ProfileId == profileId)
            .OrderByDescending(a => a.CreatedAt)
            .ToListAsync(cancellationToken);
    }

    public async Task<ResumeAnalysis?> GetAnalysisByIdAsync(
        Guid analysisId,
        bool trackChanges = false,
        CancellationToken cancellationToken = default)
    {
        IQueryable<ResumeAnalysis> query = db.ResumeAnalyses;
        if (!trackChanges) query = query.AsNoTracking();
        return await query.FirstOrDefaultAsync(a => a.Id == analysisId, cancellationToken);
    }

    public async Task<ResumeAnalysis> CreateAnalysisAsync(
        ResumeAnalysis analysis,
        CancellationToken cancellationToken = default)
    {
        await db.ResumeAnalyses.AddAsync(analysis, cancellationToken);
        await db.SaveChangesAsync(cancellationToken);
        return analysis;
    }

    public async Task DeleteAnalysisAsync(ResumeAnalysis analysis, CancellationToken cancellationToken = default)
    {
        db.ResumeAnalyses.Remove(analysis);
        await db.SaveChangesAsync(cancellationToken);
    }
}
