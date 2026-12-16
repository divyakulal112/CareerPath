import { useState } from "react";
import {
  Award,
  Briefcase,
  ChevronDown,
  ChevronUp,
  Download,
  FilePlus2,
  FolderGit2,
  FolderOpen,
  GraduationCap,
  Loader2,
  Plus,
  Save,
  Trash2,
  User,
  Wrench,
} from "lucide-react";
import {
  RESUME_TEMPLATES,
  createEmptyCertification,
  createEmptyEducation,
  createEmptyExperience,
  createEmptyProject,
  formatShortDate,
  parseSkillsInput,
  validateResumeDraft,
} from "../../utils/resumeHelpers";
import ResumePreview from "./ResumePreview";

function BuilderSection({ id, icon, title, subtitle, badge, isOpen, onToggle, action, children }) {
  const IconComponent = icon;
  return (
    <section className={`rm-card rm-accordion-card ${isOpen ? "is-open" : ""}`}>
      <div className="rm-accordion-header">
        <button
          type="button"
          className="rm-accordion-trigger"
          aria-expanded={isOpen}
          aria-controls={`section-body-${id}`}
          onClick={() => onToggle(id)}
        >
          <span className="rm-icon-badge rm-icon-lavender">
            <IconComponent size={17} />
          </span>
          <div className="rm-accordion-titles">
            <div className="rm-accordion-title-row">
              <h3>{title}</h3>
              {badge && <span className="rm-count-badge">{badge}</span>}
            </div>
            <p>{subtitle}</p>
          </div>
          <span className="rm-chevron">
            {isOpen ? <ChevronUp size={18} /> : <ChevronDown size={18} />}
          </span>
        </button>
        {isOpen && action && <div className="rm-accordion-action">{action}</div>}
      </div>

      {isOpen && (
        <div className="rm-accordion-body" id={`section-body-${id}`}>
          {children}
        </div>
      )}
    </section>
  );
}

