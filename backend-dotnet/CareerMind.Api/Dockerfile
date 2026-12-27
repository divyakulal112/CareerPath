# ==============================================================================
# CareerMind – ASP.NET Core 10 Web API Production Dockerfile (Multi-Stage)
# ==============================================================================
# Build context: backend-dotnet/CareerMind.Api
# Example build:
#   docker build -t careermind-api:latest backend-dotnet/CareerMind.Api
#
# Never pass real production secrets as Docker build arguments or bake them into layers.
# Provide secrets at container runtime via environment variables (see .env.example).

# ------------------------------------------------------------------------------
# Stage 1: Build & Publish (Framework-Dependent Release)
# ------------------------------------------------------------------------------
FROM mcr.microsoft.com/dotnet/sdk:10.0 AS build
WORKDIR /src

# Copy project file first for optimal Docker layer caching on restore
COPY CareerMind.Api.csproj ./
RUN dotnet restore CareerMind.Api.csproj

# Copy remaining source files (respecting .dockerignore)
COPY . ./

# Publish framework-dependent Release build (matches .csproj configuration)
RUN dotnet publish CareerMind.Api.csproj \
    -c Release \
    -o /app/publish \
    --no-restore \
    /p:UseAppHost=false

# ------------------------------------------------------------------------------
# Stage 2: Minimal Linux Production Runtime
# ------------------------------------------------------------------------------
FROM mcr.microsoft.com/dotnet/aspnet:10.0 AS runtime
WORKDIR /app

# Install verified Linux native dependencies for:
# - QuestPDF 2026.9.2 (libquestpdf_skia.so, libquestpdf_qpdf.so)
# - PDFtoImage 6.1.0 + bblanchon.PDFium.Linux 160.0.8193 (libpdfium.so)
# - SkiaSharp.NativeAssets.Linux.NoDependencies 4.159.0 (libSkiaSharp.so)
# - System fallback fonts for rendering PDFs that reference non-embedded standard fonts
RUN apt-get update \
    && apt-get install -y --no-install-recommends \
        fontconfig \
        libfontconfig1 \
        libfreetype6 \
        libharfbuzz0b \
        fonts-dejavu-core \
        fonts-liberation \
        ca-certificates \
    && fc-cache -f \
    && rm -rf /var/lib/apt/lists/*

# Copy published application output owned by built-in non-root .NET 'app' user
COPY --from=build --chown=app:app /app/publish ./

# Default production environment and port (Program.cs automatically honors PORT if injected by host)
ENV ASPNETCORE_ENVIRONMENT=Production \
    PORT=8080

EXPOSE 8080

# Run as non-root user provided by mcr.microsoft.com/dotnet/aspnet:10.0
USER app

ENTRYPOINT ["dotnet", "CareerMind.Api.dll"]
