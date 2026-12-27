using CareerMind.Api.Data;
using CareerMind.Api.Interfaces;
using CareerMind.Api.Models;
using Microsoft.EntityFrameworkCore;

namespace CareerMind.Api.Repositories;

public sealed class ApplicationRepository(CareerMindDbContext db) : IApplicationRepository
{
    public async Task<List<StudentApplication>> GetByProfileIdAsync(
        Guid profileId,
        string? statusFilter = null,
        CancellationToken cancellationToken = default)
    {
        var query = db.StudentApplications
            .AsNoTracking()
            .Where(a => a.ProfileId == profileId);

        if (!string.IsNullOrWhiteSpace(statusFilter))
        {
            query = query.Where(a => a.Status == statusFilter);
        }

        return await query
            .OrderByDescending(a => a.UpdatedAt)
            .ToListAsync(cancellationToken);
    }

    public async Task<StudentApplication?> GetOwnedByIdAsync(
        Guid applicationId,
        Guid profileId,
        bool trackChanges = false,
        CancellationToken cancellationToken = default)
    {
        IQueryable<StudentApplication> query = db.StudentApplications;
        if (!trackChanges)
        {
            query = query.AsNoTracking();
        }

        return await query.FirstOrDefaultAsync(
            a => a.Id == applicationId && a.ProfileId == profileId,
            cancellationToken);
    }

    public async Task<bool> ExistsExternalOpportunityAsync(
        Guid profileId,
        string source,
        string externalOpportunityId,
        CancellationToken cancellationToken = default)
    {
        return await db.StudentApplications
            .AsNoTracking()
            .AnyAsync(
                a => a.ProfileId == profileId &&
                     a.Source == source &&
                     a.ExternalOpportunityId == externalOpportunityId,
                cancellationToken);
    }

    public async Task<StudentApplication> CreateAsync(
        StudentApplication application,
        CancellationToken cancellationToken = default)
    {
        await db.StudentApplications.AddAsync(application, cancellationToken);
        await db.SaveChangesAsync(cancellationToken);
        return application;
    }

    public async Task<StudentApplication> SaveAsync(
        StudentApplication application,
        CancellationToken cancellationToken = default)
    {
        await db.SaveChangesAsync(cancellationToken);
        return application;
    }

    public async Task DeleteAsync(
        StudentApplication application,
        CancellationToken cancellationToken = default)
    {
        db.StudentApplications.Remove(application);
        await db.SaveChangesAsync(cancellationToken);
    }
}
