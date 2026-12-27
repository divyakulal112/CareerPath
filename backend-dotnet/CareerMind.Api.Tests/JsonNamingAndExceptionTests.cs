using System.Text.Json;
using CareerMind.Api.Middleware;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging.Abstractions;
using Microsoft.Extensions.Options;

namespace CareerMind.Api.Tests;

public sealed class JsonNamingAndExceptionTests : IClassFixture<WebApplicationFactory<Program>>
{
    private readonly WebApplicationFactory<Program> _factory;

    public JsonNamingAndExceptionTests(WebApplicationFactory<Program> factory)
    {
        _factory = factory;
    }

    private sealed record SampleStudentDto(string FullName, string TargetRole, int GraduationYear);

    [Fact]
    public void MvcJsonOptions_UsesSnakeCaseLowerGlobally()
    {
        using var scope = _factory.Services.CreateScope();
        var jsonOptions = scope.ServiceProvider.GetRequiredService<IOptions<JsonOptions>>().Value;

        Assert.Equal(JsonNamingPolicy.SnakeCaseLower, jsonOptions.JsonSerializerOptions.PropertyNamingPolicy);
        Assert.Equal(JsonNamingPolicy.SnakeCaseLower, jsonOptions.JsonSerializerOptions.DictionaryKeyPolicy);

        var dto = new SampleStudentDto("Aarav Sharma", "Backend Engineer", 2026);
        var json = JsonSerializer.Serialize(dto, jsonOptions.JsonSerializerOptions);

        using var doc = JsonDocument.Parse(json);
        Assert.True(doc.RootElement.TryGetProperty("full_name", out var fullName));
        Assert.Equal("Aarav Sharma", fullName.GetString());
        Assert.True(doc.RootElement.TryGetProperty("target_role", out _));
        Assert.True(doc.RootElement.TryGetProperty("graduation_year", out _));
        Assert.False(doc.RootElement.TryGetProperty("fullName", out _));
    }

    [Fact]
    public async Task GlobalExceptionMiddleware_ApiException_ReturnsFrontendCompatibleDetail()
    {
        var middleware = new GlobalExceptionMiddleware(
            _ => throw new ApiException("Student profile not found.", StatusCodes.Status404NotFound, "PROFILE_NOT_FOUND"),
            NullLogger<GlobalExceptionMiddleware>.Instance);

        var context = new DefaultHttpContext();
        context.Response.Body = new MemoryStream();

        await middleware.InvokeAsync(context);

        Assert.Equal(StatusCodes.Status404NotFound, context.Response.StatusCode);

        context.Response.Body.Position = 0;
        using var doc = await JsonDocument.ParseAsync(context.Response.Body);
        Assert.Equal("Student profile not found.", doc.RootElement.GetProperty("detail").GetString());
        Assert.Equal("PROFILE_NOT_FOUND", doc.RootElement.GetProperty("error").GetProperty("code").GetString());
        Assert.Equal("Student profile not found.", doc.RootElement.GetProperty("error").GetProperty("message").GetString());
    }

    [Fact]
    public async Task GlobalExceptionMiddleware_UnhandledException_HidesInternalDetailsAndStackTrace()
    {
        const string sensitiveInternalMessage = "Sensitive internal secret details that must never leak";
        var middleware = new GlobalExceptionMiddleware(
            _ => throw new InvalidOperationException(sensitiveInternalMessage),
            NullLogger<GlobalExceptionMiddleware>.Instance);

        var context = new DefaultHttpContext();
        context.Response.Body = new MemoryStream();

        await middleware.InvokeAsync(context);

        Assert.Equal(StatusCodes.Status500InternalServerError, context.Response.StatusCode);

        context.Response.Body.Position = 0;
        var rawBody = await new StreamReader(context.Response.Body).ReadToEndAsync();
        Assert.DoesNotContain(sensitiveInternalMessage, rawBody, StringComparison.OrdinalIgnoreCase);
        Assert.DoesNotContain("InvalidOperationException", rawBody, StringComparison.OrdinalIgnoreCase);

        using var doc = JsonDocument.Parse(rawBody);
        Assert.Equal("An unexpected internal error occurred.", doc.RootElement.GetProperty("detail").GetString());
        Assert.Equal("INTERNAL_SERVER_ERROR", doc.RootElement.GetProperty("error").GetProperty("code").GetString());
    }

