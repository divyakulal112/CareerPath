using CareerMind.Api.Data;
using CareerMind.Api.Interfaces;
using CareerMind.Api.Models;
using Microsoft.EntityFrameworkCore;

namespace CareerMind.Api.Repositories;

public sealed class TrainingEventRepository(CareerMindDbContext db) : ITrainingEventRepository
{
    public async Task<List<TrainingEvent>> GetEventsAsync(
        string? statusFilter = null,
        string? categoryFilter = null,
        bool ascendingByDate = false,
        CancellationToken cancellationToken = default)
    {
        var query = db.TrainingEvents.AsNoTracking().AsQueryable();

        if (!string.IsNullOrWhiteSpace(statusFilter))
        {
            query = query.Where(e => e.Status == statusFilter);
        }

        if (!string.IsNullOrWhiteSpace(categoryFilter))
        {
            query = query.Where(e => e.Category == categoryFilter);
        }

        query = ascendingByDate
            ? query.OrderBy(e => e.EventDate)
            : query.OrderByDescending(e => e.EventDate);

        return await query.ToListAsync(cancellationToken);
    }

    public async Task<TrainingEvent?> GetEventByIdAsync(
        Guid eventId,
        bool trackChanges = false,
        CancellationToken cancellationToken = default)
    {
        IQueryable<TrainingEvent> query = db.TrainingEvents;
        if (!trackChanges) query = query.AsNoTracking();
        return await query.FirstOrDefaultAsync(e => e.Id == eventId, cancellationToken);
    }

    public async Task<TrainingEvent> CreateEventAsync(TrainingEvent trainingEvent, CancellationToken cancellationToken = default)
    {
        await db.TrainingEvents.AddAsync(trainingEvent, cancellationToken);
        await db.SaveChangesAsync(cancellationToken);
        return trainingEvent;
    }

    public async Task<TrainingEvent> SaveEventAsync(TrainingEvent trainingEvent, CancellationToken cancellationToken = default)
    {
        await db.SaveChangesAsync(cancellationToken);
        return trainingEvent;
    }

    public async Task<List<TrainingEventRegistration>> GetAllRegistrationsAsync(CancellationToken cancellationToken = default)
    {
        return await db.TrainingEventRegistrations
            .AsNoTracking()
            .ToListAsync(cancellationToken);
    }

    public async Task<List<TrainingEventRegistration>> GetRegistrationsByEventIdAsync(
        Guid eventId,
        CancellationToken cancellationToken = default)
    {
        return await db.TrainingEventRegistrations
            .AsNoTracking()
            .Where(r => r.EventId == eventId)
            .OrderByDescending(r => r.RegisteredAt)
            .ToListAsync(cancellationToken);
    }

    public async Task<List<TrainingEventRegistration>> GetRegistrationsByProfileIdAsync(
        Guid profileId,
        CancellationToken cancellationToken = default)
    {
        return await db.TrainingEventRegistrations
            .AsNoTracking()
            .Include(r => r.Event)
            .Where(r => r.ProfileId == profileId)
            .OrderByDescending(r => r.RegisteredAt)
            .ToListAsync(cancellationToken);
    }

    public async Task<TrainingEventRegistration?> GetRegistrationByIdAsync(
        Guid registrationId,
        bool trackChanges = false,
        CancellationToken cancellationToken = default)
    {
        IQueryable<TrainingEventRegistration> query = db.TrainingEventRegistrations;
        if (!trackChanges) query = query.AsNoTracking();
        return await query.FirstOrDefaultAsync(r => r.Id == registrationId, cancellationToken);
    }

    public async Task<TrainingEventRegistration?> GetRegistrationByEventAndProfileAsync(
        Guid eventId,
        Guid profileId,
        bool trackChanges = false,
        CancellationToken cancellationToken = default)
    {
        IQueryable<TrainingEventRegistration> query = db.TrainingEventRegistrations;
        if (!trackChanges) query = query.AsNoTracking();
        return await query.FirstOrDefaultAsync(
            r => r.EventId == eventId && r.ProfileId == profileId,
            cancellationToken);
    }

    public async Task<TrainingEventRegistration> CreateRegistrationAsync(
        TrainingEventRegistration registration,
        CancellationToken cancellationToken = default)
    {
        await db.TrainingEventRegistrations.AddAsync(registration, cancellationToken);
        await db.SaveChangesAsync(cancellationToken);
        return registration;
    }

    public async Task<TrainingEventRegistration> SaveRegistrationAsync(
        TrainingEventRegistration registration,
        CancellationToken cancellationToken = default)
    {
        await db.SaveChangesAsync(cancellationToken);
        return registration;
    }

    public async Task<Dictionary<Guid, StudentProfile>> GetProfileMapAsync(CancellationToken cancellationToken = default)
    {
        var profiles = await db.StudentProfiles.AsNoTracking().ToListAsync(cancellationToken);
        return profiles.ToDictionary(p => p.Id, p => p);
    }
}
