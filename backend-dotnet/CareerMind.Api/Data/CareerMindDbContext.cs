
using Microsoft.EntityFrameworkCore;

namespace CareerMind.Api.Data;

public class CareerMindDbContext(
    DbContextOptions<CareerMindDbContext> options)
    : DbContext(options)
{
    protected override void OnModelCreating(ModelBuilder modelBuilder)
    {
        base.OnModelCreating(modelBuilder);

        // Existing Supabase table mappings will go here.
        // No migrations or schema modifications.
    }
}
