using System;
using System.Collections.Generic;
using CareerMind.Api.Models;
using Microsoft.EntityFrameworkCore;

namespace CareerMind.Api.Data;

public partial class CareerMindDbContext : DbContext
{
    public CareerMindDbContext(DbContextOptions<CareerMindDbContext> options)
        : base(options)
    {
    }

    public virtual DbSet<CareerGoal> CareerGoals { get; set; }

    public virtual DbSet<InterviewAnswer> InterviewAnswers { get; set; }

    public virtual DbSet<InterviewSession> InterviewSessions { get; set; }

    public virtual DbSet<PlacementApplicationStatusHistory> PlacementApplicationStatusHistories { get; set; }

    public virtual DbSet<PlacementCompany> PlacementCompanies { get; set; }

    public virtual DbSet<PlacementDrive> PlacementDrives { get; set; }

    public virtual DbSet<PlacementDriveApplication> PlacementDriveApplications { get; set; }

    public virtual DbSet<Resume> Resumes { get; set; }

    public virtual DbSet<ResumeAnalysis> ResumeAnalyses { get; set; }

    public virtual DbSet<RoadmapTask> RoadmapTasks { get; set; }

    public virtual DbSet<StudentAchievement> StudentAchievements { get; set; }

    public virtual DbSet<StudentApplication> StudentApplications { get; set; }

    public virtual DbSet<StudentNotification> StudentNotifications { get; set; }

    public virtual DbSet<StudentProfile> StudentProfiles { get; set; }

    public virtual DbSet<StudentSkill> StudentSkills { get; set; }

    public virtual DbSet<TrainingEvent> TrainingEvents { get; set; }

    public virtual DbSet<TrainingEventRegistration> TrainingEventRegistrations { get; set; }

    public virtual DbSet<UserRole> UserRoles { get; set; }

