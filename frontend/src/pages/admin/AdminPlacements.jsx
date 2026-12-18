import { useCallback, useEffect, useState } from "react";
import {
  AlertCircle,
  Briefcase,
  Building2,
  CheckCircle2,
  Clock,
  Download,
  Edit3,
  Eye,
  FileText,
  GraduationCap,
  History,
  Plus,
  RefreshCw,
  ShieldCheck,
  UserCheck,
  Users,
  X,
  XCircle,
} from "lucide-react";
import {
  createPlacementCompany,
  createPlacementDrive,
  createPlacementDriveApplication,
  fetchAdminStudentResumePdf,
  getAdminStudentDetail,
  getPlacementCompanies,
  getPlacementDriveApplications,
  getPlacementDriveEligibility,
  getPlacementDrives,
  getPlacementManagementSummary,
  updatePlacementApplicationStatus,
  updatePlacementCompany,
  updatePlacementDrive,
  updatePlacementDriveStatus,
} from "../../services/api";
import AdminResumePdfModal from "../../components/admin/AdminResumePdfModal";

const DRIVE_STATUSES = ["All", "Open", "Closed", "Cancelled"];
const APPLICATION_STATUSES = [
  "Applied",
  "Shortlisted",
  "Interview",
  "Selected",
  "Rejected",
];

function formatDate(iso) {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleDateString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}

