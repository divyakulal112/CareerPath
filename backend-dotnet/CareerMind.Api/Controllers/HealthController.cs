using CareerMind.Api.Data;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Npgsql;

namespace CareerMind.Api.Controllers;

/// <summary>
/// Read-only service and database health checks preserving both the .NET
/// <c>/api/health/database</c> endpoint and the original FastAPI health contract
/// (<c>/</c>, <c>/health</c>, <c>/api/db-health</c>).
/// </summary>
[ApiController]
[AllowAnonymous]
public sealed class HealthController(
    CareerMindDbContext db,
    IHostEnvironment environment,
    ILogger<HealthController> logger) : ControllerBase
{
    private const string ServiceName = "CareerMind API";
    private const string ServiceVersion = "1.0.0";

    /// <summary>
    /// FastAPI-compatible API root status payload.
    /// </summary>
    [HttpGet("/")]
    [ProducesResponseType(StatusCodes.Status200OK)]
    public IActionResult GetRoot() => Ok(new
    {
        message = "Welcome to CareerMind API",
        status = "running",
        version = ServiceVersion
    });

    /// <summary>
    /// FastAPI-compatible application liveness endpoint.
    /// </summary>
    [HttpGet("/health")]
    [ProducesResponseType(StatusCodes.Status200OK)]
    public IActionResult GetHealth() => Ok(new
    {
        status = "healthy",
        service = ServiceName,
        environment = environment.EnvironmentName.ToLowerInvariant(),
        version = ServiceVersion
    });

    /// <summary>
    /// Verifies Supabase PostgreSQL connectivity by running only <c>SELECT 1</c>.
    /// </summary>
    [HttpGet("/api/health/database")]
    [ProducesResponseType(StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status503ServiceUnavailable)]
    public async Task<IActionResult> GetDatabaseHealth(CancellationToken cancellationToken)
    {
        if (!ValidateConnectionString())
        {
            return DatabaseUnavailable();
        }

        try
        {
            await db.Database.OpenConnectionAsync(cancellationToken);

            try
            {
                await using var command = db.Database.GetDbConnection().CreateCommand();
                command.CommandText = "SELECT 1";
                await command.ExecuteScalarAsync(cancellationToken);
            }
            finally
            {
                await db.Database.CloseConnectionAsync();
            }

            return Ok(new { status = "Healthy", database = "Connected" });
        }
        catch (Exception ex) when (!cancellationToken.IsCancellationRequested)
        {
            // Npgsql exception messages do not include the password or full connection string.
            logger.LogError(ex, "Database health check failed ({ExceptionType}).", ex.GetType().Name);
            return DatabaseUnavailable();
        }
    }

    /// <summary>
    /// FastAPI-compatible read-only database connectivity check.
    /// </summary>
    [HttpGet("/api/db-health")]
    [ProducesResponseType(StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status503ServiceUnavailable)]
    public async Task<IActionResult> GetFastApiCompatibleDatabaseHealth(CancellationToken cancellationToken)
    {
        if (!ValidateConnectionString())
        {
            return StatusCode(StatusCodes.Status503ServiceUnavailable, new
            {
                detail = "Database connection check failed"
            });
        }

        try
        {
            var count = await db.StudentProfiles.AsNoTracking().CountAsync(cancellationToken);
            return Ok(new
            {
                status = "connected",
                table = "student_profiles",
                records = count
            });
        }
        catch (Exception ex) when (!cancellationToken.IsCancellationRequested)
        {
            logger.LogError(ex, "Database health check (/api/db-health) failed ({ExceptionType}).", ex.GetType().Name);
            return StatusCode(StatusCodes.Status503ServiceUnavailable, new
            {
                detail = "Database connection check failed"
            });
        }
    }

    private bool ValidateConnectionString()
    {
        var connectionString = db.Database.GetConnectionString();
        if (string.IsNullOrWhiteSpace(connectionString))
        {
            logger.LogError("Database health check failed: ConnectionStrings:Supabase is not configured.");
            return false;
        }

        NpgsqlConnectionStringBuilder csb;
        try
        {
            csb = new NpgsqlConnectionStringBuilder(connectionString);
        }
        catch (ArgumentException ex)
        {
            logger.LogError(ex, "Database health check failed: ConnectionStrings:Supabase has an invalid Npgsql format.");
            return false;
        }

        if (string.IsNullOrWhiteSpace(csb.Host) ||
            string.IsNullOrWhiteSpace(csb.Database) ||
            string.IsNullOrWhiteSpace(csb.Username) ||
            string.IsNullOrWhiteSpace(csb.Password))
        {
            logger.LogError(
                "Database health check failed: ConnectionStrings:Supabase is incomplete. Host={Host}, Port={Port}, Database={Database}, Username={Username}, HasPassword={HasPassword}, SslMode={SslMode}.",
                csb.Host,
                csb.Port,
                csb.Database,
                csb.Username,
                !string.IsNullOrWhiteSpace(csb.Password),
                csb.SslMode);
            return false;
        }

        return true;
    }

    private ObjectResult DatabaseUnavailable() => Problem(
        detail: "The database is currently unavailable.",
        statusCode: StatusCodes.Status503ServiceUnavailable,
        title: "Database Unavailable");
}
