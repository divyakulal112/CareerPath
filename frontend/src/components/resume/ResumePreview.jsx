import { Download, Eye, Loader2 } from "lucide-react";
import {
  RESUME_TEMPLATES,
  groupSkillsForResume,
  normalizeTemplateId,
  parseDescriptionBullets,
} from "../../utils/resumeHelpers";

function DescriptionBlock({ text }) {
  const lines = parseDescriptionBullets(text);
  if (lines.length === 0) return null;
  if (lines.length === 1) {
    return <p className="rm-paper-body">{lines[0]}</p>;
  }
  return (
    <ul className="rm-paper-bullets">
      {lines.map((line, i) => (
        <li key={`b-${i}`}>{line}</li>
      ))}
    </ul>
  );
}

function ResumePreview({
  template,
  content,
  exporting,
  onTemplateChange,
  onExportPdf,
  fullWidth = false,
}) {
  const activeTemplate = normalizeTemplateId(template);
  const personal = content?.personal || {};

  const primaryContact = [
    personal.email,
    personal.phone,
    personal.location,
  ].filter(Boolean);

  const profileLinks = [
    personal.linkedin,
    personal.github,
    personal.portfolio,
  ].filter(Boolean);

  const allContacts = [...primaryContact, ...profileLinks];

  const validExperience = (content?.experience || []).filter(
    (e) => e.role?.trim() || e.organization?.trim() || e.description?.trim()
  );
  const validProjects = (content?.projects || []).filter(
    (p) => p.name?.trim() || p.description?.trim()
  );
  const validEducation = (content?.education || []).filter(
    (e) => e.institution?.trim() || e.degree?.trim() || e.field_of_study?.trim()
  );
  const validCertifications = (content?.certifications || []).filter((c) =>
    c.name?.trim()
  );
  const skillGroups = groupSkillsForResume(content?.skills || []);

  const hasAnyContent =
    Boolean(personal.full_name?.trim()) ||
    Boolean(content?.summary?.trim()) ||
    skillGroups.length > 0 ||
    validExperience.length > 0 ||
    validProjects.length > 0 ||
    validEducation.length > 0 ||
    validCertifications.length > 0;

  const sections = {
    summary: content?.summary?.trim() ? (
      <section className="rm-paper-section" key="sec-summary">
        <h2>Professional Summary</h2>
        <p className="rm-paper-body">{content.summary.trim()}</p>
      </section>
    ) : null,

    skills:
      skillGroups.length > 0 ? (
        <section className="rm-paper-section" key="sec-skills">
          <h2>{activeTemplate === "graduate" ? "Skills" : "Technical Skills"}</h2>
          <div className="rm-paper-skills">
            {skillGroups.map((group, idx) => (
              <p className="rm-paper-skill-line" key={`sk-${idx}`}>
                {group.label ? (
                  <>
                    <strong>{group.label}:</strong> {group.items.join(", ")}
                  </>
                ) : (
                  group.items.join(", ")
                )}
              </p>
            ))}
          </div>
        </section>
      ) : null,

    education:
      validEducation.length > 0 ? (
        <section className="rm-paper-section" key="sec-education">
          <h2>Education</h2>
          {validEducation.map((edu, idx) => {
            const degreeLine = [edu.degree, edu.field_of_study]
              .filter(Boolean)
              .join(" in ");
            const primary = degreeLine || edu.institution;
            const subParts = [
              degreeLine && edu.institution ? edu.institution : "",
              edu.gpa ? `GPA: ${edu.gpa}` : "",
            ].filter(Boolean);

            return (
              <div className="rm-paper-entry" key={`preview-edu-${idx}`}>
                <div className="rm-paper-entry-top">
                  <strong>{primary}</strong>
                  {edu.graduation_year && (
                    <span className="rm-paper-date">{edu.graduation_year}</span>
                  )}
                </div>
                {subParts.length > 0 && (
                  <p className="rm-paper-sub">{subParts.join("  |  ")}</p>
                )}
              </div>
            );
          })}
        </section>
      ) : null,

    projects:
      validProjects.length > 0 ? (
        <section className="rm-paper-section" key="sec-projects">
          <h2>Projects</h2>
          {validProjects.map((proj, idx) => (
            <div className="rm-paper-entry" key={`preview-proj-${idx}`}>
              <div className="rm-paper-entry-top">
                <strong>{proj.name || "Project"}</strong>
                {proj.tech_stack && (
                  <span className="rm-paper-date">{proj.tech_stack}</span>
                )}
              </div>
              {proj.link && <p className="rm-paper-link">{proj.link}</p>}
              <DescriptionBlock text={proj.description} />
            </div>
          ))}
        </section>
      ) : null,

    experience:
      validExperience.length > 0 ? (
        <section className="rm-paper-section" key="sec-experience">
          <h2>
            {activeTemplate === "graduate"
              ? "Internships & Experience"
              : "Experience"}
          </h2>
          {validExperience.map((exp, idx) => (
            <div className="rm-paper-entry" key={`preview-exp-${idx}`}>
              <div className="rm-paper-entry-top">
                <strong>
                  {exp.role || exp.organization}
                  {exp.role && exp.organization && (
                    <span className="rm-paper-org"> | {exp.organization}</span>
                  )}
                </strong>
                {exp.duration && (
                  <span className="rm-paper-date">{exp.duration}</span>
                )}
              </div>
              <DescriptionBlock text={exp.description} />
            </div>
          ))}
        </section>
      ) : null,

    certifications:
      validCertifications.length > 0 ? (
        <section className="rm-paper-section" key="sec-certifications">
          <h2>
            {activeTemplate === "graduate"
              ? "Certifications & Achievements"
              : "Certifications"}
          </h2>
          <div className="rm-paper-certs">
            {validCertifications.map((cert, idx) => (
              <div className="rm-paper-entry-top rm-paper-cert-row" key={`preview-cert-${idx}`}>
                <span>
                  <strong>{cert.name}</strong>
                  {cert.issuer && (
                    <span className="rm-paper-org"> — {cert.issuer}</span>
                  )}
                </span>
                {cert.year && <span className="rm-paper-date">{cert.year}</span>}
              </div>
            ))}
          </div>
        </section>
      ) : null,
  };

  const orderedKeys =
    activeTemplate === "graduate"
      ? ["summary", "education", "skills", "projects", "experience", "certifications"]
      : activeTemplate === "modern"
      ? ["summary", "experience", "projects", "skills", "education", "certifications"]
      : ["summary", "education", "experience", "projects", "skills", "certifications"];

  return (
    <aside
      className={`rm-preview-shell ${fullWidth ? "is-full-width" : ""}`}
      aria-label="Live resume preview"
    >
      <div className="rm-preview-toolbar">
        <div className="rm-preview-title">
          <Eye size={16} />
          <h3>Live A4 Preview</h3>
        </div>

        <div className="rm-preview-actions">
          {onTemplateChange && (
            <div className="rm-template-pills" role="group" aria-label="Resume template">
              {RESUME_TEMPLATES.map((tpl) => (
                <button
                  key={tpl.id}
                  type="button"
                  className={`rm-template-pill ${
                    activeTemplate === tpl.id ? "is-active" : ""
                  }`}
                  onClick={() => onTemplateChange(tpl.id)}
                >
                  {tpl.shortLabel || tpl.label.split(" ")[0]}
                </button>
              ))}
            </div>
          )}

          <button
            type="button"
            className="rm-btn rm-btn-primary rm-btn-sm"
            onClick={onExportPdf}
            disabled={exporting}
          >
            {exporting ? (
              <>
                <Loader2 size={14} className="rm-spin" />
                Exporting...
              </>
            ) : (
              <>
                <Download size={14} />
                Download PDF
              </>
            )}
          </button>
        </div>
      </div>

      <div className="rm-preview-viewport">
        <article className={`rm-paper rm-paper-${activeTemplate}`}>
          <header className="rm-paper-header">
            <h1>{personal.full_name?.trim() || "Your Full Name"}</h1>
            {personal.headline?.trim() && (
              <p className="rm-paper-headline">{personal.headline}</p>
            )}
            {allContacts.length > 0 ? (
              activeTemplate === "classic" ? (
                <p className="rm-paper-contact">
                  {allContacts.join("  |  ")}
                </p>
              ) : (
                <>
                  {primaryContact.length > 0 && (
                    <p className="rm-paper-contact">
                      {primaryContact.join("  ·  ")}
                    </p>
                  )}
                  {profileLinks.length > 0 && (
                    <p className="rm-paper-contact rm-paper-contact-links">
                      {profileLinks.join("  ·  ")}
                    </p>
                  )}
                </>
              )
            ) : (
              <p className="rm-paper-placeholder">
                Add your email, phone, location, and profile links in Personal Details
              </p>
            )}
          </header>

          {!hasAnyContent && (
            <div className="rm-paper-empty-hint">
              Start filling out the sections in the Resume Builder to see your
              ATS-friendly A4 resume update live here.
            </div>
          )}

          {orderedKeys.map((key) => sections[key])}
        </article>
      </div>
    </aside>
  );
}

export default ResumePreview;