function formatDateTime(iso) {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function parseCsvList(raw) {
  return String(raw || "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
}

function parseYearCsv(raw) {
  return String(raw || "")
    .split(",")
    .map((s) => Number(s.trim()))
    .filter((n) => Number.isInteger(n) && n >= 1980 && n <= 2040);
}

const EMPTY_COMPANY_FORM = {
  name: "",
  industry: "",
  location: "",
  website: "",
  description: "",
};

const EMPTY_DRIVE_FORM = {
  company_id: "",
  job_title: "",
  job_description: "",
  location: "",
  salary_package: "",
  eligible_courses_text: "",
  eligible_years_text: "",
  min_profile_completion_pct: 0,
  require_resume: false,
  required_skills_text: "",
  application_deadline: "",
};

export default function AdminPlacements() {
  const [activeTab, setActiveTab] = useState("drives"); // "drives" | "companies" | "applicants"
  const [driveStatusFilter, setDriveStatusFilter] = useState("All");

  // Core data
  const [summary, setSummary] = useState({
    total_companies: 0,
    active_drives: 0,
    total_drives: 0,
    total_applicants: 0,
    selected_students: 0,
  });
  const [companies, setCompanies] = useState([]);
  const [drives, setDrives] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [reloadNonce, setReloadNonce] = useState(0);

  // Selected drive workspace (Applications + Eligibility)
  const [selectedDriveId, setSelectedDriveId] = useState("");
  const [workspaceSubTab, setWorkspaceSubTab] = useState("applications"); // "applications" | "eligibility"
  const [eligibilityFilter, setEligibilityFilter] = useState("all"); // "all" | "eligible" | "ineligible"
  const [driveApps, setDriveApps] = useState([]);
  const [driveEligibility, setDriveEligibility] = useState([]);
  const [workspaceLoading, setWorkspaceLoading] = useState(false);
  const [workspaceError, setWorkspaceError] = useState("");
  const [workspaceNonce, setWorkspaceNonce] = useState(0);
  const [expandedHistoryId, setExpandedHistoryId] = useState("");
  const [statusNotesByApp, setStatusNotesByApp] = useState({});
  const [updatingAppId, setUpdatingAppId] = useState("");
  const [recordingProfileId, setRecordingProfileId] = useState("");
  const [driveStatusUpdatingId, setDriveStatusUpdatingId] = useState("");

  // Company modal
  const [companyModalOpen, setCompanyModalOpen] = useState(false);
  const [editingCompanyId, setEditingCompanyId] = useState("");
  const [companyForm, setCompanyForm] = useState(EMPTY_COMPANY_FORM);
  const [companySaving, setCompanySaving] = useState(false);
  const [companyFormError, setCompanyFormError] = useState("");

  // Drive modal
  const [driveModalOpen, setDriveModalOpen] = useState(false);
  const [editingDriveId, setEditingDriveId] = useState("");
  const [driveForm, setDriveForm] = useState(EMPTY_DRIVE_FORM);
  const [driveSaving, setDriveSaving] = useState(false);
  const [driveFormError, setDriveFormError] = useState("");

  // Applicant Profile & Secure Resume Drawer
  const [drawerProfileId, setDrawerProfileId] = useState("");
  const [drawerDetail, setDrawerDetail] = useState(null);
  const [drawerLoading, setDrawerLoading] = useState(false);
  const [drawerError, setDrawerError] = useState("");
  const [activePdfResume, setActivePdfResume] = useState(null);
  const [downloadingResumeKey, setDownloadingResumeKey] = useState("");

  // Load summary, companies, and drives
  useEffect(() => {
    const controller = new AbortController();
    let isActive = true;

    async function loadCore() {
      setLoading(true);
      setError("");
      try {
        const [sumRes, compRes, driveRes] = await Promise.all([
          getPlacementManagementSummary({ signal: controller.signal }),
          getPlacementCompanies({ signal: controller.signal }),
          getPlacementDrives(
            { status: driveStatusFilter },
            { signal: controller.signal }
          ),
        ]);
        if (!isActive) return;
        setSummary(
          sumRes || {
            total_companies: 0,
            active_drives: 0,
            total_drives: 0,
            total_applicants: 0,
            selected_students: 0,
          }
        );
        setCompanies(compRes);
        setDrives(driveRes);
      } catch (err) {
        if (!isActive || err?.name === "AbortError") return;
        setError(err?.message || "Failed to load Placement Management data.");
      } finally {
        if (isActive) {
          setLoading(false);
        }
      }
    }

    loadCore();
    return () => {
      isActive = false;
      controller.abort();
    };
  }, [driveStatusFilter, reloadNonce]);

  // Load selected drive's applications and eligibility
  useEffect(() => {
    if (!selectedDriveId) return;

    const controller = new AbortController();
    let isActive = true;

    async function loadDriveWorkspace() {
      setWorkspaceLoading(true);
      setWorkspaceError("");
      try {
        const [appsData, eligData] = await Promise.all([
          getPlacementDriveApplications(selectedDriveId, {
            signal: controller.signal,
          }),
          getPlacementDriveEligibility(selectedDriveId, {
            signal: controller.signal,
          }),
        ]);
        if (!isActive) return;
        setDriveApps(appsData);
        setDriveEligibility(eligData);
      } catch (err) {
        if (!isActive || err?.name === "AbortError") return;
        setWorkspaceError(
          err?.message || "Failed to load drive applicants and eligibility."
        );
      } finally {
        if (isActive) {
          setWorkspaceLoading(false);
        }
      }
    }

    loadDriveWorkspace();
    return () => {
      isActive = false;
      controller.abort();
    };
  }, [selectedDriveId, workspaceNonce]);

  // Load applicant profile & resumes drawer
  useEffect(() => {
    if (!drawerProfileId) return;

    const controller = new AbortController();
    let isActive = true;

    async function loadProfile() {
      setDrawerLoading(true);
      setDrawerError("");
      try {
        const data = await getAdminStudentDetail(drawerProfileId, {
          signal: controller.signal,
        });
        if (!isActive) return;
        setDrawerDetail(data || null);
      } catch (err) {
        if (!isActive || err?.name === "AbortError") return;
        setDrawerError(err?.message || "Failed to load student profile.");
      } finally {
        if (isActive) {
          setDrawerLoading(false);
        }
      }
    }

    loadProfile();
    return () => {
      isActive = false;
      controller.abort();
    };
  }, [drawerProfileId]);

  const openStudentDrawer = useCallback((profileId) => {
    setDrawerDetail(null);
    setDrawerError("");
    setActivePdfResume(null);
    setDrawerProfileId(profileId);
  }, []);

  const closeStudentDrawer = useCallback(() => {
    setActivePdfResume(null);
    setDrawerProfileId("");
    setDrawerDetail(null);
    setDrawerError("");
    setDrawerLoading(false);
  }, []);

  const openDriveWorkspace = useCallback((driveId, subTab = "applications") => {
    setSelectedDriveId(driveId);
    setWorkspaceSubTab(subTab);
    setActiveTab("applicants");
    setExpandedHistoryId("");
  }, []);

  // Company modal handlers
  const openAddCompany = () => {
    setEditingCompanyId("");
    setCompanyForm(EMPTY_COMPANY_FORM);
    setCompanyFormError("");
    setCompanyModalOpen(true);
  };

  const openEditCompany = (company) => {
    setEditingCompanyId(company.id);
    setCompanyForm({
      name: company.name || "",
      industry: company.industry || "",
      location: company.location || "",
      website: company.website || "",
      description: company.description || "",
    });
    setCompanyFormError("");
    setCompanyModalOpen(true);
  };

  const handleSaveCompany = async (e) => {
    e.preventDefault();
    if (companyForm.name.trim().length < 2) {
      setCompanyFormError("Company name must be at least 2 characters.");
      return;
    }
    setCompanySaving(true);
    setCompanyFormError("");
    try {
      const payload = {
        name: companyForm.name.trim(),
        industry: companyForm.industry.trim() || null,
        location: companyForm.location.trim() || null,
        website: companyForm.website.trim() || null,
        description: companyForm.description.trim() || null,
      };
      if (editingCompanyId) {
        await updatePlacementCompany(editingCompanyId, payload);
      } else {
        await createPlacementCompany(payload);
      }
      setCompanyModalOpen(false);
      setReloadNonce((n) => n + 1);
    } catch (err) {
      setCompanyFormError(err?.message || "Failed to save company.");
    } finally {
      setCompanySaving(false);
    }
  };

  // Drive modal handlers
  const openAddDrive = () => {
    setEditingDriveId("");
    setDriveForm({
      ...EMPTY_DRIVE_FORM,
      company_id: companies[0]?.id || "",
    });
    setDriveFormError("");
    setDriveModalOpen(true);
  };

  const openEditDrive = (drive) => {
    setEditingDriveId(drive.id);
    const deadlineLocal = drive.application_deadline
      ? String(drive.application_deadline).slice(0, 10)
      : "";
    setDriveForm({
      company_id: drive.company_id || "",
      job_title: drive.job_title || "",
      job_description: drive.job_description || "",
      location: drive.location || "",
      salary_package: drive.salary_package || "",
      eligible_courses_text: (drive.eligible_courses || []).join(", "),
      eligible_years_text: (drive.eligible_graduation_years || []).join(", "),
      min_profile_completion_pct: Number(drive.min_profile_completion_pct || 0),
      require_resume: Boolean(drive.require_resume),
      required_skills_text: (drive.required_skills || []).join(", "),
      application_deadline: deadlineLocal,
    });
    setDriveFormError("");
    setDriveModalOpen(true);
  };

  const handleSaveDrive = async (e) => {
    e.preventDefault();
    if (!driveForm.company_id) {
      setDriveFormError("Please select a company.");
      return;
    }
    if (driveForm.job_title.trim().length < 2) {
      setDriveFormError("Job title must be at least 2 characters.");
      return;
    }
    setDriveSaving(true);
    setDriveFormError("");
    try {
      const payload = {
        company_id: driveForm.company_id,
        job_title: driveForm.job_title.trim(),
        job_description: driveForm.job_description.trim() || null,
        location: driveForm.location.trim() || null,
        salary_package: driveForm.salary_package.trim() || null,
        eligible_courses: parseCsvList(driveForm.eligible_courses_text),
        eligible_graduation_years: parseYearCsv(driveForm.eligible_years_text),
        min_profile_completion_pct: Math.max(
          0,
          Math.min(100, Number(driveForm.min_profile_completion_pct || 0))
        ),
        require_resume: Boolean(driveForm.require_resume),
        required_skills: parseCsvList(driveForm.required_skills_text),
        application_deadline: driveForm.application_deadline
          ? `${driveForm.application_deadline}T23:59:59Z`
          : null,
      };
      if (editingDriveId) {
        await updatePlacementDrive(editingDriveId, payload);
      } else {
        await createPlacementDrive(payload);
      }
      setDriveModalOpen(false);
      setReloadNonce((n) => n + 1);
      if (selectedDriveId && selectedDriveId === editingDriveId) {
        setWorkspaceNonce((n) => n + 1);
      }
    } catch (err) {
      setDriveFormError(err?.message || "Failed to save placement drive.");
    } finally {
      setDriveSaving(false);
    }
  };

  const handleDriveStatusChange = async (driveId, nextStatus) => {
    setDriveStatusUpdatingId(driveId);
    setError("");
    try {
      await updatePlacementDriveStatus(driveId, nextStatus);
      setReloadNonce((n) => n + 1);
    } catch (err) {
      setError(err?.message || "Failed to update drive status.");
    } finally {
      setDriveStatusUpdatingId("");
    }
  };

  const handleUpdateAppStatus = async (applicationId, nextStatus) => {
    setUpdatingAppId(applicationId);
    setWorkspaceError("");
    try {
      const note = (statusNotesByApp[applicationId] || "").trim() || null;
      await updatePlacementApplicationStatus(applicationId, {
        status: nextStatus,
        note,
      });
      setStatusNotesByApp((prev) => ({ ...prev, [applicationId]: "" }));
      setWorkspaceNonce((n) => n + 1);
      setReloadNonce((n) => n + 1);
    } catch (err) {
      setWorkspaceError(err?.message || "Failed to update application status.");
    } finally {
      setUpdatingAppId("");
    }
  };

  const handleRecordStudentApplication = async (profileId) => {
    if (!selectedDriveId) return;
    setRecordingProfileId(profileId);
    setWorkspaceError("");
    try {
      await createPlacementDriveApplication(selectedDriveId, {
        profile_id: profileId,
      });
      setWorkspaceNonce((n) => n + 1);
      setReloadNonce((n) => n + 1);
    } catch (err) {
      setWorkspaceError(
        err?.message || "Failed to record student application."
      );
    } finally {
      setRecordingProfileId("");
    }
  };

  const handleDirectResumeDownload = async (resume) => {
    if (!drawerProfileId) return;
    const key = `${resume.record_kind}-${resume.id}`;
    setDownloadingResumeKey(key);
    try {
      const { blob, filename } = await fetchAdminStudentResumePdf(
        drawerProfileId,
        resume.id,
        {
          recordKind: resume.record_kind || "uploaded_pdf",
          download: true,
          fallbackFileName: resume.file_name || resume.title,
        }
      );
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
    } catch (err) {
      setDrawerError(err?.message || "Failed to download resume PDF.");
    } finally {
      setDownloadingResumeKey("");
    }
  };

  const selectedDrive = drives.find((d) => d.id === selectedDriveId) || null;
  const filteredEligibility = driveEligibility.filter((item) => {
    if (eligibilityFilter === "eligible") return item.eligibility.is_eligible;
    if (eligibilityFilter === "ineligible") return !item.eligibility.is_eligible;
    return true;
  });

  return (
    <div className="admin-page">
      {/* Header */}
      <header className="admin-hero">
        <div>
          <span className="editorial-eyebrow">ADMINISTRATION · PLACEMENTS</span>
          <h1>Placement Management</h1>
          <p className="admin-page-subtitle">
            Manage recruiting companies, campus placement drives, student
            applications, traceable hiring stages, and real eligibility checks.
          </p>
        </div>

        <div className="admin-hero-right">
          <button
            type="button"
            className="admin-refresh-btn"
            onClick={openAddCompany}
          >
            <Building2 size={14} />
            Add Company
          </button>
          <button
            type="button"
            className="admin-primary-btn admin-btn-inline"
            onClick={openAddDrive}
            disabled={companies.length === 0}
            title={
              companies.length === 0
                ? "Add a company before creating a placement drive"
                : "Create a new placement drive"
            }
          >
            <Plus size={14} />
            New Drive
          </button>
          <button
            type="button"
            className="admin-refresh-btn"
            onClick={() => {
              setReloadNonce((n) => n + 1);
              if (selectedDriveId) setWorkspaceNonce((n) => n + 1);
            }}
            disabled={loading}
          >
            <RefreshCw size={14} className={loading ? "admin-spin" : ""} />
            Refresh
          </button>
        </div>
      </header>

      {/* Error Banner */}
      {error && (
        <div className="admin-alert is-error" role="alert">
          <div className="admin-alert-body">
            <AlertCircle size={16} />
            <span>{error}</span>
          </div>
          <button
            type="button"
            className="admin-refresh-btn"
            onClick={() => setReloadNonce((n) => n + 1)}
          >
            Retry
          </button>
        </div>
      )}

      {/* Placement Dashboard Summary Cards */}
      <section className="admin-kpi-grid admin-kpi-grid-4" aria-label="Placement summary">
        {loading ? (
          Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="admin-kpi-skeleton" />
          ))
        ) : (
          <>
            <article className="admin-kpi-card">
              <div className="admin-kpi-icon is-lavender">
                <Building2 size={18} />
              </div>
              <div className="admin-kpi-body">
                <p>Total Companies</p>
                <h2>{summary.total_companies}</h2>
                <span>Recruiting partners</span>
              </div>
            </article>

            <article className="admin-kpi-card">
              <div className="admin-kpi-icon is-blue">
                <Briefcase size={18} />
              </div>
              <div className="admin-kpi-body">
                <p>Active Placement Drives</p>
                <h2>{summary.active_drives}</h2>
                <span>{summary.total_drives} total drives</span>
              </div>
            </article>

            <article className="admin-kpi-card">
              <div className="admin-kpi-icon is-lavender">
                <Users size={18} />
              </div>
              <div className="admin-kpi-body">
                <p>Total Applicants</p>
                <h2>{summary.total_applicants}</h2>
                <span>Across campus drives</span>
              </div>
            </article>

            <article className="admin-kpi-card">
              <div className="admin-kpi-icon is-blue">
                <UserCheck size={18} />
              </div>
              <div className="admin-kpi-body">
                <p>Selected Students</p>
                <h2>{summary.selected_students}</h2>
                <span>Confirmed selections</span>
              </div>
            </article>
          </>
        )}
      </section>

      {/* Navigation Tabs */}
      <div className="admin-tabs" role="tablist" aria-label="Placement management sections">
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "drives"}
          className={`admin-tab-btn ${activeTab === "drives" ? "is-active" : ""}`}
          onClick={() => setActiveTab("drives")}
        >
          <Briefcase size={14} />
          Placement Drives ({drives.length})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "companies"}
          className={`admin-tab-btn ${activeTab === "companies" ? "is-active" : ""}`}
          onClick={() => setActiveTab("companies")}
        >
          <Building2 size={14} />
          Companies ({companies.length})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "applicants"}
          className={`admin-tab-btn ${activeTab === "applicants" ? "is-active" : ""}`}
          onClick={() => setActiveTab("applicants")}
        >
          <ShieldCheck size={14} />
          Applicants &amp; Eligibility
        </button>
      </div>

      {/* TAB 1: PLACEMENT DRIVES */}
      {activeTab === "drives" && (
        <section className="admin-panel" aria-label="Placement drives">
          <div className="admin-panel-head">
            <div>
              <h2>Placement Drives</h2>
              <p>
                Create drives, configure real eligibility rules, and manage open,
                closed, or cancelled status.
              </p>
            </div>
            <div className="admin-filter-pills">
              {DRIVE_STATUSES.map((st) => (
                <button
                  key={st}
                  type="button"
                  className={`admin-filter-pill ${driveStatusFilter === st ? "is-active" : ""}`}
                  onClick={() => setDriveStatusFilter(st)}
                >
                  {st}
                </button>
              ))}
            </div>
          </div>

          {loading ? (
            <div className="admin-skeleton-stack">
              <div className="admin-row-skeleton" />
              <div className="admin-row-skeleton" />
            </div>
          ) : drives.length === 0 ? (
            <div className="admin-inline-empty">
              {companies.length === 0
                ? "Add a recruiting company first, then create your first placement drive."
                : "No placement drives found for this status filter."}
            </div>
          ) : (
            <div className="admin-drive-list">
              {drives.map((drive) => (
                <article key={drive.id} className="admin-drive-card">
                  <div className="admin-drive-top">
                    <div>
                      <div className="admin-drive-title-row">
                        <h3>{drive.job_title}</h3>
                        <span
                          className={`admin-status-badge is-${drive.status.toLowerCase()}`}
                        >
                          {drive.status}
                        </span>
                      </div>
                      <p className="admin-drive-company">
                        {drive.company_name}
                        {drive.location ? ` · ${drive.location}` : ""}
                        {drive.salary_package ? ` · ${drive.salary_package}` : ""}
                      </p>
                    </div>

                    <div className="admin-drive-actions">
                      <button
                        type="button"
                        className="admin-view-btn"
                        onClick={() => openDriveWorkspace(drive.id, "applications")}
                      >
                        <Users size={13} />
                        Applicants ({drive.applicants_count})
                      </button>
                      <button
                        type="button"
                        className="admin-view-btn"
                        onClick={() => openDriveWorkspace(drive.id, "eligibility")}
                      >
                        <ShieldCheck size={13} />
                        Eligibility
                      </button>
                      <button
                        type="button"
                        className="admin-refresh-btn admin-resume-dl-btn"
                        onClick={() => openEditDrive(drive)}
                      >
                        <Edit3 size={13} />
                        Edit
                      </button>
                    </div>
                  </div>

                  {drive.job_description && (
                    <p className="admin-drive-desc">{drive.job_description}</p>
                  )}

                  <div className="admin-drive-meta-row">
                    <span>
                      <Clock size={12} /> Deadline:{" "}
                      {formatDate(drive.application_deadline)}
                    </span>
                    <span>
                      Courses:{" "}
                      {drive.eligible_courses.length > 0
                        ? drive.eligible_courses.join(", ")
                        : "All"}
                    </span>
                    <span>
                      Grad Years:{" "}
                      {drive.eligible_graduation_years.length > 0
                        ? drive.eligible_graduation_years.join(", ")
                        : "All"}
                    </span>
                    <span>
                      Min Profile: {drive.min_profile_completion_pct}%
                    </span>
                    <span>
                      Resume: {drive.require_resume ? "Required" : "Optional"}
                    </span>
                  </div>

                  {drive.required_skills.length > 0 && (
                    <div className="admin-chip-list">
                      {drive.required_skills.map((skill) => (
                        <span key={skill} className="admin-chip">
                          {skill}
                        </span>
                      ))}
                    </div>
                  )}

                  <div className="admin-drive-footer">
                    <span className="admin-drive-stats">
                      Shortlisted: <strong>{drive.shortlisted_count}</strong> ·
                      Interview: <strong>{drive.interview_count}</strong> ·
                      Selected: <strong>{drive.selected_count}</strong>
                    </span>

                    <div className="admin-drive-status-btns">
                      {drive.status !== "Open" && (
                        <button
                          type="button"
                          className="admin-ghost-btn"
                          disabled={driveStatusUpdatingId === drive.id}
                          onClick={() => handleDriveStatusChange(drive.id, "Open")}
                        >
                          Reopen Drive
                        </button>
                      )}
                      {drive.status !== "Closed" && (
                        <button
                          type="button"
                          className="admin-ghost-btn"
                          disabled={driveStatusUpdatingId === drive.id}
                          onClick={() => handleDriveStatusChange(drive.id, "Closed")}
                        >
                          Close Drive
                        </button>
                      )}
                      {drive.status !== "Cancelled" && (
                        <button
                          type="button"
                          className="admin-ghost-btn is-danger"
                          disabled={driveStatusUpdatingId === drive.id}
                          onClick={() =>
                            handleDriveStatusChange(drive.id, "Cancelled")
                          }
                        >
                          Cancel Drive
                        </button>
                      )}
                    </div>
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>
      )}

      {/* TAB 2: COMPANIES */}
      {activeTab === "companies" && (
        <section className="admin-panel" aria-label="Company management">
          <div className="admin-panel-head">
            <div>
              <h2>Recruiting Companies</h2>
              <p>
                Manage partner organizations and track their real campus drive
                history.
              </p>
            </div>
            <button
              type="button"
              className="admin-primary-btn admin-btn-inline"
              onClick={openAddCompany}
            >
              <Plus size={14} />
              Add Company
            </button>
          </div>

          {loading ? (
            <div className="admin-skeleton-stack">
              <div className="admin-row-skeleton" />
              <div className="admin-row-skeleton" />
            </div>
          ) : companies.length === 0 ? (
            <div className="admin-inline-empty">
              No companies registered yet. Click &ldquo;Add Company&rdquo; to
              add your first recruiting partner.
            </div>
          ) : (
            <div className="table-scroll-wrap">
              <table className="admin-table">
                <thead>
                  <tr>
                    <th>Company</th>
                    <th>Industry &amp; Location</th>
                    <th>Drives</th>
                    <th>Applicants</th>
                    <th>Selected</th>
                    <th className="admin-col-actions">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {companies.map((comp) => (
                    <tr key={comp.id}>
                      <td>
                        <div className="admin-student-cell">
                          <strong>{comp.name}</strong>
                          <span>
                            {comp.website ? (
                              <a
                                href={comp.website}
                                target="_blank"
                                rel="noreferrer"
                                className="admin-panel-link"
                              >
                                {comp.website}
                              </a>
                            ) : (
                              comp.description || "—"
                            )}
                          </span>
                        </div>
                      </td>
                      <td>
                        <div className="admin-student-cell">
                          <strong>{comp.industry || "Unspecified"}</strong>
                          <span>{comp.location || "—"}</span>
                        </div>
                      </td>
                      <td>
                        <strong>{comp.drives_count}</strong> ({comp.active_drives_count}{" "}
                        open)
                      </td>
                      <td>{comp.total_applicants}</td>
                      <td>
                        <strong>{comp.selected_count}</strong>
                      </td>
                      <td className="admin-col-actions">
                        <button
                          type="button"
                          className="admin-view-btn"
                          onClick={() => openEditCompany(comp)}
                        >
                          <Edit3 size={13} />
                          Edit
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {/* TAB 3: DRIVE APPLICANTS & ELIGIBILITY */}
      {activeTab === "applicants" && (
        <section className="admin-panel" aria-label="Drive applicants and eligibility">
          <div className="admin-panel-head">
            <div>
              <h2>Drive Applicants &amp; Student Eligibility</h2>
              <p>
                Select a placement drive to review applicants, update hiring
                stages with traceable history, inspect student resumes, or
                evaluate campus eligibility.
              </p>
            </div>
          </div>

          <div className="admin-workspace-bar">
            <label className="admin-filter-field admin-drive-picker">
              <span>Select Placement Drive</span>
              <select
                className="admin-select"
                value={selectedDriveId}
                onChange={(e) => {
                  setSelectedDriveId(e.target.value);
                  setExpandedHistoryId("");
                }}
              >
                <option value="">— Choose a drive —</option>
                {drives.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.job_title} — {d.company_name} ({d.status})
                  </option>
                ))}
              </select>
            </label>

            {selectedDrive && (
              <div className="admin-filter-pills">
                <button
                  type="button"
                  className={`admin-filter-pill ${workspaceSubTab === "applications" ? "is-active" : ""}`}
                  onClick={() => setWorkspaceSubTab("applications")}
                >
                  Applicants ({driveApps.length})
                </button>
                <button
                  type="button"
                  className={`admin-filter-pill ${workspaceSubTab === "eligibility" ? "is-active" : ""}`}
                  onClick={() => setWorkspaceSubTab("eligibility")}
                >
                  Student Eligibility ({driveEligibility.length})
                </button>
              </div>
            )}
          </div>

          {workspaceError && (
            <div className="admin-alert is-error" role="alert">
              <div className="admin-alert-body">
                <AlertCircle size={15} />
                <span>{workspaceError}</span>
              </div>
            </div>
          )}

          {!selectedDriveId ? (
            <div className="admin-inline-empty">
              Select a placement drive above to view its applicants and evaluate
              student eligibility.
            </div>
          ) : workspaceLoading ? (
            <div className="admin-skeleton-stack">
              <div className="admin-row-skeleton" />
              <div className="admin-row-skeleton" />
            </div>
          ) : workspaceSubTab === "applications" ? (
            driveApps.length === 0 ? (
              <div className="admin-inline-empty">
                No students have applied to this drive yet. Switch to{" "}
                <strong>Student Eligibility</strong> to review eligible students
                or record an application.
              </div>
            ) : (
              <div className="admin-app-list">
                {driveApps.map((app) => (
                  <article key={app.id} className="admin-app-card">
                    <div className="admin-app-card-top">
                      <div>
                        <div className="admin-drive-title-row">
                          <strong>{app.student_name}</strong>
                          <span
                            className={`admin-elig-badge ${
                              app.eligibility.is_eligible
                                ? "is-eligible"
                                : "is-ineligible"
                            }`}
                          >
                            {app.eligibility.is_eligible ? (
                              <>
                                <CheckCircle2 size={12} /> Eligible
                              </>
                            ) : (
                              <>
                                <XCircle size={12} /> Criteria Unmet
                              </>
                            )}
                          </span>
                        </div>
                        <p className="admin-drive-company">
                          {[
                            app.course,
                            app.specialization,
                            app.graduation_year
                              ? `Class of ${app.graduation_year}`
                              : null,
                            `Profile ${app.profile_completion_pct}%`,
                            app.has_resume ? "Resume on file" : "No resume",
                          ]
                            .filter(Boolean)
                            .join(" · ")}
                        </p>
                      </div>

                      <div className="admin-app-card-actions">
                        <button
                          type="button"
                          className="admin-view-btn"
                          onClick={() => openStudentDrawer(app.profile_id)}
                        >
                          <Eye size={13} />
                          Profile &amp; Resumes
                        </button>
                        <button
                          type="button"
                          className="admin-refresh-btn admin-resume-dl-btn"
                          onClick={() =>
                            setExpandedHistoryId((prev) =>
                              prev === app.id ? "" : app.id
                            )
                          }
                        >
                          <History size={13} />
                          History ({app.status_history.length})
                        </button>
                      </div>
                    </div>

                    {!app.eligibility.is_eligible &&
                      app.eligibility.unmet_criteria.length > 0 && (
                        <ul className="admin-unmet-list">
                          {app.eligibility.unmet_criteria.map((reason) => (
                            <li key={reason}>{reason}</li>
                          ))}
                        </ul>
                      )}

                    <div className="admin-status-control-row">
                      <label className="admin-status-select-wrap">
                        <span>Stage</span>
                        <select
                          className="admin-select"
                          value={app.status}
                          disabled={updatingAppId === app.id}
                          onChange={(e) =>
                            handleUpdateAppStatus(app.id, e.target.value)
                          }
                        >
                          {APPLICATION_STATUSES.map((st) => (
                            <option key={st} value={st}>
                              {st}
                            </option>
                          ))}
                        </select>
                      </label>

                      <input
                        type="text"
                        className="admin-input admin-note-input"
                        placeholder="Optional status-change note (saved in audit history)..."
                        value={statusNotesByApp[app.id] || ""}
                        onChange={(e) =>
                          setStatusNotesByApp((prev) => ({
                            ...prev,
                            [app.id]: e.target.value,
                          }))
                        }
                        maxLength={300}
                      />
                    </div>

                    {expandedHistoryId === app.id && (
                      <div className="admin-history-box">
                        <h4>Traceable Status History</h4>
                        {app.status_history.length === 0 ? (
                          <p className="admin-detail-empty">
                            No status transitions recorded yet.
                          </p>
                        ) : (
                          <ul className="admin-history-list">
                            {app.status_history.map((h) => (
                              <li key={h.id}>
                                <strong>
                                  {h.from_status
                                    ? `${h.from_status} → ${h.to_status}`
                                    : h.to_status}
                                </strong>
                                <span>{formatDateTime(h.changed_at)}</span>
                                {h.note && <p>{h.note}</p>}
                              </li>
                            ))}
                          </ul>
                        )}
                      </div>
                    )}
                  </article>
                ))}
              </div>
            )
          ) : (
            /* Eligibility Sub-Tab */
            <>
              <div className="admin-filter-pills">
                {[
                  ["all", "All Students"],
                  ["eligible", "Eligible Only"],
                  ["ineligible", "Unmet Criteria"],
                ].map(([val, label]) => (
                  <button
                    key={val}
                    type="button"
                    className={`admin-filter-pill ${eligibilityFilter === val ? "is-active" : ""}`}
                    onClick={() => setEligibilityFilter(val)}
                  >
                    {label}
                  </button>
                ))}
              </div>

              {filteredEligibility.length === 0 ? (
                <div className="admin-inline-empty">
                  No students match this eligibility filter.
                </div>
              ) : (
                <div className="table-scroll-wrap">
                  <table className="admin-table">
                    <thead>
                      <tr>
                        <th>Student</th>
                        <th>Academic</th>
                        <th>Eligibility</th>
                        <th>Unmet Criteria</th>
                        <th className="admin-col-actions">Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredEligibility.map((item) => (
                        <tr key={item.profile_id}>
                          <td>
                            <div className="admin-student-cell">
                              <strong>{item.student_name}</strong>
                              <span>
                                Profile {item.profile_completion_pct}% ·{" "}
                                {item.skills_count} skills
                              </span>
                            </div>
                          </td>
                          <td>
                            <div className="admin-student-cell">
                              <strong>{item.course || "Unspecified"}</strong>
                              <span>
                                {item.graduation_year
                                  ? `Class of ${item.graduation_year}`
                                  : "Year not set"}
                              </span>
                            </div>
                          </td>
                          <td>
                            <span
                              className={`admin-elig-badge ${
                                item.eligibility.is_eligible
                                  ? "is-eligible"
                                  : "is-ineligible"
                              }`}
                            >
                              {item.eligibility.is_eligible
                                ? "Eligible"
                                : "Not Eligible"}
                            </span>
                          </td>
                          <td className="admin-unmet-cell">
                            {item.eligibility.unmet_criteria.length === 0
                              ? "All criteria met"
                              : item.eligibility.unmet_criteria.join("; ")}
                          </td>
                          <td className="admin-col-actions">
                            <div className="admin-inline-actions">
                              <button
                                type="button"
                                className="admin-view-btn"
                                onClick={() => openStudentDrawer(item.profile_id)}
                              >
                                <Eye size={13} />
                                Profile
                              </button>
                              {item.already_applied ? (
                                <span className="admin-pill">
                                  {item.application_status}
                                </span>
                              ) : (
                                selectedDrive?.status !== "Cancelled" && (
                                  <button
                                    type="button"
                                    className="admin-refresh-btn admin-resume-dl-btn"
                                    disabled={
                                      recordingProfileId === item.profile_id
                                    }
                                    onClick={() =>
                                      handleRecordStudentApplication(
                                        item.profile_id
                                      )
                                    }
                                  >
                                    {recordingProfileId === item.profile_id
                                      ? "Recording..."
                                      : "Record Apply"}
                                  </button>
                                )
                              )}
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </>
          )}
        </section>
      )}

      {/* Company Add/Edit Modal */}
      {companyModalOpen && (
        <div
          className="admin-modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label={editingCompanyId ? "Edit company" : "Add company"}
          onClick={(e) => {
            if (e.target === e.currentTarget) setCompanyModalOpen(false);
          }}
        >
          <div className="admin-modal">
            <div className="admin-drawer-header">
              <div>
                <span className="editorial-eyebrow">COMPANY MANAGEMENT</span>
                <h2>{editingCompanyId ? "Edit Company" : "Add Company"}</h2>
              </div>
              <button
                type="button"
                className="admin-collapse-btn"
                onClick={() => setCompanyModalOpen(false)}
                aria-label="Close modal"
              >
                <X size={16} />
              </button>
            </div>
            <form className="admin-modal-form" onSubmit={handleSaveCompany}>
              {companyFormError && (
                <div className="admin-alert is-error" role="alert">
                  <div className="admin-alert-body">
                    <AlertCircle size={15} />
                    <span>{companyFormError}</span>
                  </div>
                </div>
              )}
              <label className="admin-form-field">
                <span>Company Name *</span>
                <input
                  type="text"
                  required
                  className="admin-input admin-input-plain"
                  value={companyForm.name}
                  onChange={(e) =>
                    setCompanyForm((f) => ({ ...f, name: e.target.value }))
                  }
                  maxLength={160}
                />
              </label>
              <div className="admin-form-grid-2">
                <label className="admin-form-field">
                  <span>Industry</span>
                  <input
                    type="text"
                    className="admin-input admin-input-plain"
                    value={companyForm.industry}
                    onChange={(e) =>
                      setCompanyForm((f) => ({ ...f, industry: e.target.value }))
                    }
                    maxLength={120}
                  />
                </label>
                <label className="admin-form-field">
                  <span>Location</span>
                  <input
                    type="text"
                    className="admin-input admin-input-plain"
                    value={companyForm.location}
                    onChange={(e) =>
                      setCompanyForm((f) => ({ ...f, location: e.target.value }))
                    }
                    maxLength={160}
                  />
                </label>
              </div>
              <label className="admin-form-field">
                <span>Website (https://...)</span>
                <input
                  type="url"
                  className="admin-input admin-input-plain"
                  placeholder="https://company.com"
                  value={companyForm.website}
                  onChange={(e) =>
                    setCompanyForm((f) => ({ ...f, website: e.target.value }))
                  }
                  maxLength={400}
                />
              </label>
              <label className="admin-form-field">
                <span>Description</span>
                <textarea
                  rows={3}
                  className="admin-textarea"
                  value={companyForm.description}
                  onChange={(e) =>
                    setCompanyForm((f) => ({
                      ...f,
                      description: e.target.value,
                    }))
                  }
                  maxLength={2000}
                />
              </label>
              <div className="admin-modal-footer">
                <button
                  type="button"
                  className="admin-refresh-btn"
                  onClick={() => setCompanyModalOpen(false)}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="admin-primary-btn"
                  disabled={companySaving}
                >
                  {companySaving ? "Saving..." : "Save Company"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Placement Drive Create/Edit Modal */}
      {driveModalOpen && (
        <div
          className="admin-modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label={editingDriveId ? "Edit placement drive" : "Create placement drive"}
          onClick={(e) => {
            if (e.target === e.currentTarget) setDriveModalOpen(false);
          }}
        >
          <div className="admin-modal admin-modal-lg">
            <div className="admin-drawer-header">
              <div>
                <span className="editorial-eyebrow">PLACEMENT DRIVE</span>
                <h2>
                  {editingDriveId ? "Edit Placement Drive" : "New Placement Drive"}
                </h2>
              </div>
              <button
                type="button"
                className="admin-collapse-btn"
                onClick={() => setDriveModalOpen(false)}
                aria-label="Close modal"
              >
                <X size={16} />
              </button>
            </div>
            <form className="admin-modal-form" onSubmit={handleSaveDrive}>
              {driveFormError && (
                <div className="admin-alert is-error" role="alert">
                  <div className="admin-alert-body">
                    <AlertCircle size={15} />
                    <span>{driveFormError}</span>
                  </div>
                </div>
              )}

              <div className="admin-form-grid-2">
                <label className="admin-form-field">
                  <span>Company *</span>
                  <select
                    required
                    className="admin-select"
                    value={driveForm.company_id}
                    onChange={(e) =>
                      setDriveForm((f) => ({ ...f, company_id: e.target.value }))
                    }
                  >
                    <option value="">Select company...</option>
                    {companies.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="admin-form-field">
                  <span>Job Title *</span>
                  <input
                    type="text"
                    required
                    className="admin-input admin-input-plain"
                    value={driveForm.job_title}
                    onChange={(e) =>
                      setDriveForm((f) => ({ ...f, job_title: e.target.value }))
                    }
                    maxLength={200}
                  />
                </label>
              </div>

              <div className="admin-form-grid-3">
                <label className="admin-form-field">
                  <span>Location</span>
                  <input
                    type="text"
                    className="admin-input admin-input-plain"
                    value={driveForm.location}
                    onChange={(e) =>
                      setDriveForm((f) => ({ ...f, location: e.target.value }))
                    }
                    maxLength={160}
                  />
                </label>
                <label className="admin-form-field">
                  <span>Salary / Package</span>
                  <input
                    type="text"
                    placeholder="e.g. 10 LPA"
                    className="admin-input admin-input-plain"
                    value={driveForm.salary_package}
                    onChange={(e) =>
                      setDriveForm((f) => ({
                        ...f,
                        salary_package: e.target.value,
                      }))
                    }
                    maxLength={120}
                  />
                </label>
                <label className="admin-form-field">
                  <span>Application Deadline</span>
                  <input
                    type="date"
                    className="admin-input admin-input-plain"
                    value={driveForm.application_deadline}
                    onChange={(e) =>
                      setDriveForm((f) => ({
                        ...f,
                        application_deadline: e.target.value,
                      }))
                    }
                  />
                </label>
              </div>

              <label className="admin-form-field">
                <span>Job Description</span>
                <textarea
                  rows={3}
                  className="admin-textarea"
                  value={driveForm.job_description}
                  onChange={(e) =>
                    setDriveForm((f) => ({
                      ...f,
                      job_description: e.target.value,
                    }))
                  }
                  maxLength={4000}
                />
              </label>

              <div className="admin-form-grid-2">
                <label className="admin-form-field">
                  <span>Eligible Courses (comma-separated, optional)</span>
                  <input
                    type="text"
                    placeholder="e.g. B.Tech, MCA"
                    className="admin-input admin-input-plain"
                    value={driveForm.eligible_courses_text}
                    onChange={(e) =>
                      setDriveForm((f) => ({
                        ...f,
                        eligible_courses_text: e.target.value,
                      }))
                    }
                  />
                </label>
                <label className="admin-form-field">
                  <span>Eligible Graduation Years (comma-separated)</span>
                  <input
                    type="text"
                    placeholder="e.g. 2026, 2027"
                    className="admin-input admin-input-plain"
                    value={driveForm.eligible_years_text}
                    onChange={(e) =>
                      setDriveForm((f) => ({
                        ...f,
                        eligible_years_text: e.target.value,
                      }))
                    }
                  />
                </label>
              </div>

              <div className="admin-form-grid-2">
                <label className="admin-form-field">
                  <span>Required Skills (comma-separated)</span>
                  <input
                    type="text"
                    placeholder="e.g. Python, SQL, React"
                    className="admin-input admin-input-plain"
                    value={driveForm.required_skills_text}
                    onChange={(e) =>
                      setDriveForm((f) => ({
                        ...f,
                        required_skills_text: e.target.value,
                      }))
                    }
                  />
                </label>
                <label className="admin-form-field">
                  <span>Min Profile Completion (%)</span>
                  <input
                    type="number"
                    min={0}
                    max={100}
                    className="admin-input admin-input-plain"
                    value={driveForm.min_profile_completion_pct}
                    onChange={(e) =>
                      setDriveForm((f) => ({
                        ...f,
                        min_profile_completion_pct: e.target.value,
                      }))
                    }
                  />
                </label>
              </div>

              <label className="admin-checkbox-field">
                <input
                  type="checkbox"
                  checked={driveForm.require_resume}
                  onChange={(e) =>
                    setDriveForm((f) => ({
                      ...f,
                      require_resume: e.target.checked,
                    }))
                  }
                />
                <span>Require student to have a saved or uploaded resume on file</span>
              </label>

              <div className="admin-modal-footer">
                <button
                  type="button"
                  className="admin-refresh-btn"
                  onClick={() => setDriveModalOpen(false)}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="admin-primary-btn"
                  disabled={driveSaving}
                >
                  {driveSaving ? "Saving..." : "Save Drive"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Applicant Profile & Secure Resume Drawer */}
      {drawerProfileId && (
        <div
          className="admin-drawer-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="Applicant profile and resumes"
          onClick={(e) => {
            if (e.target === e.currentTarget) closeStudentDrawer();
          }}
        >
          <aside className="admin-drawer">
            <div className="admin-drawer-header">
              <div>
                <span className="editorial-eyebrow">APPLICANT RECORD</span>
                <h2>{drawerDetail?.summary?.full_name || "Loading student..."}</h2>
              </div>
              <button
                type="button"
                className="admin-collapse-btn"
                onClick={closeStudentDrawer}
                aria-label="Close applicant details"
              >
                <X size={16} />
              </button>
            </div>
            <div className="admin-drawer-body">
              {drawerLoading ? (
                <div className="admin-skeleton-stack">
                  <div className="admin-panel-skeleton" />
                  <div className="admin-panel-skeleton" />
                </div>
              ) : drawerError ? (
                <div className="admin-alert is-error" role="alert">
                  <div className="admin-alert-body">
                    <AlertCircle size={15} />
                    <span>{drawerError}</span>
                  </div>
                </div>
              ) : drawerDetail ? (
                <>
                  <section className="admin-detail-section">
                    <h3>
                      <GraduationCap size={15} /> Academic Profile
                    </h3>
                    <dl className="admin-detail-meta">
                      <div>
                        <dt>Course</dt>
                        <dd>{drawerDetail.summary.course || "Not specified"}</dd>
                      </div>
                      <div>
                        <dt>Specialization</dt>
                        <dd>
                          {drawerDetail.summary.specialization || "Not specified"}
                        </dd>
                      </div>
                      <div>
                        <dt>Graduation Year</dt>
                        <dd>
                          {drawerDetail.summary.graduation_year || "Not specified"}
                        </dd>
                      </div>
                      <div>
                        <dt>Profile Completion</dt>
                        <dd>{drawerDetail.summary.profile_completion_pct}%</dd>
                      </div>
                    </dl>
                  </section>

                  <section className="admin-detail-section">
                    <h3>
                      <FileText size={15} /> Resumes ({drawerDetail.resumes.length})
                    </h3>
                    {drawerDetail.resumes.length === 0 ? (
                      <p className="admin-detail-empty">
                        No uploaded or saved resumes on file.
                      </p>
                    ) : (
                      <div className="admin-detail-list">
                        {drawerDetail.resumes.map((resume) => {
                          const key = `${resume.record_kind}-${resume.id}`;
                          const isUploaded = resume.record_kind === "uploaded_pdf";
                          return (
                            <div key={key} className="admin-detail-item">
                              <div className="admin-detail-item-top">
                                <strong>{resume.title}</strong>
                                <span className="admin-pill">
                                  {isUploaded
                                    ? "Uploaded PDF"
                                    : `Builder · ${resume.template || "classic"}`}
                                </span>
                              </div>
                              <div className="admin-resume-actions">
                                {resume.has_pdf ? (
                                  <>
                                    <button
                                      type="button"
                                      className="admin-view-btn"
                                      onClick={() => setActivePdfResume(resume)}
                                    >
                                      <Eye size={13} />
                                      View Resume
                                    </button>
                                    <button
                                      type="button"
                                      className="admin-refresh-btn admin-resume-dl-btn"
                                      disabled={downloadingResumeKey === key}
                                      onClick={() =>
                                        handleDirectResumeDownload(resume)
                                      }
                                    >
                                      <Download size={13} />
                                      {downloadingResumeKey === key
                                        ? "Downloading..."
                                        : "Download"}
                                    </button>
                                  </>
                                ) : (
                                  <span className="admin-detail-empty">
                                    PDF file unavailable
                                  </span>
                                )}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </section>
                </>
              ) : null}
            </div>
          </aside>
        </div>
      )}

      {/* Secure Resume PDF Viewer Modal */}
      {drawerProfileId && activePdfResume && (
        <AdminResumePdfModal
          profileId={drawerProfileId}
          studentName={drawerDetail?.summary?.full_name || "Student"}
          resume={activePdfResume}
          onClose={() => setActivePdfResume(null)}
        />
      )}
    </div>
  );
}
