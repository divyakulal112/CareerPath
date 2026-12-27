using System.Globalization;
using System.Text;
using System.Text.Json;
using CareerMind.Api.DTOs;
using CareerMind.Api.Interfaces;
using CareerMind.Api.Middleware;
using CareerMind.Api.Models;
using CareerMind.Api.Validators;

namespace CareerMind.Api.Services;

public sealed class TrainingEventService(
    ITrainingEventRepository trainingRepository,
    IProfileRepository profileRepository,
    INotificationService notificationService,
    ICurrentUserService currentUser) : ITrainingEventService
{
    private static readonly HashSet<string> ValidCategories = new(StringComparer.Ordinal)
    {
        "Workshop",
        "Technical Training",
        "Seminar",
        "Webinar",
        "Placement Training",
        "Career Guidance",
        "Other"
    };

    private static readonly HashSet<string> ValidEventStatuses = new(StringComparer.Ordinal)
    {
        "Draft",
        "Published",
        "Cancelled",
        "Completed"
    };

    private static readonly HashSet<string> ValidDecisionStatuses = new(StringComparer.Ordinal)
    {
        "Approved",
        "Rejected"
    };

    private static readonly HashSet<string> ValidAttendanceStatuses = new(StringComparer.Ordinal)
    {
        "Present",
        "Absent"
    };

    private static readonly HashSet<string> ActiveRegistrationStatuses = new(StringComparer.Ordinal)
    {
        "Pending",
        "Registered",
        "Approved"
    };

    private static readonly HashSet<string> ConfirmedRegistrationStatuses = new(StringComparer.Ordinal)
    {
        "Registered",
        "Approved"
    };

    // ---------------------------------------------------------
    // Admin Operations
    // ---------------------------------------------------------
    public async Task<TrainingDashboardSummaryDto> GetAdminDashboardAsync(CancellationToken cancellationToken = default)
    {
        var events = await trainingRepository.GetEventsAsync(cancellationToken: cancellationToken);
        var regs = await trainingRepository.GetAllRegistrationsAsync(cancellationToken);

        var today = DateOnly.FromDateTime(DateTime.UtcNow);
        var upcoming = events.Count(e => e.Status == "Published" && e.EventDate >= today);
        var completed = events.Count(e => e.Status == "Completed");
        var activeRegs = regs.Count(r => ActiveRegistrationStatuses.Contains(r.RegistrationStatus));
        var present = regs.Count(r => ConfirmedRegistrationStatuses.Contains(r.RegistrationStatus) && r.AttendanceStatus == "Present");
        var absent = regs.Count(r => ConfirmedRegistrationStatuses.Contains(r.RegistrationStatus) && r.AttendanceStatus == "Absent");
        var marked = present + absent;
        var rate = marked > 0 ? (int)Math.Round((double)present / marked * 100.0, MidpointRounding.ToEven) : 0;

        return new TrainingDashboardSummaryDto(
            TotalEvents: events.Count,
            UpcomingEvents: upcoming,
            CompletedEvents: completed,
            TotalRegistrations: activeRegs,
            TotalPresent: present,
            TotalAbsent: absent,
            AttendanceRatePct: rate);
    }

    public async Task<List<TrainingEventItemDto>> ListAdminEventsAsync(
        string? statusFilter = null,
        string? categoryFilter = null,
        CancellationToken cancellationToken = default)
    {
        string? validatedStatus = null;
        if (!string.IsNullOrWhiteSpace(statusFilter))
        {
            validatedStatus = StudentInputValidator.ValidateAllowedValue(statusFilter, ValidEventStatuses, "status");
        }

        string? validatedCategory = null;
        if (!string.IsNullOrWhiteSpace(categoryFilter))
        {
            validatedCategory = StudentInputValidator.ValidateAllowedValue(categoryFilter, ValidCategories, "category");
        }

        var events = await trainingRepository.GetEventsAsync(
            validatedStatus,
            validatedCategory,
            ascendingByDate: false,
            cancellationToken);
        var regs = await trainingRepository.GetAllRegistrationsAsync(cancellationToken);
        var regsByEvent = regs.GroupBy(r => r.EventId).ToDictionary(g => g.Key, g => g.ToList());

        return events
            .Select(e => ToAdminEventDto(e, regsByEvent.GetValueOrDefault(e.Id, [])))
            .ToList();
    }

    public async Task<TrainingEventItemDto> CreateAdminEventAsync(
        TrainingEventCreateDto payload,
        CancellationToken cancellationToken = default)
    {
        var title = StudentInputValidator.CleanRequiredText(payload.Title, "title", 2, 200);
        var description = StudentInputValidator.CleanOptionalText(payload.Description, "description", 4000);
        var category = StudentInputValidator.ValidateAllowedValue(payload.Category, ValidCategories, "category");
        var speaker = StudentInputValidator.CleanOptionalText(payload.Speaker, "speaker", 160);
        var eventDate = StudentInputValidator.ParseRequiredIsoDate(payload.EventDate, "event_date");
        var startTime = ParseRequiredTime(payload.StartTime, "start_time");
        var endTime = ParseRequiredTime(payload.EndTime, "end_time");
        if (endTime <= startTime)
        {
            throw StudentInputValidator.ValidationError("End time must be after start time.");
        }

        var venueOrLink = StudentInputValidator.CleanOptionalText(payload.VenueOrLink, "venue_or_link", 400);
        if (payload.MaxCapacity < 1 || payload.MaxCapacity > 10000)
        {
            throw StudentInputValidator.ValidationError("max_capacity must be between 1 and 10000.");
        }

        var status = StudentInputValidator.ValidateAllowedValue(payload.Status, ValidEventStatuses, "status");
        var targetCourses = payload.TargetAllStudents
            ? []
            : StudentInputValidator.NormalizeStringList(payload.TargetCourses);

        var now = DateTime.UtcNow;
        var entity = new TrainingEvent
        {
            Title = title,
            Description = description,
            Category = category,
            Speaker = speaker,
            EventDate = eventDate,
            StartTime = startTime,
            EndTime = endTime,
            VenueOrLink = venueOrLink,
            IsOnline = payload.IsOnline,
            MaxCapacity = payload.MaxCapacity,
            RegistrationDeadline = payload.RegistrationDeadline?.ToUniversalTime(),
            RequiresApproval = payload.RequiresApproval,
            TargetAllStudents = payload.TargetAllStudents,
            TargetCourses = targetCourses,
            Status = status,
            CreatedBy = currentUser.UserId,
            CreatedAt = now,
            UpdatedAt = now
        };

        var created = await trainingRepository.CreateEventAsync(entity, cancellationToken);
        if (created.Status == "Published")
        {
            await NotifyEligibleStudentsAsync(created, cancellationToken);
        }

        return ToAdminEventDto(created, []);
    }

    public async Task<TrainingEventItemDto> UpdateAdminEventAsync(
        Guid eventId,
        JsonElement rawPatchBody,
        CancellationToken cancellationToken = default)
    {
        if (rawPatchBody.ValueKind != JsonValueKind.Object)
        {
            throw StudentInputValidator.ValidationError("Request body must be a JSON object.");
        }

        var existing = await trainingRepository.GetEventByIdAsync(eventId, trackChanges: true, cancellationToken)
            ?? throw new ApiException("Training event not found.", StatusCodes.Status404NotFound, "EVENT_NOT_FOUND");

        var nextStart = existing.StartTime;
        var nextEnd = existing.EndTime;

        if (rawPatchBody.TryGetProperty("start_time", out var stEl) && stEl.ValueKind != JsonValueKind.Null)
        {
            nextStart = ParseRequiredTime(stEl.GetString(), "start_time");
        }
        if (rawPatchBody.TryGetProperty("end_time", out var etEl) && etEl.ValueKind != JsonValueKind.Null)
        {
            nextEnd = ParseRequiredTime(etEl.GetString(), "end_time");
        }
        if (nextEnd <= nextStart)
        {
            throw new ApiException("End time must be after start time.", StatusCodes.Status400BadRequest, "INVALID_TIME_RANGE");
        }

        existing.StartTime = nextStart;
        existing.EndTime = nextEnd;

        if (rawPatchBody.TryGetProperty("title", out var titleEl) && titleEl.ValueKind != JsonValueKind.Null)
        {
            existing.Title = StudentInputValidator.CleanRequiredText(titleEl.GetString(), "title", 2, 200);
        }
        if (rawPatchBody.TryGetProperty("description", out var descEl))
        {
            existing.Description = descEl.ValueKind == JsonValueKind.Null
                ? null
                : StudentInputValidator.CleanOptionalText(descEl.GetString(), "description", 4000);
        }
        if (rawPatchBody.TryGetProperty("category", out var catEl) && catEl.ValueKind != JsonValueKind.Null)
        {
            existing.Category = StudentInputValidator.ValidateAllowedValue(catEl.GetString(), ValidCategories, "category");
        }
        if (rawPatchBody.TryGetProperty("speaker", out var spkEl))
        {
            existing.Speaker = spkEl.ValueKind == JsonValueKind.Null
                ? null
                : StudentInputValidator.CleanOptionalText(spkEl.GetString(), "speaker", 160);
        }
        if (rawPatchBody.TryGetProperty("event_date", out var edEl) && edEl.ValueKind != JsonValueKind.Null)
        {
            existing.EventDate = StudentInputValidator.ParseRequiredIsoDate(edEl.GetString(), "event_date");
        }
        if (rawPatchBody.TryGetProperty("venue_or_link", out var vEl))
        {
            existing.VenueOrLink = vEl.ValueKind == JsonValueKind.Null
                ? null
                : StudentInputValidator.CleanOptionalText(vEl.GetString(), "venue_or_link", 400);
        }
        if (rawPatchBody.TryGetProperty("is_online", out var onlineEl) && onlineEl.ValueKind != JsonValueKind.Null)
        {
            existing.IsOnline = onlineEl.GetBoolean();
        }
        if (rawPatchBody.TryGetProperty("max_capacity", out var capEl) && capEl.ValueKind != JsonValueKind.Null)
        {
            if (!capEl.TryGetInt32(out var cap) || cap < 1 || cap > 10000)
            {
                throw StudentInputValidator.ValidationError("max_capacity must be between 1 and 10000.");
            }
            existing.MaxCapacity = cap;
        }
        if (rawPatchBody.TryGetProperty("registration_deadline", out var dlEl))
        {
            if (dlEl.ValueKind == JsonValueKind.Null || string.IsNullOrWhiteSpace(dlEl.GetString()))
            {
                existing.RegistrationDeadline = null;
            }
            else if (DateTimeOffset.TryParse(dlEl.GetString(), CultureInfo.InvariantCulture, DateTimeStyles.AssumeUniversal, out var dto))
            {
                existing.RegistrationDeadline = dto.UtcDateTime;
            }
            else
            {
                throw StudentInputValidator.ValidationError("registration_deadline must be a valid ISO-8601 timestamp.");
            }
        }
        if (rawPatchBody.TryGetProperty("requires_approval", out var reqAppEl) && reqAppEl.ValueKind != JsonValueKind.Null)
        {
            existing.RequiresApproval = reqAppEl.GetBoolean();
        }
        if (rawPatchBody.TryGetProperty("target_all_students", out var allEl) && allEl.ValueKind != JsonValueKind.Null)
        {
            existing.TargetAllStudents = allEl.GetBoolean();
            if (existing.TargetAllStudents)
            {
                existing.TargetCourses = [];
            }
        }
        if (rawPatchBody.TryGetProperty("target_courses", out var coursesEl) && coursesEl.ValueKind != JsonValueKind.Null)
        {
            if (coursesEl.ValueKind != JsonValueKind.Array)
            {
                throw StudentInputValidator.ValidationError("target_courses must be an array of strings.");
            }
            if (!existing.TargetAllStudents)
            {
                existing.TargetCourses = StudentInputValidator.NormalizeStringList(
                    coursesEl.EnumerateArray().Where(x => x.ValueKind == JsonValueKind.String).Select(x => x.GetString()!));
            }
        }
        if (rawPatchBody.TryGetProperty("status", out var stStatusEl) && stStatusEl.ValueKind != JsonValueKind.Null)
        {
            existing.Status = StudentInputValidator.ValidateAllowedValue(stStatusEl.GetString(), ValidEventStatuses, "status");
        }

        existing.UpdatedAt = DateTime.UtcNow;
        await trainingRepository.SaveEventAsync(existing, cancellationToken);

        if (existing.Status == "Published")
        {
            await NotifyEligibleStudentsAsync(existing, cancellationToken);
        }

        var regs = await trainingRepository.GetRegistrationsByEventIdAsync(eventId, cancellationToken);
        return ToAdminEventDto(existing, regs);
    }

    public async Task<TrainingEventItemDto> UpdateAdminEventStatusAsync(
        Guid eventId,
        TrainingEventStatusUpdateDto payload,
        CancellationToken cancellationToken = default)
    {
        var validated = StudentInputValidator.ValidateAllowedValue(payload.Status, ValidEventStatuses, "status");
        var json = JsonSerializer.SerializeToElement(new { status = validated });
        return await UpdateAdminEventAsync(eventId, json, cancellationToken);
    }

    public async Task<List<AdminRegistrationItemDto>> ListEventRegistrationsAsync(
        Guid eventId,
        string? search = null,
        string? registrationStatus = null,
        string? attendanceStatus = null,
        CancellationToken cancellationToken = default)
    {
        _ = await trainingRepository.GetEventByIdAsync(eventId, trackChanges: false, cancellationToken)
            ?? throw new ApiException("Training event not found.", StatusCodes.Status404NotFound, "EVENT_NOT_FOUND");

        var regs = await trainingRepository.GetRegistrationsByEventIdAsync(eventId, cancellationToken);
        var profiles = await trainingRepository.GetProfileMapAsync(cancellationToken);

        IEnumerable<TrainingEventRegistration> filtered = regs;
        if (!string.IsNullOrWhiteSpace(registrationStatus))
        {
            filtered = filtered.Where(r => string.Equals(r.RegistrationStatus, registrationStatus.Trim(), StringComparison.Ordinal));
        }
        if (string.Equals(attendanceStatus, "unmarked", StringComparison.OrdinalIgnoreCase))
        {
            filtered = filtered.Where(r => r.AttendanceStatus is null);
        }
        else if (!string.IsNullOrWhiteSpace(attendanceStatus))
        {
            filtered = filtered.Where(r => string.Equals(r.AttendanceStatus, attendanceStatus.Trim(), StringComparison.Ordinal));
        }

        var items = filtered.Select(r => ToAdminRegistrationDto(r, profiles)).ToList();

        if (!string.IsNullOrWhiteSpace(search))
        {
            var needle = search.Trim();
            items = items
                .Where(i =>
                    i.StudentName.Contains(needle, StringComparison.OrdinalIgnoreCase) ||
                    (i.Course?.Contains(needle, StringComparison.OrdinalIgnoreCase) ?? false) ||
                    (i.Specialization?.Contains(needle, StringComparison.OrdinalIgnoreCase) ?? false))
                .ToList();
        }

        return items;
    }

    public async Task<AdminRegistrationItemDto> DecideRegistrationAsync(
        Guid registrationId,
        RegistrationDecisionUpdateDto payload,
        CancellationToken cancellationToken = default)
    {
        var decision = StudentInputValidator.ValidateAllowedValue(
            payload.RegistrationStatus,
            ValidDecisionStatuses,
            "registration_status");

        var reg = await trainingRepository.GetRegistrationByIdAsync(registrationId, trackChanges: true, cancellationToken)
            ?? throw new ApiException("Registration not found.", StatusCodes.Status404NotFound, "REGISTRATION_NOT_FOUND");

        if (reg.RegistrationStatus == "Cancelled")
        {
            throw new ApiException(
                "Cannot approve or reject a registration cancelled by the student.",
                StatusCodes.Status400BadRequest,
                "REGISTRATION_CANCELLED");
        }

        reg.RegistrationStatus = decision;
        reg.UpdatedAt = DateTime.UtcNow;
        await trainingRepository.SaveRegistrationAsync(reg, cancellationToken);

        var ev = await trainingRepository.GetEventByIdAsync(reg.EventId, trackChanges: false, cancellationToken);
        var eventTitle = ev?.Title ?? "Training Event";

        await notificationService.CreateNotificationSafeAsync(
            profileId: reg.ProfileId,
            notificationType: "system",
            title: $"Event Registration {decision}: {eventTitle}",
            message: $"Your registration for '{eventTitle}' has been {decision.ToLowerInvariant()}.",
            actionUrl: "/training-events?tab=registrations",
            dedupeKey: $"training_reg_status:{reg.Id}:{decision}",
            cancellationToken: cancellationToken);

        var profiles = await trainingRepository.GetProfileMapAsync(cancellationToken);
        return ToAdminRegistrationDto(reg, profiles);
    }

    public async Task<AdminRegistrationItemDto> MarkAttendanceAsync(
        Guid registrationId,
        AttendanceMarkUpdateDto payload,
        CancellationToken cancellationToken = default)
    {
        var attendanceStatus = StudentInputValidator.ValidateAllowedValue(
            payload.AttendanceStatus,
            ValidAttendanceStatuses,
            "attendance_status");

        var reg = await trainingRepository.GetRegistrationByIdAsync(registrationId, trackChanges: true, cancellationToken)
            ?? throw new ApiException("Registration not found.", StatusCodes.Status404NotFound, "REGISTRATION_NOT_FOUND");

        if (!ConfirmedRegistrationStatuses.Contains(reg.RegistrationStatus))
        {
            throw new ApiException(
                "Attendance can only be marked for confirmed (Registered or Approved) participants.",
                StatusCodes.Status400BadRequest,
                "REGISTRATION_NOT_CONFIRMED");
        }

        var now = DateTime.UtcNow;
        reg.AttendanceStatus = attendanceStatus;
        reg.AttendanceMarkedAt = now;
        reg.AttendanceMarkedBy = currentUser.UserId;
        reg.UpdatedAt = now;

        await trainingRepository.SaveRegistrationAsync(reg, cancellationToken);

        var profiles = await trainingRepository.GetProfileMapAsync(cancellationToken);
        return ToAdminRegistrationDto(reg, profiles);
    }

    public async Task<List<TrainingEventReportItemDto>> ListReportsSummaryAsync(
        CancellationToken cancellationToken = default)
    {
        var events = await trainingRepository.GetEventsAsync(ascendingByDate: false, cancellationToken: cancellationToken);
        var regs = await trainingRepository.GetAllRegistrationsAsync(cancellationToken);
        var regsByEvent = regs.GroupBy(r => r.EventId).ToDictionary(g => g.Key, g => g.ToList());

        return events.Select(e =>
        {
            var eregs = regsByEvent.GetValueOrDefault(e.Id, []);
            var activeCount = eregs.Count(r => ActiveRegistrationStatuses.Contains(r.RegistrationStatus));
            var confirmed = eregs.Where(r => ConfirmedRegistrationStatuses.Contains(r.RegistrationStatus)).ToList();
            var pendingCount = eregs.Count(r => r.RegistrationStatus == "Pending");
            var presentCount = confirmed.Count(r => r.AttendanceStatus == "Present");
            var absentCount = confirmed.Count(r => r.AttendanceStatus == "Absent");
            var unmarkedCount = confirmed.Count - (presentCount + absentCount);
            var marked = presentCount + absentCount;
            var pct = marked > 0 ? (int)Math.Round((double)presentCount / marked * 100.0, MidpointRounding.ToEven) : 0;

            return new TrainingEventReportItemDto(
                EventId: e.Id.ToString(),
                Title: e.Title,
                Category: e.Category,
                EventDate: e.EventDate.ToString("yyyy-MM-dd"),
                Status: e.Status,
                MaxCapacity: e.MaxCapacity,
                TotalRegistrations: activeCount,
                ConfirmedCount: confirmed.Count,
                PendingCount: pendingCount,
                PresentCount: presentCount,
                AbsentCount: absentCount,
                UnmarkedCount: unmarkedCount,
                AttendancePct: pct);
        }).ToList();
    }

    public async Task<(string CsvContent, string FileName)> ExportAttendanceCsvAsync(
        Guid? eventId = null,
        CancellationToken cancellationToken = default)
    {
        var sb = new StringBuilder();

        if (eventId.HasValue)
        {
            var ev = await trainingRepository.GetEventByIdAsync(eventId.Value, trackChanges: false, cancellationToken)
                ?? throw new ApiException("Training event not found.", StatusCodes.Status404NotFound, "EVENT_NOT_FOUND");

            var regs = await ListEventRegistrationsAsync(eventId.Value, cancellationToken: cancellationToken);
            AppendCsvRow(sb, [
                "Event Title",
                "Event Date",
                "Student Name",
                "Course",
                "Specialization",
                "Graduation Year",
                "Registration Status",
                "Attendance Status",
                "Attendance Marked At",
                "Registered At"
            ]);

            var eventDateStr = ev.EventDate.ToString("yyyy-MM-dd");
            foreach (var r in regs)
            {
                AppendCsvRow(sb, [
                    ev.Title,
                    eventDateStr,
                    r.StudentName,
                    r.Course ?? string.Empty,
                    r.Specialization ?? string.Empty,
                    r.GraduationYear?.ToString(CultureInfo.InvariantCulture) ?? string.Empty,
                    r.RegistrationStatus,
                    r.AttendanceStatus ?? "Unmarked",
                    r.AttendanceMarkedAt ?? string.Empty,
                    r.RegisteredAt ?? string.Empty
                ]);
            }

            return (sb.ToString(), $"event_attendance_{eventId.Value}.csv");
        }

        var reports = await ListReportsSummaryAsync(cancellationToken);
        AppendCsvRow(sb, [
            "Event Title",
            "Category",
            "Event Date",
            "Status",
            "Max Capacity",
            "Active Registrations",
            "Confirmed",
            "Pending",
            "Present",
            "Absent",
            "Unmarked",
            "Attendance Rate (%)"
        ]);

        foreach (var item in reports)
        {
            AppendCsvRow(sb, [
                item.Title,
                item.Category,
                item.EventDate,
                item.Status,
                item.MaxCapacity.ToString(CultureInfo.InvariantCulture),
                item.TotalRegistrations.ToString(CultureInfo.InvariantCulture),
                item.ConfirmedCount.ToString(CultureInfo.InvariantCulture),
                item.PendingCount.ToString(CultureInfo.InvariantCulture),
                item.PresentCount.ToString(CultureInfo.InvariantCulture),
                item.AbsentCount.ToString(CultureInfo.InvariantCulture),
                item.UnmarkedCount.ToString(CultureInfo.InvariantCulture),
                item.AttendancePct.ToString(CultureInfo.InvariantCulture)
            ]);
        }

        return (sb.ToString(), "training_events_attendance_summary.csv");
    }

    // ---------------------------------------------------------
    // Student Operations
    // ---------------------------------------------------------
    public async Task<List<StudentTrainingEventItemDto>> ListStudentPublishedEventsAsync(
        CancellationToken cancellationToken = default)
    {
        var userId = RequireUserId();
        var profile = await profileRepository.GetByUserIdAsync(userId, trackChanges: false, cancellationToken);
        var events = await trainingRepository.GetEventsAsync(
            statusFilter: "Published",
            categoryFilter: null,
            ascendingByDate: true,
            cancellationToken);

        if (events.Count == 0)
        {
            return [];
        }

        var allRegs = await trainingRepository.GetAllRegistrationsAsync(cancellationToken);
        var activeCounts = new Dictionary<Guid, int>();
        var myRegByEvent = new Dictionary<Guid, TrainingEventRegistration>();

        foreach (var r in allRegs)
        {
            if (ActiveRegistrationStatuses.Contains(r.RegistrationStatus))
            {
                activeCounts[r.EventId] = activeCounts.GetValueOrDefault(r.EventId) + 1;
            }
            if (profile is not null && r.ProfileId == profile.Id)
            {
                myRegByEvent[r.EventId] = r;
            }
        }

        return events
            .Select(e => ToStudentEventDto(
                e,
                activeCounts.GetValueOrDefault(e.Id),
                myRegByEvent.GetValueOrDefault(e.Id),
                profile))
            .ToList();
    }

    public async Task<StudentTrainingEventItemDto> GetStudentEventDetailAsync(
        Guid eventId,
        CancellationToken cancellationToken = default)
    {
        var userId = RequireUserId();
        var ev = await trainingRepository.GetEventByIdAsync(eventId, trackChanges: false, cancellationToken);
        if (ev is null || ev.Status == "Draft")
        {
            throw new ApiException("Training event not found.", StatusCodes.Status404NotFound, "EVENT_NOT_FOUND");
        }

        var profile = await profileRepository.GetByUserIdAsync(userId, trackChanges: false, cancellationToken);
        var regs = await trainingRepository.GetRegistrationsByEventIdAsync(eventId, cancellationToken);
        var activeCount = regs.Count(r => ActiveRegistrationStatuses.Contains(r.RegistrationStatus));
        var myReg = profile is not null ? regs.FirstOrDefault(r => r.ProfileId == profile.Id) : null;

        return ToStudentEventDto(ev, activeCount, myReg, profile);
    }

    public async Task<StudentRegistrationItemDto> RegisterForEventAsync(
        Guid eventId,
        CancellationToken cancellationToken = default)
    {
        var userId = RequireUserId();
        var profile = await profileRepository.GetByUserIdAsync(userId, trackChanges: false, cancellationToken)
            ?? throw new ApiException(
                "Please save your Student Profile before registering for an event.",
                StatusCodes.Status400BadRequest,
                "PROFILE_REQUIRED");

        var ev = await trainingRepository.GetEventByIdAsync(eventId, trackChanges: false, cancellationToken)
            ?? throw new ApiException("Training event not found.", StatusCodes.Status404NotFound, "EVENT_NOT_FOUND");

        if (ev.Status != "Published")
        {
            throw new ApiException(
                "This event is not open for registration.",
                StatusCodes.Status400BadRequest,
                "EVENT_NOT_OPEN");
        }

        if (PlacementEligibilityEvaluator.IsDeadlinePassed(ev.RegistrationDeadline))
        {
            throw new ApiException(
                "The registration deadline for this event has passed.",
                StatusCodes.Status400BadRequest,
                "DEADLINE_PASSED");
        }

        var eligibility = EvaluateStudentEventEligibility(profile.Course, ev);
        if (!eligibility.IsEligible)
        {
            throw new ApiException(
                eligibility.Reason ?? "You are not eligible for this training event.",
                StatusCodes.Status403Forbidden,
                "INELIGIBLE");
        }

        var eventRegs = await trainingRepository.GetRegistrationsByEventIdAsync(eventId, cancellationToken);
        var existingMine = await trainingRepository.GetRegistrationByEventAndProfileAsync(
            eventId,
            profile.Id,
            trackChanges: true,
            cancellationToken);

        if (existingMine is not null && existingMine.RegistrationStatus != "Cancelled")
        {
            throw new ApiException(
                "You are already registered for this event.",
                StatusCodes.Status409Conflict,
                "ALREADY_REGISTERED");
        }

        var activeCount = eventRegs.Count(r => ActiveRegistrationStatuses.Contains(r.RegistrationStatus));
        if (activeCount >= ev.MaxCapacity)
        {
            throw new ApiException(
                "This event has reached maximum participant capacity.",
                StatusCodes.Status400BadRequest,
                "CAPACITY_FULL");
        }

        var initialStatus = ev.RequiresApproval ? "Pending" : "Registered";
        var now = DateTime.UtcNow;

        TrainingEventRegistration saved;
        if (existingMine is not null)
        {
            existingMine.RegistrationStatus = initialStatus;
            existingMine.RegisteredAt = now;
            existingMine.UpdatedAt = now;
            saved = await trainingRepository.SaveRegistrationAsync(existingMine, cancellationToken);
        }
        else
        {
            saved = await trainingRepository.CreateRegistrationAsync(new TrainingEventRegistration
            {
                EventId = eventId,
                ProfileId = profile.Id,
                RegistrationStatus = initialStatus,
                RegisteredAt = now,
                UpdatedAt = now
            }, cancellationToken);
        }

        return ToStudentRegistrationDto(saved, ev);
    }

    public async Task<StudentRegistrationItemDto> CancelMyRegistrationAsync(
        Guid eventId,
        CancellationToken cancellationToken = default)
    {
        var userId = RequireUserId();
        var profile = await profileRepository.GetByUserIdAsync(userId, trackChanges: false, cancellationToken)
            ?? throw new ApiException("Registration not found.", StatusCodes.Status404NotFound, "REGISTRATION_NOT_FOUND");

        var reg = await trainingRepository.GetRegistrationByEventAndProfileAsync(
            eventId,
            profile.Id,
            trackChanges: true,
            cancellationToken)
            ?? throw new ApiException("Registration not found.", StatusCodes.Status404NotFound, "REGISTRATION_NOT_FOUND");

        if (!ActiveRegistrationStatuses.Contains(reg.RegistrationStatus))
        {
            throw new ApiException(
                "This registration cannot be cancelled in its current status.",
                StatusCodes.Status400BadRequest,
                "INVALID_REGISTRATION_STATUS");
        }

        var ev = await trainingRepository.GetEventByIdAsync(eventId, trackChanges: false, cancellationToken)
            ?? throw new ApiException("Training event not found.", StatusCodes.Status404NotFound, "EVENT_NOT_FOUND");

        if (ev.Status is "Completed" or "Cancelled")
        {
            throw new ApiException(
                "Cannot cancel registration for a completed or cancelled event.",
                StatusCodes.Status400BadRequest,
                "EVENT_CLOSED");
        }

        if (reg.AttendanceStatus is not null)
        {
            throw new ApiException(
                "Cannot cancel registration after attendance has been marked.",
                StatusCodes.Status400BadRequest,
                "ATTENDANCE_ALREADY_MARKED");
        }

        reg.RegistrationStatus = "Cancelled";
        reg.UpdatedAt = DateTime.UtcNow;
        var saved = await trainingRepository.SaveRegistrationAsync(reg, cancellationToken);

        return ToStudentRegistrationDto(saved, ev);
    }

    public async Task<List<StudentRegistrationItemDto>> ListMyRegistrationsAsync(
        CancellationToken cancellationToken = default)
    {
        var userId = RequireUserId();
        var profile = await profileRepository.GetByUserIdAsync(userId, trackChanges: false, cancellationToken);
        if (profile is null)
        {
            return [];
        }

        var regs = await trainingRepository.GetRegistrationsByProfileIdAsync(profile.Id, cancellationToken);
        return regs.Select(r => ToStudentRegistrationDto(r, r.Event)).ToList();
    }

    // ---------------------------------------------------------
    // Helpers (CSV Formula-Injection Protection, Eligibility, Parsing)
    // ---------------------------------------------------------
    public static string EscapeCsvField(string? raw)
    {
        var value = raw ?? string.Empty;

        // Protect against spreadsheet formula injection (Excel / Google Sheets / LibreOffice)
        // when cell starts with =, +, -, @, tab, or carriage return (even after leading spaces).
        var trimmedStart = value.TrimStart(' ');
        if (trimmedStart.Length > 0 && trimmedStart[0] is '=' or '+' or '-' or '@' or '\t' or '\r')
        {
            value = "'" + value;
        }

        if (value.IndexOfAny([',', '"', '\r', '\n']) >= 0)
        {
            return "\"" + value.Replace("\"", "\"\"") + "\"";
        }

        return value;
    }

    private static void AppendCsvRow(StringBuilder sb, IEnumerable<string?> fields)
    {
        sb.Append(string.Join(',', fields.Select(EscapeCsvField)));
        sb.Append("\r\n");
    }

    private static StudentEventEligibilityDto EvaluateStudentEventEligibility(
        string? studentCourse,
        TrainingEvent ev)
    {
        var targetCourses = (ev.TargetCourses ?? [])
            .Where(c => !string.IsNullOrWhiteSpace(c))
            .Select(c => c.Trim())
            .ToList();

        if (ev.TargetAllStudents || targetCourses.Count == 0)
        {
            return new StudentEventEligibilityDto(true, null);
        }

        var cleanCourse = (studentCourse ?? string.Empty).Trim();
        var allowed = targetCourses
            .Select(PlacementEligibilityEvaluator.NormalizeCourseLabel)
            .ToHashSet(StringComparer.Ordinal);

        if (string.IsNullOrEmpty(cleanCourse))
        {
            return new StudentEventEligibilityDto(
                false,
                $"Course not set in your profile (open to: {string.Join(", ", targetCourses)}).");
        }

        if (!allowed.Contains(PlacementEligibilityEvaluator.NormalizeCourseLabel(cleanCourse)))
        {
            return new StudentEventEligibilityDto(
                false,
                $"Open to {string.Join(", ", targetCourses)} (your profile lists {cleanCourse}).");
        }

        return new StudentEventEligibilityDto(true, null);
    }

    private async Task NotifyEligibleStudentsAsync(TrainingEvent ev, CancellationToken cancellationToken)
    {
        if (ev.Status != "Published")
        {
            return;
        }

        var profiles = await trainingRepository.GetProfileMapAsync(cancellationToken);
        var dateLabel = ev.EventDate.ToString("MMM dd, yyyy", CultureInfo.InvariantCulture);
        var speakerPart = string.IsNullOrWhiteSpace(ev.Speaker) ? string.Empty : $" by {ev.Speaker.Trim()}";
        var dedupeKey = $"training_event_published:{ev.Id}";
        var actionUrl = $"/training-events?event={ev.Id}";

        foreach (var prof in profiles.Values)
        {
            var elig = EvaluateStudentEventEligibility(prof.Course, ev);
            if (!elig.IsEligible)
            {
                continue;
            }

            await notificationService.CreateNotificationSafeAsync(
                profileId: prof.Id,
                notificationType: "system",
                title: $"{ev.Category}: {ev.Title}",
                message: $"New training event '{ev.Title}'{speakerPart} scheduled for {dateLabel}. View details and register in Training & Events.",
                actionUrl: actionUrl,
                dedupeKey: dedupeKey,
                cancellationToken: cancellationToken);
        }
    }

    private static TimeOnly ParseRequiredTime(string? raw, string fieldName)
    {
        var trimmed = (raw ?? string.Empty).Trim();
        if (TimeOnly.TryParseExact(trimmed, ["HH:mm", "HH:mm:ss", "H:mm", "H:mm:ss"], CultureInfo.InvariantCulture, DateTimeStyles.None, out var parsed))
        {
            return parsed;
        }

        throw StudentInputValidator.ValidationError($"{fieldName} must be a valid HH:mm or HH:mm:ss time.");
    }

    private Guid RequireUserId() =>
        currentUser.UserId ?? throw new ApiException(
            "Authentication required. Missing or invalid Bearer access token.",
            StatusCodes.Status401Unauthorized,
            "UNAUTHORIZED");

    private static TrainingEventItemDto ToAdminEventDto(TrainingEvent ev, List<TrainingEventRegistration> regs)
    {
        var activeCount = regs.Count(r => ActiveRegistrationStatuses.Contains(r.RegistrationStatus));
        var pendingCount = regs.Count(r => r.RegistrationStatus == "Pending");
        var presentCount = regs.Count(r => ConfirmedRegistrationStatuses.Contains(r.RegistrationStatus) && r.AttendanceStatus == "Present");
        var absentCount = regs.Count(r => ConfirmedRegistrationStatuses.Contains(r.RegistrationStatus) && r.AttendanceStatus == "Absent");
        var marked = presentCount + absentCount;
        var rate = marked > 0 ? (int)Math.Round((double)presentCount / marked * 100.0, MidpointRounding.ToEven) : 0;

        return new TrainingEventItemDto(
            Id: ev.Id.ToString(),
            Title: ev.Title,
            Description: ev.Description,
            Category: ev.Category,
            Speaker: ev.Speaker,
            EventDate: ev.EventDate.ToString("yyyy-MM-dd"),
            StartTime: ev.StartTime.ToString("HH:mm"),
            EndTime: ev.EndTime.ToString("HH:mm"),
            VenueOrLink: ev.VenueOrLink,
            IsOnline: ev.IsOnline,
            MaxCapacity: ev.MaxCapacity,
            RegistrationDeadline: ev.RegistrationDeadline?.ToUniversalTime().ToString("O"),
            RequiresApproval: ev.RequiresApproval,
            TargetAllStudents: ev.TargetAllStudents,
            TargetCourses: ev.TargetCourses ?? [],
            Status: ev.Status,
            ActiveRegistrationsCount: activeCount,
            PendingCount: pendingCount,
            PresentCount: presentCount,
            AbsentCount: absentCount,
            AttendanceRatePct: rate,
            CreatedAt: ev.CreatedAt.ToUniversalTime().ToString("O"),
            UpdatedAt: ev.UpdatedAt.ToUniversalTime().ToString("O"));
    }

    private static AdminRegistrationItemDto ToAdminRegistrationDto(
        TrainingEventRegistration reg,
        Dictionary<Guid, StudentProfile> profiles)
    {
        profiles.TryGetValue(reg.ProfileId, out var prof);
        return new AdminRegistrationItemDto(
            Id: reg.Id.ToString(),
            EventId: reg.EventId.ToString(),
            ProfileId: reg.ProfileId.ToString(),
            StudentName: string.IsNullOrWhiteSpace(prof?.FullName) ? "Unnamed Student" : prof.FullName.Trim(),
            Course: prof?.Course,
            Specialization: prof?.Specialization,
            GraduationYear: prof?.GraduationYear,
            RegistrationStatus: reg.RegistrationStatus,
            AttendanceStatus: reg.AttendanceStatus,
            AttendanceMarkedAt: reg.AttendanceMarkedAt?.ToUniversalTime().ToString("O"),
            AttendanceMarkedBy: reg.AttendanceMarkedBy?.ToString(),
            RegisteredAt: reg.RegisteredAt.ToUniversalTime().ToString("O"),
            UpdatedAt: reg.UpdatedAt.ToUniversalTime().ToString("O"));
    }

    private static StudentTrainingEventItemDto ToStudentEventDto(
        TrainingEvent ev,
        int activeCount,
        TrainingEventRegistration? myReg,
        StudentProfile? profile)
    {
        var elig = profile is not null
            ? EvaluateStudentEventEligibility(profile.Course, ev)
            : new StudentEventEligibilityDto(false, "Complete your Student Profile before registering for training events.");

        return new StudentTrainingEventItemDto(
            Id: ev.Id.ToString(),
            Title: ev.Title,
            Description: ev.Description,
            Category: ev.Category,
            Speaker: ev.Speaker,
            EventDate: ev.EventDate.ToString("yyyy-MM-dd"),
            StartTime: ev.StartTime.ToString("HH:mm"),
            EndTime: ev.EndTime.ToString("HH:mm"),
            VenueOrLink: ev.VenueOrLink,
            IsOnline: ev.IsOnline,
            MaxCapacity: ev.MaxCapacity,
            SeatsRemaining: Math.Max(0, ev.MaxCapacity - activeCount),
            RegistrationDeadline: ev.RegistrationDeadline?.ToUniversalTime().ToString("O"),
            IsDeadlinePassed: PlacementEligibilityEvaluator.IsDeadlinePassed(ev.RegistrationDeadline),
            RequiresApproval: ev.RequiresApproval,
            TargetAllStudents: ev.TargetAllStudents,
            TargetCourses: ev.TargetCourses ?? [],
            Status: ev.Status,
            Eligibility: elig,
            MyRegistrationId: myReg?.Id.ToString(),
            MyRegistrationStatus: myReg?.RegistrationStatus,
            MyAttendanceStatus: myReg?.AttendanceStatus,
            MyAttendanceMarkedAt: myReg?.AttendanceMarkedAt?.ToUniversalTime().ToString("O"),
            RegisteredAt: myReg?.RegisteredAt.ToUniversalTime().ToString("O"));
    }

    private static StudentRegistrationItemDto ToStudentRegistrationDto(
        TrainingEventRegistration reg,
        TrainingEvent? ev) => new(
            Id: reg.Id.ToString(),
            EventId: reg.EventId.ToString(),
            Title: ev?.Title ?? "Training Event",
            Category: ev?.Category ?? "Workshop",
            Speaker: ev?.Speaker,
            EventDate: ev?.EventDate.ToString("yyyy-MM-dd") ?? string.Empty,
            StartTime: ev?.StartTime.ToString("HH:mm") ?? string.Empty,
            EndTime: ev?.EndTime.ToString("HH:mm") ?? string.Empty,
            VenueOrLink: ev?.VenueOrLink,
            IsOnline: ev?.IsOnline ?? false,
            EventStatus: ev?.Status ?? "Published",
            RegistrationStatus: reg.RegistrationStatus,
            AttendanceStatus: reg.AttendanceStatus,
            AttendanceMarkedAt: reg.AttendanceMarkedAt?.ToUniversalTime().ToString("O"),
            RegisteredAt: reg.RegisteredAt.ToUniversalTime().ToString("O"));
}
