using System.Text.Json;

namespace CareerMind.Api.Middleware;

/// <summary>
/// Centralized exception handler that logs structured diagnostics server-side
/// and returns frontend-compatible <c>{ "detail": "..." }</c> JSON responses
/// without leaking stack traces or internal exception details.
/// </summary>
public sealed class GlobalExceptionMiddleware(
    RequestDelegate next,
    ILogger<GlobalExceptionMiddleware> logger)
{
    private static readonly JsonSerializerOptions JsonOptions = new()
    {
        PropertyNamingPolicy = JsonNamingPolicy.SnakeCaseLower,
        DictionaryKeyPolicy = JsonNamingPolicy.SnakeCaseLower
    };

    public async Task InvokeAsync(HttpContext context)
    {
        try
        {
            await next(context);
        }
        catch (OperationCanceledException) when (context.RequestAborted.IsCancellationRequested)
        {
            logger.LogInformation(
                "Request aborted by client: {Method} {Path} TraceId={TraceId}",
                context.Request.Method,
                context.Request.Path,
                context.TraceIdentifier);
        }
        catch (ApiException ex)
        {
            logger.LogWarning(
                "API exception {StatusCode} ({ErrorCode}) on {Method} {Path} TraceId={TraceId}: {Detail}",
                ex.StatusCode,
                ex.ErrorCode,
                context.Request.Method,
                context.Request.Path,
                context.TraceIdentifier,
                ex.Detail);

            await WriteErrorResponseAsync(context, ex.StatusCode, ex.Detail, ex.ErrorCode);
        }
        catch (Exception ex)
        {
            logger.LogError(
                ex,
                "Unhandled exception ({ExceptionType}) on {Method} {Path} TraceId={TraceId}",
                ex.GetType().Name,
                context.Request.Method,
                context.Request.Path,
                context.TraceIdentifier);

            await WriteErrorResponseAsync(
                context,
                StatusCodes.Status500InternalServerError,
                "An unexpected internal error occurred.",
                "INTERNAL_SERVER_ERROR");
        }
    }

    private static async Task WriteErrorResponseAsync(
        HttpContext context,
        int statusCode,
        string detail,
        string code)
    {
        if (context.Response.HasStarted)
        {
            return;
        }

        context.Response.Clear();
        context.Response.StatusCode = statusCode;
        context.Response.ContentType = "application/json; charset=utf-8";

        var payload = new
        {
            detail,
            error = new
            {
                code,
                message = detail
            }
        };

        await context.Response.WriteAsync(JsonSerializer.Serialize(payload, JsonOptions));
    }
}