function ResumeBuilder({
  resumes,
  activeResumeId,
  title,
  template,
  content,
  saving,
  exporting,
  onSelectResume,
  onNewDraft,
  onTitleChange,
  onTemplateChange,
  onContentChange,
  onSaveResume,
  onDeleteResume,
  onExportPdf,
}) {
  const [skillsText, setSkillsText] = useState(() =>
    (content.skills || []).join(", ")
  );
  const [prevResumeKey, setPrevResumeKey] = useState(
    `${activeResumeId || "new"}:${(content.skills || []).join("|")}`
  );
  const [validationErrors, setValidationErrors] = useState({});
  const [confirmDeleteId, setConfirmDeleteId] = useState(null);
  const [openSections, setOpenSections] = useState({
    personal: true,
    skills: true,
    education: true,
    projects: false,
    experience: false,
    certifications: false,
  });

  const currentKey = `${activeResumeId || "new"}:${(content.skills || []).join("|")}`;
  if (currentKey !== prevResumeKey) {
    setPrevResumeKey(currentKey);
    setSkillsText((content.skills || []).join(", "));
  }

  function toggleSection(sectionId) {
    setOpenSections((prev) => ({ ...prev, [sectionId]: !prev[sectionId] }));
  }

  function updatePersonal(field, value) {
    onContentChange({
      ...content,
      personal: {
        ...content.personal,
        [field]: value,
      },
    });
    if (field === "full_name" && validationErrors.full_name) {
      setValidationErrors((prev) => ({ ...prev, full_name: "" }));
    }
  }

  function handleSkillsInputChange(value) {
    setSkillsText(value);
    onContentChange({
      ...content,
      skills: parseSkillsInput(value),
    });
  }

  function updateArrayItem(section, index, field, value) {
    const updated = content[section].map((item, i) =>
      i === index ? { ...item, [field]: value } : item
    );
    onContentChange({ ...content, [section]: updated });
  }

  function addArrayItem(section, factory) {
    onContentChange({
      ...content,
      [section]: [...content[section], factory()],
    });
    setOpenSections((prev) => ({ ...prev, [section]: true }));
  }

  function removeArrayItem(section, index, factory) {
    const filtered = content[section].filter((_, i) => i !== index);
    onContentChange({
      ...content,
      [section]: filtered.length > 0 ? filtered : [factory()],
    });
  }

  async function handleSaveClick(event) {
    event.preventDefault();
    const errors = validateResumeDraft(title, content);
    if (Object.keys(errors).length > 0) {
      setValidationErrors(errors);
      setOpenSections((prev) => ({ ...prev, personal: true }));
      return;
    }
    setValidationErrors({});
    await onSaveResume();
  }

  async function handleExportClick() {
    const errors = validateResumeDraft(title, content);
    if (Object.keys(errors).length > 0) {
      setValidationErrors(errors);
      setOpenSections((prev) => ({ ...prev, personal: true }));
      return;
    }
    setValidationErrors({});
    await onExportPdf();
  }

  const personal = content.personal || {};

  return (
    <div className="rm-workspace-stack">
      <section className="rm-card rm-toolbar-card">
        <div className="rm-toolbar-row">
          <div className="rm-draft-switcher">
            <label htmlFor="saved-resume-select">
              <FolderOpen size={14} />
              Saved Resume Drafts
            </label>
            <select
              id="saved-resume-select"
              value={activeResumeId || ""}
              onChange={(e) => {
                setConfirmDeleteId(null);
                if (e.target.value) {
                  onSelectResume(e.target.value);
                } else {
                  onNewDraft();
                }
              }}
            >
              <option value="">+ Create New Resume Draft</option>
              {resumes.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.title} ({item.template}) —{" "}
                  {formatShortDate(item.updated_at || item.created_at)}
                </option>
              ))}
            </select>
          </div>

          <div className="rm-toolbar-actions">
            <button
              type="button"
              className="rm-btn rm-btn-secondary rm-btn-sm"
              onClick={() => {
                setConfirmDeleteId(null);
                onNewDraft();
              }}
            >
              <FilePlus2 size={15} />
              New Draft
            </button>

            <button
              type="button"
              className="rm-btn rm-btn-secondary rm-btn-sm"
              onClick={handleExportClick}
              disabled={exporting}
            >
              {exporting ? (
                <Loader2 size={15} className="rm-spin" />
              ) : (
                <Download size={15} />
              )}
              {exporting ? "Exporting..." : "Download PDF"}
            </button>

            {activeResumeId && confirmDeleteId !== activeResumeId && (
              <button
                type="button"
                className="rm-btn rm-btn-danger-ghost rm-btn-sm"
                onClick={() => setConfirmDeleteId(activeResumeId)}
              >
                <Trash2 size={15} />
                Delete
              </button>
            )}
          </div>
        </div>

        {activeResumeId && confirmDeleteId === activeResumeId && (
          <div className="rm-delete-confirm">
            <span>
              Delete <strong>{title}</strong> permanently from your saved resumes?
            </span>
            <div className="rm-delete-confirm-actions">
              <button
                type="button"
                className="rm-btn rm-btn-danger rm-btn-sm"
                onClick={async () => {
                  await onDeleteResume(activeResumeId);
                  setConfirmDeleteId(null);
                }}
              >
                Confirm Delete
              </button>
              <button
                type="button"
                className="rm-btn rm-btn-secondary rm-btn-sm"
                onClick={() => setConfirmDeleteId(null)}
              >
                Cancel
              </button>
            </div>
          </div>
        )}
      </section>

      <div className="rm-builder-split">
        <form className="rm-editor-col" onSubmit={handleSaveClick}>
          <section className="rm-card rm-setup-card">
            <div className="rm-setup-grid">
              <div className="rm-field">
                <label htmlFor="resume-title">
                  Resume Title <span className="rm-required">*</span>
                </label>
                <input
                  id="resume-title"
                  type="text"
                  value={title}
                  onChange={(e) => {
                    onTitleChange(e.target.value);
                    if (validationErrors.title) {
                      setValidationErrors((prev) => ({ ...prev, title: "" }));
                    }
                  }}
                  placeholder="e.g., Full Stack Developer Resume 2026"
                />
                {validationErrors.title && (
                  <span className="rm-field-error">{validationErrors.title}</span>
                )}
              </div>

              <div className="rm-field">
                <label>ATS Template Style</label>
                <div className="rm-template-cards">
                  {RESUME_TEMPLATES.map((tpl) => (
                    <button
                      key={tpl.id}
                      type="button"
                      className={`rm-template-card ${
                        template === tpl.id ? "is-selected" : ""
                      }`}
                      onClick={() => onTemplateChange(tpl.id)}
                    >
                      <strong>{tpl.label}</strong>
                      <span>{tpl.description}</span>
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </section>

          <BuilderSection
            id="personal"
            icon={User}
            title="Personal Information"
            subtitle="Name, contact details, portfolio links, and professional summary."
            badge={personal.full_name?.trim() ? "Filled" : "Required"}
            isOpen={openSections.personal}
            onToggle={toggleSection}
          >
            <div className="rm-form-grid">
              <div className="rm-field">
                <label htmlFor="res-fullname">
                  Full Name <span className="rm-required">*</span>
                </label>
                <input
                  id="res-fullname"
                  type="text"
                  value={personal.full_name}
                  onChange={(e) => updatePersonal("full_name", e.target.value)}
                  placeholder="e.g., Ananya Sharma"
                />
                {validationErrors.full_name && (
                  <span className="rm-field-error">
                    {validationErrors.full_name}
                  </span>
                )}
              </div>

              <div className="rm-field">
                <label htmlFor="res-headline">Headline / Target Role</label>
                <input
                  id="res-headline"
                  type="text"
                  value={personal.headline}
                  onChange={(e) => updatePersonal("headline", e.target.value)}
                  placeholder="e.g., CS Undergraduate | Full Stack Developer"
                />
              </div>

              <div className="rm-field">
                <label htmlFor="res-email">Email Address</label>
                <input
                  id="res-email"
                  type="email"
                  value={personal.email}
                  onChange={(e) => updatePersonal("email", e.target.value)}
                  placeholder="student@example.com"
                />
              </div>

              <div className="rm-field">
                <label htmlFor="res-phone">Phone Number</label>
                <input
                  id="res-phone"
                  type="text"
                  value={personal.phone}
                  onChange={(e) => updatePersonal("phone", e.target.value)}
                  placeholder="+91 98765 43210"
                />
              </div>

              <div className="rm-field">
                <label htmlFor="res-location">Location</label>
                <input
                  id="res-location"
                  type="text"
                  value={personal.location}
                  onChange={(e) => updatePersonal("location", e.target.value)}
                  placeholder="Bengaluru, India"
                />
              </div>

              <div className="rm-field">
                <label htmlFor="res-linkedin">LinkedIn</label>
                <input
                  id="res-linkedin"
                  type="text"
                  value={personal.linkedin}
                  onChange={(e) => updatePersonal("linkedin", e.target.value)}
                  placeholder="linkedin.com/in/yourprofile"
                />
              </div>

              <div className="rm-field">
                <label htmlFor="res-github">GitHub</label>
                <input
                  id="res-github"
                  type="text"
                  value={personal.github}
                  onChange={(e) => updatePersonal("github", e.target.value)}
                  placeholder="github.com/yourusername"
                />
              </div>

              <div className="rm-field">
                <label htmlFor="res-portfolio">Portfolio Website</label>
                <input
                  id="res-portfolio"
                  type="text"
                  value={personal.portfolio}
                  onChange={(e) => updatePersonal("portfolio", e.target.value)}
                  placeholder="yourportfolio.dev"
                />
              </div>
            </div>

            <div className="rm-field rm-mt-sm">
              <label htmlFor="res-summary">Professional Summary</label>
              <textarea
                id="res-summary"
                rows="3"
                value={content.summary}
                onChange={(e) =>
                  onContentChange({ ...content, summary: e.target.value })
                }
                placeholder="Write a 2–3 sentence summary highlighting your technical strengths, academic focus, and target role."
              />
            </div>
          </BuilderSection>

          <BuilderSection
            id="skills"
            icon={Wrench}
            title="Skills"
            subtitle="Comma-separated languages, frameworks, and tools for ATS keyword matching."
            badge={`${content.skills.length} listed`}
            isOpen={openSections.skills}
            onToggle={toggleSection}
          >
            <div className="rm-field">
              <label htmlFor="res-skills">Technical & Professional Skills</label>
              <input
                id="res-skills"
                type="text"
                value={skillsText}
                onChange={(e) => handleSkillsInputChange(e.target.value)}
                placeholder="Python, FastAPI, React, SQL, PostgreSQL, Git, Docker"
              />
            </div>
            {content.skills.length > 0 && (
              <div className="rm-chip-list">
                {content.skills.map((skill) => (
                  <span key={skill} className="rm-chip rm-chip-lavender">
                    {skill}
                  </span>
                ))}
              </div>
            )}
          </BuilderSection>

          <BuilderSection
            id="education"
            icon={GraduationCap}
            title="Education"
            subtitle="Degrees, universities, graduation years, and academic scores."
            badge={`${content.education.filter((e) => e.institution || e.degree).length} added`}
            isOpen={openSections.education}
            onToggle={toggleSection}
            action={
              <button
                type="button"
                className="rm-btn rm-btn-soft rm-btn-sm"
                onClick={() => addArrayItem("education", createEmptyEducation)}
              >
                <Plus size={14} />
                Add Education
              </button>
            }
          >
            <div className="rm-repeater-stack">
              {content.education.map((edu, index) => (
                <div className="rm-repeater-card" key={`edu-${index}`}>
                  <div className="rm-repeater-top">
                    <span>Education #{index + 1}</span>
                    <button
                      type="button"
                      className="rm-text-danger"
                      onClick={() =>
                        removeArrayItem("education", index, createEmptyEducation)
                      }
                    >
                      <Trash2 size={13} />
                      Remove
                    </button>
                  </div>
                  <div className="rm-form-grid">
                    <div className="rm-field">
                      <label>Institution</label>
                      <input
                        type="text"
                        value={edu.institution}
                        onChange={(e) =>
                          updateArrayItem(
                            "education",
                            index,
                            "institution",
                            e.target.value
                          )
                        }
                        placeholder="University / College Name"
                      />
                    </div>
                    <div className="rm-field">
                      <label>Degree</label>
                      <input
                        type="text"
                        value={edu.degree}
                        onChange={(e) =>
                          updateArrayItem("education", index, "degree", e.target.value)
                        }
                        placeholder="B.Tech / B.Sc"
                      />
                    </div>
                    <div className="rm-field">
                      <label>Field of Study</label>
                      <input
                        type="text"
                        value={edu.field_of_study}
                        onChange={(e) =>
                          updateArrayItem(
                            "education",
                            index,
                            "field_of_study",
                            e.target.value
                          )
                        }
                        placeholder="Computer Science"
                      />
                    </div>
                    <div className="rm-field">
                      <label>Graduation Year</label>
                      <input
                        type="text"
                        value={edu.graduation_year}
                        onChange={(e) =>
                          updateArrayItem(
                            "education",
                            index,
                            "graduation_year",
                            e.target.value
                          )
                        }
                        placeholder="2026"
                      />
                    </div>
                    <div className="rm-field">
                      <label>GPA / Percentage</label>
                      <input
                        type="text"
                        value={edu.gpa}
                        onChange={(e) =>
                          updateArrayItem("education", index, "gpa", e.target.value)
                        }
                        placeholder="8.6 / 10"
                      />
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </BuilderSection>

          <BuilderSection
            id="projects"
            icon={FolderGit2}
            title="Projects"
            subtitle="Showcase academic, personal, or hackathon projects with measurable impact."
            badge={`${content.projects.filter((p) => p.name || p.description).length} added`}
            isOpen={openSections.projects}
            onToggle={toggleSection}
            action={
              <button
                type="button"
                className="rm-btn rm-btn-soft rm-btn-sm"
                onClick={() => addArrayItem("projects", createEmptyProject)}
              >
                <Plus size={14} />
                Add Project
              </button>
            }
          >
            <div className="rm-repeater-stack">
              {content.projects.map((proj, index) => (
                <div className="rm-repeater-card" key={`proj-${index}`}>
                  <div className="rm-repeater-top">
                    <span>Project #{index + 1}</span>
                    <button
                      type="button"
                      className="rm-text-danger"
                      onClick={() =>
                        removeArrayItem("projects", index, createEmptyProject)
                      }
                    >
                      <Trash2 size={13} />
                      Remove
                    </button>
                  </div>
                  <div className="rm-form-grid">
                    <div className="rm-field">
                      <label>Project Name</label>
                      <input
                        type="text"
                        value={proj.name}
                        onChange={(e) =>
                          updateArrayItem("projects", index, "name", e.target.value)
                        }
                        placeholder="CareerMind Platform"
                      />
                    </div>
                    <div className="rm-field">
                      <label>Tech Stack</label>
                      <input
                        type="text"
                        value={proj.tech_stack}
                        onChange={(e) =>
                          updateArrayItem(
                            "projects",
                            index,
                            "tech_stack",
                            e.target.value
                          )
                        }
                        placeholder="React, FastAPI, Supabase"
                      />
                    </div>
                    <div className="rm-field">
                      <label>Project Link</label>
                      <input
                        type="text"
                        value={proj.link}
                        onChange={(e) =>
                          updateArrayItem("projects", index, "link", e.target.value)
                        }
                        placeholder="github.com/user/project"
                      />
                    </div>
                  </div>
                  <div className="rm-field rm-mt-sm">
                    <label>Impact & Description</label>
                    <textarea
                      rows="2"
                      value={proj.description}
                      onChange={(e) =>
                        updateArrayItem(
                          "projects",
                          index,
                          "description",
                          e.target.value
                        )
                      }
                      placeholder="Built an authenticated dashboard reducing manual tracking time by 40%."
                    />
                  </div>
                </div>
              ))}
            </div>
          </BuilderSection>

          <BuilderSection
            id="experience"
            icon={Briefcase}
            title="Experience"
            subtitle="Internships, part-time roles, research assistantships, or leadership."
            badge={`${content.experience.filter((e) => e.role || e.organization).length} added`}
            isOpen={openSections.experience}
            onToggle={toggleSection}
            action={
              <button
                type="button"
                className="rm-btn rm-btn-soft rm-btn-sm"
                onClick={() => addArrayItem("experience", createEmptyExperience)}
              >
                <Plus size={14} />
                Add Experience
              </button>
            }
          >
            <div className="rm-repeater-stack">
              {content.experience.map((exp, index) => (
                <div className="rm-repeater-card" key={`exp-${index}`}>
                  <div className="rm-repeater-top">
                    <span>Experience #{index + 1}</span>
                    <button
                      type="button"
                      className="rm-text-danger"
                      onClick={() =>
                        removeArrayItem("experience", index, createEmptyExperience)
                      }
                    >
                      <Trash2 size={13} />
                      Remove
                    </button>
                  </div>
                  <div className="rm-form-grid">
                    <div className="rm-field">
                      <label>Role / Title</label>
                      <input
                        type="text"
                        value={exp.role}
                        onChange={(e) =>
                          updateArrayItem("experience", index, "role", e.target.value)
                        }
                        placeholder="Software Engineering Intern"
                      />
                    </div>
                    <div className="rm-field">
                      <label>Organization</label>
                      <input
                        type="text"
                        value={exp.organization}
                        onChange={(e) =>
                          updateArrayItem(
                            "experience",
                            index,
                            "organization",
                            e.target.value
                          )
                        }
                        placeholder="Company or Campus Lab"
                      />
                    </div>
                    <div className="rm-field">
                      <label>Duration</label>
                      <input
                        type="text"
                        value={exp.duration}
                        onChange={(e) =>
                          updateArrayItem(
                            "experience",
                            index,
                            "duration",
                            e.target.value
                          )
                        }
                        placeholder="May 2025 – Aug 2025"
                      />
                    </div>
                  </div>
                  <div className="rm-field rm-mt-sm">
                    <label>Responsibilities & Outcomes</label>
                    <textarea
                      rows="2"
                      value={exp.description}
                      onChange={(e) =>
                        updateArrayItem(
                          "experience",
                          index,
                          "description",
                          e.target.value
                        )
                      }
                      placeholder="Developed REST APIs and automated tests serving 500+ active users."
                    />
                  </div>
                </div>
              ))}
            </div>
          </BuilderSection>

          <BuilderSection
            id="certifications"
            icon={Award}
            title="Certifications"
            subtitle="Verified courses, cloud badges, and technical credentials."
            badge={`${content.certifications.filter((c) => c.name).length} added`}
            isOpen={openSections.certifications}
            onToggle={toggleSection}
            action={
              <button
                type="button"
                className="rm-btn rm-btn-soft rm-btn-sm"
                onClick={() =>
                  addArrayItem("certifications", createEmptyCertification)
                }
              >
                <Plus size={14} />
                Add Certification
              </button>
            }
          >
            <div className="rm-repeater-stack">
              {content.certifications.map((cert, index) => (
                <div className="rm-repeater-card" key={`cert-${index}`}>
                  <div className="rm-repeater-top">
                    <span>Certification #{index + 1}</span>
                    <button
                      type="button"
                      className="rm-text-danger"
                      onClick={() =>
                        removeArrayItem(
                          "certifications",
                          index,
                          createEmptyCertification
                        )
                      }
                    >
                      <Trash2 size={13} />
                      Remove
                    </button>
                  </div>
                  <div className="rm-form-grid">
                    <div className="rm-field">
                      <label>Certification Name</label>
                      <input
                        type="text"
                        value={cert.name}
                        onChange={(e) =>
                          updateArrayItem(
                            "certifications",
                            index,
                            "name",
                            e.target.value
                          )
                        }
                        placeholder="AWS Certified Cloud Practitioner"
                      />
                    </div>
                    <div className="rm-field">
                      <label>Issuer</label>
                      <input
                        type="text"
                        value={cert.issuer}
                        onChange={(e) =>
                          updateArrayItem(
                            "certifications",
                            index,
                            "issuer",
                            e.target.value
                          )
                        }
                        placeholder="Amazon Web Services"
                      />
                    </div>
                    <div className="rm-field">
                      <label>Year</label>
                      <input
                        type="text"
                        value={cert.year}
                        onChange={(e) =>
                          updateArrayItem(
                            "certifications",
                            index,
                            "year",
                            e.target.value
                          )
                        }
                        placeholder="2025"
                      />
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </BuilderSection>

          <div className="rm-save-bar">
            <button
              type="submit"
              className="rm-btn rm-btn-primary"
              disabled={saving}
            >
              {saving ? (
                <>
                  <Loader2 size={16} className="rm-spin" />
                  Saving...
                </>
              ) : (
                <>
                  <Save size={16} />
                  {activeResumeId ? "Update Saved Resume" : "Save Resume"}
                </>
              )}
            </button>
            <button
              type="button"
              className="rm-btn rm-btn-secondary"
              onClick={handleExportClick}
              disabled={exporting}
            >
              {exporting ? (
                <>
                  <Loader2 size={16} className="rm-spin" />
                  Generating PDF...
                </>
              ) : (
                <>
                  <Download size={16} />
                  Download PDF
                </>
              )}
            </button>
          </div>
        </form>

        <div className="rm-preview-col">
          <ResumePreview
            template={template}
            content={content}
            exporting={exporting}
            onTemplateChange={onTemplateChange}
            onExportPdf={handleExportClick}
          />
        </div>
      </div>
    </div>
  );
}

export default ResumeBuilder;
