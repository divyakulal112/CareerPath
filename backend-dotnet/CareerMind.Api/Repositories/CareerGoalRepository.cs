using CareerMind.Api.Data;
using CareerMind.Api.Interfaces;
using CareerMind.Api.Models;
using Microsoft.EntityFrameworkCore;

namespace CareerMind.Api.Repositories;

public sealed class CareerGoalRepository(CareerMindDbContext db) : ICareerGoalRepository
{
    public async Task<List<CareerGoal>> GetGoalsByProfileIdAsync(Guid profileId, CancellationToken cancellationToken = default)
    {
        return await db.CareerGoals
            .AsNoTracking()
            .Where(g => g.ProfileId == profileId)
            .OrderByDescending(g => g.CreatedAt)
            .ToListAsync(cancellationToken);
    }

    public async Task<CareerGoal?> GetGoalByIdAsync(
        Guid goalId,
        bool trackChanges = false,
        CancellationToken cancellationToken = default)
    {
        IQueryable<CareerGoal> query = db.CareerGoals;
        if (!trackChanges)
        {
            query = query.AsNoTracking();
        }

        return await query.FirstOrDefaultAsync(g => g.Id == goalId, cancellationToken);
    }

    public async Task<bool> ExistsDuplicateTargetRoleAsync(
        Guid profileId,
        string targetRole,
        Guid? excludeGoalId = null,
        CancellationToken cancellationToken = default)
    {
        var normalized = targetRole.Trim().ToLowerInvariant();
        var query = db.CareerGoals
            .AsNoTracking()
            .Where(g => g.ProfileId == profileId);

        if (excludeGoalId.HasValue)
        {
            query = query.Where(g => g.Id != excludeGoalId.Value);
        }

        return await query.AnyAsync(
            g => g.TargetRole.Trim().ToLower() == normalized,
            cancellationToken);
    }

    public async Task<CareerGoal> CreateGoalAsync(CareerGoal goal, CancellationToken cancellationToken = default)
    {
        await db.CareerGoals.AddAsync(goal, cancellationToken);
        await db.SaveChangesAsync(cancellationToken);
        return goal;
    }

    public async Task<CareerGoal> SaveGoalAsync(CareerGoal goal, CancellationToken cancellationToken = default)
    {
        await db.SaveChangesAsync(cancellationToken);
        return goal;
    }

    public async Task DeleteGoalWithTasksAsync(CareerGoal goal, CancellationToken cancellationToken = default)
    {
        var linkedTasks = await db.RoadmapTasks
            .Where(t => t.GoalId == goal.Id)
            .ToListAsync(cancellationToken);

        if (linkedTasks.Count > 0)
        {
            db.RoadmapTasks.RemoveRange(linkedTasks);
        }

        db.CareerGoals.Remove(goal);
        await db.SaveChangesAsync(cancellationToken);
    }

    public async Task<List<RoadmapTask>> GetTasksByGoalIdAsync(Guid goalId, CancellationToken cancellationToken = default)
    {
        return await db.RoadmapTasks
            .AsNoTracking()
            .Where(t => t.GoalId == goalId)
            .OrderBy(t => t.CreatedAt)
            .ToListAsync(cancellationToken);
    }

    public async Task<List<RoadmapTask>> GetTasksByProfileIdAsync(Guid profileId, CancellationToken cancellationToken = default)
    {
        // Single SQL join query — avoids N+1 queries across goals.
        return await db.RoadmapTasks
            .AsNoTracking()
            .Where(t => t.Goal != null && t.Goal.ProfileId == profileId)
            .OrderBy(t => t.CreatedAt)
            .ToListAsync(cancellationToken);
    }

    public async Task<RoadmapTask?> GetTaskByIdWithGoalAsync(
        Guid taskId,
        bool trackChanges = false,
        CancellationToken cancellationToken = default)
    {
        IQueryable<RoadmapTask> query = db.RoadmapTasks.Include(t => t.Goal);
        if (!trackChanges)
        {
            query = query.AsNoTracking();
        }

        return await query.FirstOrDefaultAsync(t => t.Id == taskId, cancellationToken);
    }

    public async Task<RoadmapTask> CreateTaskAsync(RoadmapTask task, CancellationToken cancellationToken = default)
    {
        await db.RoadmapTasks.AddAsync(task, cancellationToken);
        await db.SaveChangesAsync(cancellationToken);
        return task;
    }

    public async Task<RoadmapTask> SaveTaskAsync(RoadmapTask task, CancellationToken cancellationToken = default)
    {
        await db.SaveChangesAsync(cancellationToken);
        return task;
    }

    public async Task DeleteTaskAsync(RoadmapTask task, CancellationToken cancellationToken = default)
    {
        db.RoadmapTasks.Remove(task);
        await db.SaveChangesAsync(cancellationToken);
    }
}
