import { Download, Eye, Loader2 } from "lucide-react";
import { RESUME_TEMPLATES } from "../../utils/resumeHelpers";

function ResumePreview({
  template,
  content,
  exporting,
  onTemplateChange,
  onExportPdf,
  fullWidth = false,
}) {
  const personal = content?.personal || {};
  const contactItems = [
    personal.email,
    personal.phone,
    personal.location,
    personal.linkedin,
    personal.github,
    personal.portfolio,
  ].filter(Boolean);

  const validExperience = (content?.experience || []).filter(
    (e) => e.role?.trim() || e.organization?.trim() || e.description?.trim()
  );
  const validProjects = (content?.projects || []).filter(
    (p) => p.name?.trim() || p.description?.trim()
  );
  const validEducation = (content?.education || []).filter(
    (e) => e.institution?.trim() || e.degree?.trim()
  );
  const validCertifications = (content?.certifications || []).filter((c) =>
    c.name?.trim()
  );

  const hasAnyContent =
    Boolean(personal.full_name?.trim()) ||
    Boolean(content?.summary?.trim()) ||
    (content?.skills || []).length > 0 ||
    validExperience.length > 0 ||
    validProjects.length > 0 ||
    validEducation.length > 0 ||
    validCertifications.length > 0;

  return (
    <aside
      className={`rm-preview-shell ${fullWidth ? "is-full-width" : ""}`}
      aria-label="Live resume preview"
    >
      <div className="rm-preview-toolbar">
        <div className="rm-preview-title">
          <Eye size={16} />
          <h3>Live Resume Preview</h3>
        </div>

        <div className="rm-preview-actions">
          {onTemplateChange && (
            <div className="rm-template-pills" role="group" aria-label="Resume template">
              {RESUME_TEMPLATES.map((tpl) => (
                <button
                  key={tpl.id}
                  type="button"
                  className={`rm-template-pill ${
                    template === tpl.id ? "is-active" : ""
                  }`}
                  onClick={() => onTemplateChange(tpl.id)}
                >
                  {tpl.label.split(" ")[0]}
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
        <article className={`rm-paper rm-paper-${template}`}>
          <header className="rm-paper-header">
            <h1>{personal.full_name?.trim() || "Your Full Name"}</h1>
            {personal.headline?.trim() && (
              <p className="rm-paper-headline">{personal.headline}</p>
            )}
            {contactItems.length > 0 ? (
              <p className="rm-paper-contact">{contactItems.join("  •  ")}</p>
            ) : (
              <p className="rm-paper-placeholder">
                email@example.com • +91 00000 00000 • City, Country
              </p>
            )}
          </header>

          {!hasAnyContent && (
            <div className="rm-paper-empty-hint">
              Start filling out the sections in the Resume Builder to see your
              ATS-friendly document update live here.
            </div>
          )}

          {content?.summary?.trim() && (
            <section className="rm-paper-section">
              <h2>Professional Summary</h2>
              <p>{content.summary}</p>
            </section>
          )}

          {content?.skills?.length > 0 && (
            <section className="rm-paper-section">
              <h2>Technical Skills</h2>
              <p>{content.skills.join(", ")}</p>
            </section>
          )}

          {validExperience.length > 0 && (
            <section className="rm-paper-section">
              <h2>Experience</h2>
              {validExperience.map((exp, idx) => (
                <div className="rm-paper-entry" key={`preview-exp-${idx}`}>
                  <div className="rm-paper-entry-top">
                    <strong>
                      {[exp.role, exp.organization].filter(Boolean).join(" — ")}
                    </strong>
                    {exp.duration && <span>{exp.duration}</span>}
                  </div>
                  {exp.description && <p>{exp.description}</p>}
                </div>
              ))}
            </section>
          )}

          {validProjects.length > 0 && (
            <section className="rm-paper-section">
              <h2>Projects</h2>
              {validProjects.map((proj, idx) => (
                <div className="rm-paper-entry" key={`preview-proj-${idx}`}>
                  <div className="rm-paper-entry-top">
                    <strong>{proj.name || "Untitled Project"}</strong>
                    {proj.tech_stack && <span>{proj.tech_stack}</span>}
                  </div>
                  {proj.link && <p className="rm-paper-muted">{proj.link}</p>}
                  {proj.description && <p>{proj.description}</p>}
                </div>
              ))}
            </section>
          )}

          {validEducation.length > 0 && (
            <section className="rm-paper-section">
              <h2>Education</h2>
              {validEducation.map((edu, idx) => (
                <div className="rm-paper-entry" key={`preview-edu-${idx}`}>
                  <div className="rm-paper-entry-top">
                    <strong>
                      {[edu.degree, edu.field_of_study]
                        .filter(Boolean)
                        .join(" — ") || edu.institution}
                    </strong>
                    {edu.graduation_year && <span>{edu.graduation_year}</span>}
                  </div>
                  <p className="rm-paper-muted">
                    {[edu.institution, edu.gpa ? `GPA: ${edu.gpa}` : ""]
                      .filter(Boolean)
                      .join(" | ")}
                  </p>
                </div>
              ))}
            </section>
          )}

          {validCertifications.length > 0 && (
            <section className="rm-paper-section">
              <h2>Certifications</h2>
              <ul className="rm-paper-list">
                {validCertifications.map((cert, idx) => (
                  <li key={`preview-cert-${idx}`}>
                    {[cert.name, cert.issuer, cert.year]
                      .filter(Boolean)
                      .join(" — ")}
                  </li>
                ))}
              </ul>
            </section>
          )}
        </article>
      </div>
    </aside>
  );
}

export default ResumePreview;
