using CareerMind.Api.Data;
using CareerMind.Api.Services;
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
    ResolvedSupabaseConnection resolvedConnection,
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
        catch (PostgresException pgEx) when (!cancellationToken.IsCancellationRequested)
        {
            logger.LogError(
                "Database health check failed with PostgreSQL SqlState={SqlState} Host={Host} Port={Port} SslMode={SslMode}.",
                pgEx.SqlState,
                resolvedConnection.Host,
                resolvedConnection.Port,
                resolvedConnection.SslMode);
            return DatabaseUnavailable();
        }
        catch (Exception ex) when (!cancellationToken.IsCancellationRequested)
        {
            logger.LogError(
                "Database health check failed ({ExceptionType}) Host={Host} Port={Port} SslMode={SslMode} Inner={InnerType}.",
                ex.GetType().Name,
                resolvedConnection.Host,
                resolvedConnection.Port,
                resolvedConnection.SslMode,
                ex.InnerException?.GetType().Name ?? "none");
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
        catch (PostgresException pgEx) when (!cancellationToken.IsCancellationRequested)
        {
            logger.LogError(
                "Database health check (/api/db-health) failed with PostgreSQL SqlState={SqlState} Host={Host} Port={Port}.",
                pgEx.SqlState,
                resolvedConnection.Host,
                resolvedConnection.Port);
            return StatusCode(StatusCodes.Status503ServiceUnavailable, new
            {
                detail = "Database connection check failed"
            });
        }
        catch (Exception ex) when (!cancellationToken.IsCancellationRequested)
        {
            logger.LogError(
                "Database health check (/api/db-health) failed ({ExceptionType}) Host={Host} Port={Port}.",
                ex.GetType().Name,
                resolvedConnection.Host,
                resolvedConnection.Port);
            return StatusCode(StatusCodes.Status503ServiceUnavailable, new
            {
                detail = "Database connection check failed"
            });
        }
    }

    private bool ValidateConnectionString()
    {
        if (resolvedConnection.IsValid)
        {
            return true;
        }

        // Log strictly non-secret configuration diagnostics for Render / cloud troubleshooting
        logger.LogError(
            "Database health check failed: Source={Source} Format={Format} Host={Host} Port={Port} Database={Database} HasUsername={HasUsername} HasPassword={HasPassword} SslMode={SslMode} Reason={Reason}",
            resolvedConnection.SourceKey,
            resolvedConnection.Format,
            resolvedConnection.Host ?? "<missing>",
            resolvedConnection.Port,
            resolvedConnection.Database ?? "<missing>",
            resolvedConnection.HasUsername,
            resolvedConnection.HasPassword,
            resolvedConnection.SslMode,
            resolvedConnection.DiagnosticReason);

        return false;
    }

    private ObjectResult DatabaseUnavailable() => Problem(
        detail: "The database is currently unavailable.",
        statusCode: StatusCodes.Status503ServiceUnavailable,
        title: "Database Unavailable");
}
