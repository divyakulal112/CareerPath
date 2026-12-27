using System;
using System.Collections.Generic;

namespace CareerMind.Api.Models;

public partial class StudentProfile
{
    public Guid Id { get; set; }

    public string FullName { get; set; } = null!;

    public string? Course { get; set; }

    public string? Specialization { get; set; }

    public int? GraduationYear { get; set; }

    public string? TargetRole { get; set; }

    public List<string>? Interests { get; set; }

    public DateTime? CreatedAt { get; set; }

    public Guid? UserId { get; set; }

    public virtual ICollection<CareerGoal> CareerGoals { get; set; } = new List<CareerGoal>();

    public virtual ICollection<InterviewSession> InterviewSessions { get; set; } = new List<InterviewSession>();

    public virtual ICollection<PlacementDriveApplication> PlacementDriveApplications { get; set; } = new List<PlacementDriveApplication>();

    public virtual ICollection<ResumeAnalysis> ResumeAnalyses { get; set; } = new List<ResumeAnalysis>();

    public virtual ICollection<Resume> Resumes { get; set; } = new List<Resume>();

    public virtual ICollection<StudentAchievement> StudentAchievements { get; set; } = new List<StudentAchievement>();

    public virtual ICollection<StudentApplication> StudentApplications { get; set; } = new List<StudentApplication>();

    public virtual ICollection<StudentNotification> StudentNotifications { get; set; } = new List<StudentNotification>();

    public virtual ICollection<StudentSkill> StudentSkills { get; set; } = new List<StudentSkill>();

    public virtual ICollection<TrainingEventRegistration> TrainingEventRegistrations { get; set; } = new List<TrainingEventRegistration>();
}
