namespace CareerMind.Api.Middleware;

/// <summary>
/// Application-level HTTP exception that maps directly to a frontend-compatible
/// <c>{ "detail": "..." }</c> JSON error response.
/// </summary>
public class ApiException : Exception
{
    public ApiException(
        string detail,
        int statusCode = StatusCodes.Status400BadRequest,
        string errorCode = "APPLICATION_ERROR")
        : base(detail)
    {
        Detail = detail;
        StatusCode = statusCode;
        ErrorCode = errorCode;
    }

    public string Detail { get; }

    public int StatusCode { get; }

    public string ErrorCode { get; }
}
