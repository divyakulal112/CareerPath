using System.Text.Json;
using CareerMind.Api.Data;
using CareerMind.Api.Interfaces;
using Microsoft.EntityFrameworkCore;

namespace CareerMind.Api.Repositories;

public sealed class OpportunityRepository(CareerMindDbContext db) : IOpportunityRepository
{
    public async Task<List<string>> GetResumeExtractedSkillsAsync(
        Guid profileId,
        CancellationToken cancellationToken = default)
    {
        var extractedJsonList = await db.ResumeAnalyses
            .AsNoTracking()
            .Where(a => a.ProfileId == profileId)
            .Select(a => a.ExtractedData)
            .ToListAsync(cancellationToken);

        var skills = new List<string>();
        foreach (var json in extractedJsonList)
        {
            if (string.IsNullOrWhiteSpace(json))
            {
                continue;
            }

            try
            {
                using var doc = JsonDocument.Parse(json);
                if (doc.RootElement.ValueKind == JsonValueKind.Object &&
                    doc.RootElement.TryGetProperty("skills", out var skillsEl) &&
                    skillsEl.ValueKind == JsonValueKind.Array)
                {
                    foreach (var item in skillsEl.EnumerateArray())
                    {
                        if (item.ValueKind == JsonValueKind.String)
                        {
                            var val = item.GetString()?.Trim();
                            if (!string.IsNullOrEmpty(val))
                            {
                                skills.Add(val);
                            }
                        }
                    }
                }
            }
            catch (JsonException)
            {
                // Ignore malformed JSONB payloads
            }
        }

        return skills;
    }
}