    [Fact]
    public async Task HealthEndpoints_And_CorsPolicy_WorkAsExpected()
    {
        var client = _factory.CreateClient();

        var rootResp = await client.GetAsync("/");
        rootResp.EnsureSuccessStatusCode();
        using (var doc = JsonDocument.Parse(await rootResp.Content.ReadAsStringAsync()))
        {
            Assert.Equal("running", doc.RootElement.GetProperty("status").GetString());
        }

        var healthResp = await client.GetAsync("/health");
        healthResp.EnsureSuccessStatusCode();
        using (var doc = JsonDocument.Parse(await healthResp.Content.ReadAsStringAsync()))
        {
            Assert.Equal("healthy", doc.RootElement.GetProperty("status").GetString());
            Assert.Equal("CareerMind API", doc.RootElement.GetProperty("service").GetString());
        }

        // Allowed origin receives explicit CORS header + credentials
        var allowedReq = new HttpRequestMessage(HttpMethod.Get, "/health");
        allowedReq.Headers.Add("Origin", "http://localhost:5173");
        var allowedResp = await client.SendAsync(allowedReq);
        Assert.True(allowedResp.Headers.TryGetValues("Access-Control-Allow-Origin", out var allowedValues));
        Assert.Contains("http://localhost:5173", allowedValues);

        // Untrusted origin must NOT receive Access-Control-Allow-Origin
        var untrustedReq = new HttpRequestMessage(HttpMethod.Get, "/health");
        untrustedReq.Headers.Add("Origin", "https://untrusted.example.com");
        var untrustedResp = await client.SendAsync(untrustedReq);
        Assert.False(untrustedResp.Headers.Contains("Access-Control-Allow-Origin"));
    }

    [Fact]
    public async Task OpenApiAndSwaggerUi_AreAvailable_WithBearerJwtSecurityScheme()
    {
        var client = _factory.CreateClient();

        // 1. Built-in .NET 10 OpenAPI JSON preserved at /openapi/v1.json
        var openApiResp = await client.GetAsync("/openapi/v1.json");
        openApiResp.EnsureSuccessStatusCode();
        using (var doc = JsonDocument.Parse(await openApiResp.Content.ReadAsStringAsync()))
        {
            Assert.Equal("CareerMind API", doc.RootElement.GetProperty("info").GetProperty("title").GetString());

            var bearer = doc.RootElement
                .GetProperty("components")
                .GetProperty("securitySchemes")
                .GetProperty("Bearer");
            Assert.Equal("http", bearer.GetProperty("type").GetString());
            Assert.Equal("bearer", bearer.GetProperty("scheme").GetString());
            Assert.Equal("JWT", bearer.GetProperty("bearerFormat").GetString());

            var paths = doc.RootElement.GetProperty("paths");
            Assert.True(paths.TryGetProperty("/api/health/database", out _));
            Assert.True(paths.TryGetProperty("/api/profiles/me", out _));
            Assert.True(paths.TryGetProperty("/api/placements/drives", out _));
            Assert.True(paths.TryGetProperty("/api/training-events", out _));
        }

        // 2. Swagger UI available at /swagger and configured with /openapi/v1.json
        var swaggerResp = await client.GetAsync("/swagger/index.html");
        swaggerResp.EnsureSuccessStatusCode();
        Assert.Equal("text/html", swaggerResp.Content.Headers.ContentType?.MediaType);
        var html = await swaggerResp.Content.ReadAsStringAsync();
        Assert.Contains("CareerMind API", html);

        var swaggerJsResp = await client.GetAsync("/swagger/index.js");
        swaggerJsResp.EnsureSuccessStatusCode();
        var js = await swaggerJsResp.Content.ReadAsStringAsync();
        Assert.Contains("/openapi/v1.json", js);
    }
}
