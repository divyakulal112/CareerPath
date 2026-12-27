using System.Text.Json;
using CareerMind.Api.DTOs;
using CareerMind.Api.Models;

namespace CareerMind.Api.Interfaces;

public interface ITrainingEventRepository
{
    Task<List<TrainingEvent>> GetEventsAsync(
        string? statusFilter = null,
        string? categoryFilter = null,
        bool ascendingByDate = false,
        CancellationToken cancellationToken = default);
    Task<TrainingEvent?> GetEventByIdAsync(Guid eventId, bool trackChanges = false, CancellationToken cancellationToken = default);
    Task<TrainingEvent> CreateEventAsync(TrainingEvent trainingEvent, CancellationToken cancellationToken = default);
    Task<TrainingEvent> SaveEventAsync(TrainingEvent trainingEvent, CancellationToken cancellationToken = default);

    Task<List<TrainingEventRegistration>> GetAllRegistrationsAsync(CancellationToken cancellationToken = default);
    Task<List<TrainingEventRegistration>> GetRegistrationsByEventIdAsync(Guid eventId, CancellationToken cancellationToken = default);
    Task<List<TrainingEventRegistration>> GetRegistrationsByProfileIdAsync(Guid profileId, CancellationToken cancellationToken = default);
    Task<TrainingEventRegistration?> GetRegistrationByIdAsync(Guid registrationId, bool trackChanges = false, CancellationToken cancellationToken = default);
    Task<TrainingEventRegistration?> GetRegistrationByEventAndProfileAsync(
        Guid eventId,
        Guid profileId,
        bool trackChanges = false,
        CancellationToken cancellationToken = default);
    Task<TrainingEventRegistration> CreateRegistrationAsync(TrainingEventRegistration registration, CancellationToken cancellationToken = default);
    Task<TrainingEventRegistration> SaveRegistrationAsync(TrainingEventRegistration registration, CancellationToken cancellationToken = default);

    Task<Dictionary<Guid, StudentProfile>> GetProfileMapAsync(CancellationToken cancellationToken = default);
}

public interface ITrainingEventService
{
    // Admin operations
    Task<TrainingDashboardSummaryDto> GetAdminDashboardAsync(CancellationToken cancellationToken = default);
    Task<List<TrainingEventItemDto>> ListAdminEventsAsync(
        string? statusFilter = null,
        string? categoryFilter = null,
        CancellationToken cancellationToken = default);
    Task<TrainingEventItemDto> CreateAdminEventAsync(TrainingEventCreateDto payload, CancellationToken cancellationToken = default);
    Task<TrainingEventItemDto> UpdateAdminEventAsync(Guid eventId, JsonElement rawPatchBody, CancellationToken cancellationToken = default);
    Task<TrainingEventItemDto> UpdateAdminEventStatusAsync(Guid eventId, TrainingEventStatusUpdateDto payload, CancellationToken cancellationToken = default);
    Task<List<AdminRegistrationItemDto>> ListEventRegistrationsAsync(
        Guid eventId,
        string? search = null,
        string? registrationStatus = null,
        string? attendanceStatus = null,
        CancellationToken cancellationToken = default);
    Task<AdminRegistrationItemDto> DecideRegistrationAsync(
        Guid registrationId,
        RegistrationDecisionUpdateDto payload,
        CancellationToken cancellationToken = default);
    Task<AdminRegistrationItemDto> MarkAttendanceAsync(
        Guid registrationId,
        AttendanceMarkUpdateDto payload,
        CancellationToken cancellationToken = default);
    Task<List<TrainingEventReportItemDto>> ListReportsSummaryAsync(CancellationToken cancellationToken = default);
    Task<(string CsvContent, string FileName)> ExportAttendanceCsvAsync(
        Guid? eventId = null,
        CancellationToken cancellationToken = default);

    // Student operations
    Task<List<StudentTrainingEventItemDto>> ListStudentPublishedEventsAsync(CancellationToken cancellationToken = default);
    Task<StudentTrainingEventItemDto> GetStudentEventDetailAsync(Guid eventId, CancellationToken cancellationToken = default);
    Task<StudentRegistrationItemDto> RegisterForEventAsync(Guid eventId, CancellationToken cancellationToken = default);
    Task<StudentRegistrationItemDto> CancelMyRegistrationAsync(Guid eventId, CancellationToken cancellationToken = default);
    Task<List<StudentRegistrationItemDto>> ListMyRegistrationsAsync(CancellationToken cancellationToken = default);
}
