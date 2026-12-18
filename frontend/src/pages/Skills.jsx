import { useEffect, useState } from "react";
import WelcomeBanner from "../components/dashboard/WelcomeBanner";
import StatsCards from "../components/dashboard/StatsCards";
import { InteractiveBarChart, RevealSection, SpotlightCard } from "../components/ui";
import SkillForm from "../components/skills/SkillForm";
import SkillControls from "../components/skills/SkillControls";
import SkillCard from "../components/skills/SkillCard";
import { useAuth } from "../context/AuthContext";
import {
  createSkill,
  deleteSkill,
  getMySkills,
  updateSkill,
} from "../services/api";
import {
  INITIAL_SKILL_FORM,
  getSkillSummaryStats,
  mapApiSkillToUi,
  mapFormToSkillPayload,
  sanitizeSkillData,
  validateSkill,
} from "../utils/skillsStorage";

function Skills() {
  const auth = useAuth();
  const accessToken = auth?.session?.access_token ?? null;

  const [skills, setSkills] = useState([]);
  const [formData, setFormData] = useState(INITIAL_SKILL_FORM);
  const [editingId, setEditingId] = useState(null);
  const [errors, setErrors] = useState({});
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedCategory, setSelectedCategory] = useState("All");
  const [selectedProficiency, setSelectedProficiency] = useState("All");
  const [pendingDeleteId, setPendingDeleteId] = useState(null);
  const [isLoading, setIsLoading] = useState(() => Boolean(accessToken));
  const [loadError, setLoadError] = useState(null);
  const [isSaving, setIsSaving] = useState(false);
  const [deletingId, setDeletingId] = useState(null);
  const [reloadCount, setReloadCount] = useState(0);
  const [statusMessage, setStatusMessage] = useState(null);

  useEffect(() => {
    if (!accessToken) {
      return undefined;
    }

    const controller = new AbortController();

    async function fetchStudentSkills() {
      try {
        const remoteSkills = await getMySkills(accessToken, {
          signal: controller.signal,
        });

        if (controller.signal.aborted) {
          return;
        }

        setSkills(remoteSkills.map(mapApiSkillToUi));
        setLoadError(null);
        setIsLoading(false);
      } catch (err) {
        if (err?.name === "AbortError" || controller.signal.aborted) {
          return;
        }
        setLoadError(
          err?.message || "Unable to load your skills from the backend."
        );
        setIsLoading(false);
      }
    }

    fetchStudentSkills();

    return () => {
      controller.abort();
    };
  }, [accessToken, reloadCount]);

  const summaryStats = getSkillSummaryStats(skills);
  const normalizedQuery = searchQuery.trim().toLowerCase();

  const filteredSkills = skills.filter((skill) => {
    const matchesCategory =
      selectedCategory === "All" || skill.category === selectedCategory;
    const matchesProficiency =
      selectedProficiency === "All" || skill.proficiency === selectedProficiency;
    const matchesQuery = skill.name.toLowerCase().includes(normalizedQuery);
    return matchesCategory && matchesProficiency && matchesQuery;
  });

  function handleFormChange(event) {
    const { name, value } = event.target;

    setFormData((prev) => ({
      ...prev,
      [name]: value,
    }));

    if (errors[name]) {
      setErrors((prev) => {
        const updated = { ...prev };
        delete updated[name];
        return updated;
      });
    }

    if (statusMessage) {
      setStatusMessage(null);
    }
  }

  async function handleSubmitSkill(event) {
    event.preventDefault();

    const cleaned = sanitizeSkillData(formData);
    const validationErrors = validateSkill(cleaned, skills, editingId);

    if (Object.keys(validationErrors).length > 0) {
      setErrors(validationErrors);
      setStatusMessage({
        type: "error",
        text: "Please fix the highlighted fields before saving.",
      });
      return;
    }

    if (!accessToken) {
      setStatusMessage({
        type: "error",
        text: "Your session has expired. Please log in again to manage skills.",
      });
      return;
    }

    setIsSaving(true);
    setStatusMessage(null);

    try {
      const apiPayload = mapFormToSkillPayload(cleaned);

      if (editingId) {
        const updatedRecord = await updateSkill(editingId, apiPayload, accessToken);
        const mapped = mapApiSkillToUi(updatedRecord);
        setSkills((prev) =>
          prev.map((skill) => (skill.id === editingId ? mapped : skill))
        );
        setStatusMessage({
          type: "success",
          text: `"${mapped.name}" has been updated in Supabase.`,
        });
      } else {
        const createdRecord = await createSkill(apiPayload, accessToken);
        const mapped = mapApiSkillToUi(createdRecord);
        setSkills((prev) => [mapped, ...prev]);
        setStatusMessage({
          type: "success",
          text: `"${mapped.name}" has been added to your skills.`,
        });
      }

      setFormData(INITIAL_SKILL_FORM);
      setEditingId(null);
      setErrors({});
    } catch (err) {
      setStatusMessage({
        type: "error",
        text: err?.message || "Failed to save skill. Please try again.",
      });
    } finally {
      setIsSaving(false);
    }
  }

  function handleStartEdit(skill) {
    setFormData({
      name: skill.name,
      category: skill.category,
      proficiency: skill.proficiency,
      description: skill.description || "",
    });
    setEditingId(skill.id);
    setErrors({});
    setPendingDeleteId(null);
    setStatusMessage(null);
  }

  function handleCancelEdit() {
    setFormData(INITIAL_SKILL_FORM);
    setEditingId(null);
    setErrors({});
    setStatusMessage(null);
  }

  function handleRequestDelete(skillId) {
    setPendingDeleteId(skillId);
    setStatusMessage(null);
  }

  async function handleConfirmDelete(skillId) {
    if (!accessToken) {
      setStatusMessage({
        type: "error",
        text: "Your session has expired. Please log in again to delete skills.",
      });
      return;
    }

    const targetSkill = skills.find((skill) => skill.id === skillId);
    setDeletingId(skillId);
    setStatusMessage(null);

    try {
      await deleteSkill(skillId, accessToken);
      setSkills((prev) => prev.filter((skill) => skill.id !== skillId));
      setPendingDeleteId(null);

      if (editingId === skillId) {
        setFormData(INITIAL_SKILL_FORM);
        setEditingId(null);
        setErrors({});
      }

      setStatusMessage({
        type: "success",
        text: targetSkill
          ? `"${targetSkill.name}" has been deleted.`
          : "Skill deleted.",
      });
    } catch (err) {
      setStatusMessage({
        type: "error",
        text: err?.message || "Failed to delete skill. Please try again.",
      });
    } finally {
      setDeletingId(null);
    }
  }

  function handleCancelDelete() {
    setPendingDeleteId(null);
  }

  function handleClearFilters() {
    setSearchQuery("");
    setSelectedCategory("All");
    setSelectedProficiency("All");
  }

  function handleRetryLoad() {
    setIsLoading(true);
    setLoadError(null);
    setReloadCount((prev) => prev + 1);
  }

  return (
    <>
      <WelcomeBanner
        eyebrow="SKILL INVENTORY"
        title="My Skills"
        description="Add, organize, and track your technical, interpersonal, and tool-based strengths synced with your CareerMind account."
      />

      <StatsCards
        title="Skills Overview"
        stats={summaryStats}
        gridClassName="stats-grid-4"
      />

      {!isLoading && skills.length > 0 && (
        <RevealSection>
          <SpotlightCard className="cm-inline-analytics-card">
            <div className="cm-inline-analytics-head">
              <div>
                <p className="eyebrow">PROFICIENCY BREAKDOWN</p>
                <h3>Skills Distribution</h3>
              </div>
              <span className="cm-inline-analytics-count">
                {skills.length} total
              </span>
            </div>
            <InteractiveBarChart
              orientation="horizontal"
              data={[
                {
                  label: "Advanced",
                  value: skills.filter((s) => s.proficiency === "Advanced").length,
                  tone: "amber",
                },
                {
                  label: "Intermediate",
                  value: skills.filter((s) => s.proficiency === "Intermediate").length,
                  tone: "blue",
                },
                {
                  label: "Beginner",
                  value: skills.filter((s) => s.proficiency === "Beginner").length,
                  tone: "emerald",
                },
              ].filter((d) => d.value > 0)}
            />
          </SpotlightCard>
        </RevealSection>
      )}

      {statusMessage && (
        <div
          className={`status-banner ${
            statusMessage.type === "success" ? "status-success" : "status-error"
          }`}
          role="status"
          aria-live="polite"
        >
          {statusMessage.text}
        </div>
      )}

      <SkillForm
        formData={formData}
        errors={errors}
        isEditing={Boolean(editingId)}
        isSaving={isSaving}
        onChange={handleFormChange}
        onSubmit={handleSubmitSkill}
        onCancelEdit={handleCancelEdit}
      />

      <SkillControls
        searchQuery={searchQuery}
        selectedCategory={selectedCategory}
        selectedProficiency={selectedProficiency}
        totalCount={skills.length}
        filteredCount={filteredSkills.length}
        onSearchChange={setSearchQuery}
        onCategoryChange={setSelectedCategory}
        onProficiencyChange={setSelectedProficiency}
        onClearFilters={handleClearFilters}
      />

      {isLoading ? (
        <section className="profile-card">
          <div className="backend-loading" role="status">
            <span className="loading-dot" aria-hidden="true" />
            <span>Loading your skills from Supabase...</span>
          </div>
        </section>
      ) : loadError ? (
        <section className="profile-card">
          <div className="status-banner status-error" role="alert">
            {loadError}
          </div>
          <div className="form-actions">
            <button
              type="button"
              className="btn-primary"
              onClick={handleRetryLoad}
            >
              Retry Loading Skills
            </button>
          </div>
        </section>
      ) : skills.length === 0 ? (
        <section className="empty-state-card">
          <h3>No skills added yet</h3>
          <p>
            Use the form above to add your first technical skill, soft skill, or
            tool you work with.
          </p>
        </section>
      ) : filteredSkills.length === 0 ? (
        <section className="empty-state-card">
          <h3>No matching skills found</h3>
          <p>
            Try adjusting your search term, category filter, or proficiency
            filter.
          </p>
          <button
            type="button"
            className="btn-secondary"
            onClick={handleClearFilters}
          >
            Reset Search & Filters
          </button>
        </section>
      ) : (
        <section className="skills-grid" aria-label="Skills list">
          {filteredSkills.map((skill) => (
            <SkillCard
              key={skill.id}
              skill={skill}
              isEditingThis={editingId === skill.id}
              isConfirmingDelete={pendingDeleteId === skill.id}
              isDeleting={deletingId === skill.id}
              onEdit={handleStartEdit}
              onRequestDelete={handleRequestDelete}
              onConfirmDelete={handleConfirmDelete}
              onCancelDelete={handleCancelDelete}
            />
          ))}
        </section>
      )}
    </>
  );
}

export default Skills;