    protected override void OnModelCreating(ModelBuilder modelBuilder)
    {
        modelBuilder.Entity<CareerGoal>(entity =>
        {
            entity.HasKey(e => e.Id).HasName("career_goals_pkey");

            entity.ToTable("career_goals");

            entity.Property(e => e.Id)
                .HasDefaultValueSql("gen_random_uuid()")
                .HasColumnName("id");
            entity.Property(e => e.CreatedAt)
                .HasDefaultValueSql("now()")
                .HasColumnName("created_at");
            entity.Property(e => e.Description).HasColumnName("description");
            entity.Property(e => e.Industry).HasColumnName("industry");
            entity.Property(e => e.Priority)
                .HasDefaultValueSql("'Medium'::text")
                .HasColumnName("priority");
            entity.Property(e => e.ProfileId).HasColumnName("profile_id");
            entity.Property(e => e.Status)
                .HasDefaultValueSql("'Not Started'::text")
                .HasColumnName("status");
            entity.Property(e => e.TargetDate).HasColumnName("target_date");
            entity.Property(e => e.TargetRole).HasColumnName("target_role");

            entity.HasOne(d => d.Profile).WithMany(p => p.CareerGoals)
                .HasForeignKey(d => d.ProfileId)
                .OnDelete(DeleteBehavior.Cascade)
                .HasConstraintName("career_goals_profile_id_fkey");
        });

        modelBuilder.Entity<InterviewAnswer>(entity =>
        {
            entity.HasKey(e => e.Id).HasName("interview_answers_pkey");

            entity.ToTable("interview_answers");

            entity.HasIndex(e => new { e.SessionId, e.ParentQuestionOrder }, "idx_interview_answers_parent_order").HasFilter("(parent_question_order IS NOT NULL)");

            entity.HasIndex(e => new { e.SessionId, e.QuestionOrder }, "idx_interview_answers_session_order");

            entity.HasIndex(e => new { e.SessionId, e.QuestionOrder }, "interview_answers_session_question_order_unique").IsUnique();

            entity.Property(e => e.Id)
                .HasDefaultValueSql("gen_random_uuid()")
                .HasColumnName("id");
            entity.Property(e => e.AnswerText).HasColumnName("answer_text");
            entity.Property(e => e.AnsweredAt).HasColumnName("answered_at");
            entity.Property(e => e.CreatedAt)
                .HasDefaultValueSql("now()")
                .HasColumnName("created_at");
            entity.Property(e => e.Feedback)
                .HasColumnType("jsonb")
                .HasColumnName("feedback");
            entity.Property(e => e.FeedbackStatus)
                .HasDefaultValueSql("'pending'::text")
                .HasColumnName("feedback_status");
            entity.Property(e => e.IsFollowUp).HasColumnName("is_follow_up");
            entity.Property(e => e.ParentQuestionOrder).HasColumnName("parent_question_order");
            entity.Property(e => e.QuestionCategory).HasColumnName("question_category");
            entity.Property(e => e.QuestionOrder).HasColumnName("question_order");
            entity.Property(e => e.QuestionText).HasColumnName("question_text");
            entity.Property(e => e.SessionId).HasColumnName("session_id");

            entity.HasOne(d => d.Session).WithMany(p => p.InterviewAnswers)
                .HasForeignKey(d => d.SessionId)
                .HasConstraintName("interview_answers_session_id_fkey");
        });

        modelBuilder.Entity<InterviewSession>(entity =>
        {
            entity.HasKey(e => e.Id).HasName("interview_sessions_pkey");

            entity.ToTable("interview_sessions");

            entity.HasIndex(e => new { e.ProfileId, e.CreatedAt }, "idx_interview_sessions_profile_created").IsDescending(false, true);

            entity.HasIndex(e => new { e.ProfileId, e.Status }, "idx_interview_sessions_profile_status");

            entity.Property(e => e.Id)
                .HasDefaultValueSql("gen_random_uuid()")
                .HasColumnName("id");
            entity.Property(e => e.AnsweredQuestions).HasColumnName("answered_questions");
            entity.Property(e => e.CreatedAt)
                .HasDefaultValueSql("now()")
                .HasColumnName("created_at");
            entity.Property(e => e.Difficulty)
                .HasDefaultValueSql("'Intermediate'::text")
                .HasColumnName("difficulty");
            entity.Property(e => e.InterviewType)
                .HasDefaultValueSql("'Mixed'::text")
                .HasColumnName("interview_type");
            entity.Property(e => e.OverallFeedback)
                .HasColumnType("jsonb")
                .HasColumnName("overall_feedback");
            entity.Property(e => e.Persona)
                .HasDefaultValueSql("'Technical Lead'::text")
                .HasColumnName("persona");
            entity.Property(e => e.ProfileId).HasColumnName("profile_id");
            entity.Property(e => e.Status)
                .HasDefaultValueSql("'In Progress'::text")
                .HasColumnName("status");
            entity.Property(e => e.TargetRole).HasColumnName("target_role");
            entity.Property(e => e.TotalQuestions).HasColumnName("total_questions");
            entity.Property(e => e.UpdatedAt)
                .HasDefaultValueSql("now()")
                .HasColumnName("updated_at");

            entity.HasOne(d => d.Profile).WithMany(p => p.InterviewSessions)
                .HasForeignKey(d => d.ProfileId)
                .HasConstraintName("interview_sessions_profile_id_fkey");
        });

        modelBuilder.Entity<PlacementApplicationStatusHistory>(entity =>
        {
            entity.HasKey(e => e.Id).HasName("placement_application_status_history_pkey");

            entity.ToTable("placement_application_status_history");

            entity.HasIndex(e => new { e.ApplicationId, e.ChangedAt }, "idx_placement_app_history_app_changed").IsDescending(false, true);

            entity.Property(e => e.Id)
                .HasDefaultValueSql("gen_random_uuid()")
                .HasColumnName("id");
            entity.Property(e => e.ApplicationId).HasColumnName("application_id");
            entity.Property(e => e.ChangedAt)
                .HasDefaultValueSql("now()")
                .HasColumnName("changed_at");
            entity.Property(e => e.ChangedBy).HasColumnName("changed_by");
            entity.Property(e => e.FromStatus).HasColumnName("from_status");
            entity.Property(e => e.Note).HasColumnName("note");
            entity.Property(e => e.ToStatus).HasColumnName("to_status");

            entity.HasOne(d => d.Application).WithMany(p => p.PlacementApplicationStatusHistories)
                .HasForeignKey(d => d.ApplicationId)
                .HasConstraintName("placement_application_status_history_application_id_fkey");
        });

        modelBuilder.Entity<PlacementCompany>(entity =>
        {
            entity.HasKey(e => e.Id).HasName("placement_companies_pkey");

            entity.ToTable("placement_companies");

            entity.Property(e => e.Id)
                .HasDefaultValueSql("gen_random_uuid()")
                .HasColumnName("id");
            entity.Property(e => e.CreatedAt)
                .HasDefaultValueSql("now()")
                .HasColumnName("created_at");
            entity.Property(e => e.CreatedBy).HasColumnName("created_by");
            entity.Property(e => e.Description).HasColumnName("description");
            entity.Property(e => e.Industry).HasColumnName("industry");
            entity.Property(e => e.Location).HasColumnName("location");
            entity.Property(e => e.Name).HasColumnName("name");
            entity.Property(e => e.UpdatedAt)
                .HasDefaultValueSql("now()")
                .HasColumnName("updated_at");
            entity.Property(e => e.Website).HasColumnName("website");
        });

        modelBuilder.Entity<PlacementDrive>(entity =>
        {
            entity.HasKey(e => e.Id).HasName("placement_drives_pkey");

            entity.ToTable("placement_drives");

            entity.HasIndex(e => new { e.CompanyId, e.Status }, "idx_placement_drives_company_status");

            entity.HasIndex(e => new { e.Status, e.ApplicationDeadline }, "idx_placement_drives_status_deadline");

            entity.Property(e => e.Id)
                .HasDefaultValueSql("gen_random_uuid()")
                .HasColumnName("id");
            entity.Property(e => e.ApplicationDeadline).HasColumnName("application_deadline");
            entity.Property(e => e.CompanyId).HasColumnName("company_id");
            entity.Property(e => e.CreatedAt)
                .HasDefaultValueSql("now()")
                .HasColumnName("created_at");
            entity.Property(e => e.CreatedBy).HasColumnName("created_by");
            entity.Property(e => e.EligibleCourses)
                .HasDefaultValueSql("'{}'::text[]")
                .HasColumnName("eligible_courses");
            entity.Property(e => e.EligibleGraduationYears)
                .HasDefaultValueSql("'{}'::integer[]")
                .HasColumnName("eligible_graduation_years");
            entity.Property(e => e.JobDescription).HasColumnName("job_description");
            entity.Property(e => e.JobTitle).HasColumnName("job_title");
            entity.Property(e => e.Location).HasColumnName("location");
            entity.Property(e => e.MinProfileCompletionPct).HasColumnName("min_profile_completion_pct");
            entity.Property(e => e.RequireResume).HasColumnName("require_resume");
            entity.Property(e => e.RequiredSkills)
                .HasDefaultValueSql("'{}'::text[]")
                .HasColumnName("required_skills");
            entity.Property(e => e.SalaryPackage).HasColumnName("salary_package");
            entity.Property(e => e.Status)
                .HasDefaultValueSql("'Open'::text")
                .HasColumnName("status");
            entity.Property(e => e.UpdatedAt)
                .HasDefaultValueSql("now()")
                .HasColumnName("updated_at");

            entity.HasOne(d => d.Company).WithMany(p => p.PlacementDrives)
                .HasForeignKey(d => d.CompanyId)
                .OnDelete(DeleteBehavior.Restrict)
                .HasConstraintName("placement_drives_company_id_fkey");
        });

        modelBuilder.Entity<PlacementDriveApplication>(entity =>
        {
            entity.HasKey(e => e.Id).HasName("placement_drive_applications_pkey");

            entity.ToTable("placement_drive_applications");

            entity.HasIndex(e => new { e.DriveId, e.Status }, "idx_placement_drive_apps_drive_status");

            entity.HasIndex(e => e.ProfileId, "idx_placement_drive_apps_profile");

            entity.HasIndex(e => new { e.DriveId, e.ProfileId }, "placement_drive_applications_drive_profile_unique").IsUnique();

            entity.Property(e => e.Id)
                .HasDefaultValueSql("gen_random_uuid()")
                .HasColumnName("id");
            entity.Property(e => e.AppliedAt)
                .HasDefaultValueSql("now()")
                .HasColumnName("applied_at");
            entity.Property(e => e.DriveId).HasColumnName("drive_id");
            entity.Property(e => e.Notes).HasColumnName("notes");
            entity.Property(e => e.ProfileId).HasColumnName("profile_id");
            entity.Property(e => e.Status)
                .HasDefaultValueSql("'Applied'::text")
                .HasColumnName("status");
            entity.Property(e => e.UpdatedAt)
                .HasDefaultValueSql("now()")
                .HasColumnName("updated_at");

            entity.HasOne(d => d.Drive).WithMany(p => p.PlacementDriveApplications)
                .HasForeignKey(d => d.DriveId)
                .HasConstraintName("placement_drive_applications_drive_id_fkey");

            entity.HasOne(d => d.Profile).WithMany(p => p.PlacementDriveApplications)
                .HasForeignKey(d => d.ProfileId)
                .HasConstraintName("placement_drive_applications_profile_id_fkey");
        });

        modelBuilder.Entity<Resume>(entity =>
        {
            entity.HasKey(e => e.Id).HasName("resumes_pkey");

            entity.ToTable("resumes");

            entity.Property(e => e.Id)
                .HasDefaultValueSql("gen_random_uuid()")
                .HasColumnName("id");
            entity.Property(e => e.Content)
                .HasDefaultValueSql("'{}'::jsonb")
                .HasColumnType("jsonb")
                .HasColumnName("content");
            entity.Property(e => e.CreatedAt)
                .HasDefaultValueSql("now()")
                .HasColumnName("created_at");
            entity.Property(e => e.FileName).HasColumnName("file_name");
            entity.Property(e => e.ProfileId).HasColumnName("profile_id");
            entity.Property(e => e.SourceType)
                .HasDefaultValueSql("'builder'::text")
                .HasColumnName("source_type");
            entity.Property(e => e.StoragePath).HasColumnName("storage_path");
            entity.Property(e => e.Template)
                .HasDefaultValueSql("'classic'::text")
                .HasColumnName("template");
            entity.Property(e => e.Title).HasColumnName("title");
            entity.Property(e => e.UpdatedAt)
                .HasDefaultValueSql("now()")
                .HasColumnName("updated_at");

            entity.HasOne(d => d.Profile).WithMany(p => p.Resumes)
                .HasForeignKey(d => d.ProfileId)
                .HasConstraintName("resumes_profile_id_fkey");
        });

        modelBuilder.Entity<ResumeAnalysis>(entity =>
        {
            entity.HasKey(e => e.Id).HasName("resume_analyses_pkey");

            entity.ToTable("resume_analyses");

            entity.Property(e => e.Id)
                .HasDefaultValueSql("gen_random_uuid()")
                .HasColumnName("id");
            entity.Property(e => e.AiFeedbackStatus)
                .HasDefaultValueSql("'unconfigured'::text")
                .HasColumnName("ai_feedback_status");
            entity.Property(e => e.CareerMatch)
                .HasColumnType("jsonb")
                .HasColumnName("career_match");
            entity.Property(e => e.CreatedAt)
                .HasDefaultValueSql("now()")
                .HasColumnName("created_at");
            entity.Property(e => e.ExtractedData)
                .HasDefaultValueSql("'{}'::jsonb")
                .HasColumnType("jsonb")
                .HasColumnName("extracted_data");
            entity.Property(e => e.FileName).HasColumnName("file_name");
            entity.Property(e => e.MissingSections)
                .HasDefaultValueSql("'{}'::text[]")
                .HasColumnName("missing_sections");
            entity.Property(e => e.ProfileId).HasColumnName("profile_id");
            entity.Property(e => e.ResumeId).HasColumnName("resume_id");
            entity.Property(e => e.StoragePath).HasColumnName("storage_path");
            entity.Property(e => e.Suggestions)
                .HasDefaultValueSql("'{}'::text[]")
                .HasColumnName("suggestions");
            entity.Property(e => e.TargetRole).HasColumnName("target_role");
            entity.Property(e => e.UnclearItems)
                .HasDefaultValueSql("'{}'::text[]")
                .HasColumnName("unclear_items");

            entity.HasOne(d => d.Profile).WithMany(p => p.ResumeAnalyses)
                .HasForeignKey(d => d.ProfileId)
                .HasConstraintName("resume_analyses_profile_id_fkey");

            entity.HasOne(d => d.Resume).WithMany(p => p.ResumeAnalyses)
                .HasForeignKey(d => d.ResumeId)
                .OnDelete(DeleteBehavior.SetNull)
                .HasConstraintName("resume_analyses_resume_id_fkey");
        });

        modelBuilder.Entity<RoadmapTask>(entity =>
        {
            entity.HasKey(e => e.Id).HasName("roadmap_tasks_pkey");

            entity.ToTable("roadmap_tasks");

            entity.Property(e => e.Id)
                .HasDefaultValueSql("gen_random_uuid()")
                .HasColumnName("id");
            entity.Property(e => e.Category).HasColumnName("category");
            entity.Property(e => e.CreatedAt)
                .HasDefaultValueSql("now()")
                .HasColumnName("created_at");
            entity.Property(e => e.Description).HasColumnName("description");
            entity.Property(e => e.Duration).HasColumnName("duration");
            entity.Property(e => e.GoalId).HasColumnName("goal_id");
            entity.Property(e => e.Status)
                .HasDefaultValueSql("'Not Started'::text")
                .HasColumnName("status");
            entity.Property(e => e.Title).HasColumnName("title");

            entity.HasOne(d => d.Goal).WithMany(p => p.RoadmapTasks)
                .HasForeignKey(d => d.GoalId)
                .OnDelete(DeleteBehavior.Cascade)
                .HasConstraintName("roadmap_tasks_goal_id_fkey");
        });

        modelBuilder.Entity<StudentAchievement>(entity =>
        {
            entity.HasKey(e => e.Id).HasName("student_achievements_pkey");

            entity.ToTable("student_achievements");

            entity.HasIndex(e => new { e.ProfileId, e.UnlockedAt }, "idx_student_achievements_profile_unlocked").IsDescending(false, true);

            entity.HasIndex(e => new { e.ProfileId, e.AchievementKey }, "student_achievements_profile_key_unique").IsUnique();

            entity.Property(e => e.Id)
                .HasDefaultValueSql("gen_random_uuid()")
                .HasColumnName("id");
            entity.Property(e => e.AchievementKey).HasColumnName("achievement_key");
            entity.Property(e => e.Category).HasColumnName("category");
            entity.Property(e => e.Metadata)
                .HasColumnType("jsonb")
                .HasColumnName("metadata");
            entity.Property(e => e.ProfileId).HasColumnName("profile_id");
            entity.Property(e => e.UnlockedAt)
                .HasDefaultValueSql("now()")
                .HasColumnName("unlocked_at");

            entity.HasOne(d => d.Profile).WithMany(p => p.StudentAchievements)
                .HasForeignKey(d => d.ProfileId)
                .HasConstraintName("student_achievements_profile_id_fkey");
        });

        modelBuilder.Entity<StudentApplication>(entity =>
        {
            entity.HasKey(e => e.Id).HasName("student_applications_pkey");

            entity.ToTable("student_applications");

            entity.HasIndex(e => e.ProfileId, "student_applications_profile_idx");

            entity.HasIndex(e => new { e.ProfileId, e.Source, e.ExternalOpportunityId }, "student_applications_unique_external")
                .IsUnique()
                .HasFilter("(external_opportunity_id IS NOT NULL)");

            entity.Property(e => e.Id)
                .HasDefaultValueSql("gen_random_uuid()")
                .HasColumnName("id");
            entity.Property(e => e.AppliedDate).HasColumnName("applied_date");
            entity.Property(e => e.Company).HasColumnName("company");
            entity.Property(e => e.CreatedAt)
                .HasDefaultValueSql("now()")
                .HasColumnName("created_at");
            entity.Property(e => e.DeadlineDate).HasColumnName("deadline_date");
            entity.Property(e => e.ExternalOpportunityId).HasColumnName("external_opportunity_id");
            entity.Property(e => e.Location).HasColumnName("location");
            entity.Property(e => e.Notes).HasColumnName("notes");
            entity.Property(e => e.OpportunityType).HasColumnName("opportunity_type");
            entity.Property(e => e.ProfileId).HasColumnName("profile_id");
            entity.Property(e => e.Skills)
                .HasDefaultValueSql("'{}'::text[]")
                .HasColumnName("skills");
            entity.Property(e => e.Source)
                .HasDefaultValueSql("'Manual'::text")
                .HasColumnName("source");
            entity.Property(e => e.SourceUrl).HasColumnName("source_url");
            entity.Property(e => e.Status)
                .HasDefaultValueSql("'Saved'::text")
                .HasColumnName("status");
            entity.Property(e => e.Title).HasColumnName("title");
            entity.Property(e => e.UpdatedAt)
                .HasDefaultValueSql("now()")
                .HasColumnName("updated_at");
            entity.Property(e => e.WorkMode).HasColumnName("work_mode");

            entity.HasOne(d => d.Profile).WithMany(p => p.StudentApplications)
                .HasForeignKey(d => d.ProfileId)
                .HasConstraintName("student_applications_profile_id_fkey");
        });

        modelBuilder.Entity<StudentNotification>(entity =>
        {
            entity.HasKey(e => e.Id).HasName("student_notifications_pkey");

            entity.ToTable("student_notifications");

            entity.HasIndex(e => new { e.ProfileId, e.DedupeKey }, "idx_student_notifications_profile_dedupe_unique")
                .IsUnique()
                .HasFilter("(dedupe_key IS NOT NULL)");

            entity.HasIndex(e => new { e.ProfileId, e.IsRead, e.CreatedAt }, "idx_student_notifications_profile_read_created").IsDescending(false, false, true);

            entity.Property(e => e.Id)
                .HasDefaultValueSql("gen_random_uuid()")
                .HasColumnName("id");
            entity.Property(e => e.ActionUrl).HasColumnName("action_url");
            entity.Property(e => e.CreatedAt)
                .HasDefaultValueSql("now()")
                .HasColumnName("created_at");
            entity.Property(e => e.DedupeKey).HasColumnName("dedupe_key");
            entity.Property(e => e.IsRead).HasColumnName("is_read");
            entity.Property(e => e.Message).HasColumnName("message");
            entity.Property(e => e.NotificationType).HasColumnName("notification_type");
            entity.Property(e => e.ProfileId).HasColumnName("profile_id");
            entity.Property(e => e.ReadAt).HasColumnName("read_at");
            entity.Property(e => e.Title).HasColumnName("title");

            entity.HasOne(d => d.Profile).WithMany(p => p.StudentNotifications)
                .HasForeignKey(d => d.ProfileId)
                .HasConstraintName("student_notifications_profile_id_fkey");
        });

        modelBuilder.Entity<StudentProfile>(entity =>
        {
            entity.HasKey(e => e.Id).HasName("student_profiles_pkey");

            entity.ToTable("student_profiles");

            entity.HasIndex(e => e.UserId, "student_profiles_user_id_unique")
                .IsUnique()
                .HasFilter("(user_id IS NOT NULL)");

            entity.Property(e => e.Id)
                .HasDefaultValueSql("gen_random_uuid()")
                .HasColumnName("id");
            entity.Property(e => e.Course).HasColumnName("course");
            entity.Property(e => e.CreatedAt)
                .HasDefaultValueSql("now()")
                .HasColumnName("created_at");
            entity.Property(e => e.FullName).HasColumnName("full_name");
            entity.Property(e => e.GraduationYear).HasColumnName("graduation_year");
            entity.Property(e => e.Interests).HasColumnName("interests");
            entity.Property(e => e.Specialization).HasColumnName("specialization");
            entity.Property(e => e.TargetRole).HasColumnName("target_role");
            entity.Property(e => e.UserId).HasColumnName("user_id");
        });

        modelBuilder.Entity<StudentSkill>(entity =>
        {
            entity.HasKey(e => e.Id).HasName("student_skills_pkey");

            entity.ToTable("student_skills");

            entity.Property(e => e.Id)
                .HasDefaultValueSql("gen_random_uuid()")
                .HasColumnName("id");
            entity.Property(e => e.Category).HasColumnName("category");
            entity.Property(e => e.CreatedAt)
                .HasDefaultValueSql("now()")
                .HasColumnName("created_at");
            entity.Property(e => e.Description).HasColumnName("description");
            entity.Property(e => e.Proficiency).HasColumnName("proficiency");
            entity.Property(e => e.ProfileId).HasColumnName("profile_id");
            entity.Property(e => e.SkillName).HasColumnName("skill_name");

            entity.HasOne(d => d.Profile).WithMany(p => p.StudentSkills)
                .HasForeignKey(d => d.ProfileId)
                .OnDelete(DeleteBehavior.Cascade)
                .HasConstraintName("student_skills_profile_id_fkey");
        });

        modelBuilder.Entity<TrainingEvent>(entity =>
        {
            entity.HasKey(e => e.Id).HasName("training_events_pkey");

            entity.ToTable("training_events");

            entity.HasIndex(e => e.Category, "idx_training_events_category");

            entity.HasIndex(e => new { e.Status, e.EventDate }, "idx_training_events_status_date");

            entity.Property(e => e.Id)
                .HasDefaultValueSql("gen_random_uuid()")
                .HasColumnName("id");
            entity.Property(e => e.Category)
                .HasDefaultValueSql("'Workshop'::text")
                .HasColumnName("category");
            entity.Property(e => e.CreatedAt)
                .HasDefaultValueSql("now()")
                .HasColumnName("created_at");
            entity.Property(e => e.CreatedBy).HasColumnName("created_by");
            entity.Property(e => e.Description).HasColumnName("description");
            entity.Property(e => e.EndTime).HasColumnName("end_time");
            entity.Property(e => e.EventDate).HasColumnName("event_date");
            entity.Property(e => e.IsOnline).HasColumnName("is_online");
            entity.Property(e => e.MaxCapacity)
                .HasDefaultValue(100)
                .HasColumnName("max_capacity");
            entity.Property(e => e.RegistrationDeadline).HasColumnName("registration_deadline");
            entity.Property(e => e.RequiresApproval).HasColumnName("requires_approval");
            entity.Property(e => e.Speaker).HasColumnName("speaker");
            entity.Property(e => e.StartTime).HasColumnName("start_time");
            entity.Property(e => e.Status)
                .HasDefaultValueSql("'Draft'::text")
                .HasColumnName("status");
            entity.Property(e => e.TargetAllStudents)
                .HasDefaultValue(true)
                .HasColumnName("target_all_students");
            entity.Property(e => e.TargetCourses)
                .HasDefaultValueSql("'{}'::text[]")
                .HasColumnName("target_courses");
            entity.Property(e => e.Title).HasColumnName("title");
            entity.Property(e => e.UpdatedAt)
                .HasDefaultValueSql("now()")
                .HasColumnName("updated_at");
            entity.Property(e => e.VenueOrLink).HasColumnName("venue_or_link");
        });

        modelBuilder.Entity<TrainingEventRegistration>(entity =>
        {
            entity.HasKey(e => e.Id).HasName("training_event_registrations_pkey");

            entity.ToTable("training_event_registrations");

            entity.HasIndex(e => new { e.EventId, e.RegistrationStatus }, "idx_training_registrations_event_status");

            entity.HasIndex(e => e.ProfileId, "idx_training_registrations_profile");

            entity.HasIndex(e => new { e.EventId, e.ProfileId }, "training_event_registrations_event_profile_unique").IsUnique();

            entity.Property(e => e.Id)
                .HasDefaultValueSql("gen_random_uuid()")
                .HasColumnName("id");
            entity.Property(e => e.AttendanceMarkedAt).HasColumnName("attendance_marked_at");
            entity.Property(e => e.AttendanceMarkedBy).HasColumnName("attendance_marked_by");
            entity.Property(e => e.AttendanceStatus).HasColumnName("attendance_status");
            entity.Property(e => e.EventId).HasColumnName("event_id");
            entity.Property(e => e.ProfileId).HasColumnName("profile_id");
            entity.Property(e => e.RegisteredAt)
                .HasDefaultValueSql("now()")
                .HasColumnName("registered_at");
            entity.Property(e => e.RegistrationStatus)
                .HasDefaultValueSql("'Registered'::text")
                .HasColumnName("registration_status");
            entity.Property(e => e.UpdatedAt)
                .HasDefaultValueSql("now()")
                .HasColumnName("updated_at");

            entity.HasOne(d => d.Event).WithMany(p => p.TrainingEventRegistrations)
                .HasForeignKey(d => d.EventId)
                .HasConstraintName("training_event_registrations_event_id_fkey");

            entity.HasOne(d => d.Profile).WithMany(p => p.TrainingEventRegistrations)
                .HasForeignKey(d => d.ProfileId)
                .HasConstraintName("training_event_registrations_profile_id_fkey");
        });

        modelBuilder.Entity<UserRole>(entity =>
        {
            entity.HasKey(e => e.Id).HasName("user_roles_pkey");

            entity.ToTable("user_roles");

            entity.Property(e => e.Id)
                .ValueGeneratedNever()
                .HasColumnName("id");
            entity.Property(e => e.CreatedAt)
                .HasDefaultValueSql("now()")
                .HasColumnName("created_at");
            entity.Property(e => e.Role).HasColumnName("role");
        });

        OnModelCreatingPartial(modelBuilder);
    }

    partial void OnModelCreatingPartial(ModelBuilder modelBuilder);
}
