import { useEffect, useState } from "react";
import WelcomeBanner from "../components/dashboard/WelcomeBanner";
import StatsCards from "../components/dashboard/StatsCards";
import SkillForm from "../components/skills/SkillForm";
import SkillControls from "../components/skills/SkillControls";
import SkillCard from "../components/skills/SkillCard";
import {
  INITIAL_SKILL_FORM,
  createSkillId,
  getSkillSummaryStats,
  loadSkillsFromStorage,
  sanitizeSkillData,
  saveSkillsToStorage,
  validateSkill,
} from "../utils/skillsStorage";

function Skills() {
  const [skills, setSkills] = useState(() => loadSkillsFromStorage());
  const [formData, setFormData] = useState(INITIAL_SKILL_FORM);
  const [editingId, setEditingId] = useState(null);
  const [errors, setErrors] = useState({});
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedCategory, setSelectedCategory] = useState("All");
  const [pendingDeleteId, setPendingDeleteId] = useState(null);
  const [statusMessage, setStatusMessage] = useState(null);

  useEffect(() => {
    saveSkillsToStorage(skills);
  }, [skills]);

  const summaryStats = getSkillSummaryStats(skills);
  const normalizedQuery = searchQuery.trim().toLowerCase();

  const filteredSkills = skills.filter((skill) => {
    const matchesCategory =
      selectedCategory === "All" || skill.category === selectedCategory;
    const matchesQuery = skill.name.toLowerCase().includes(normalizedQuery);
    return matchesCategory && matchesQuery;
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

  function handleSubmitSkill(event) {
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

    if (editingId) {
      setSkills((prev) =>
        prev.map((skill) =>
          skill.id === editingId ? { ...skill, ...cleaned } : skill
        )
      );
      setStatusMessage({
        type: "success",
        text: `"${cleaned.name}" has been updated.`,
      });
    } else {
      const newSkill = {
        id: createSkillId(),
        ...cleaned,
      };
      setSkills((prev) => [newSkill, ...prev]);
      setStatusMessage({
        type: "success",
        text: `"${cleaned.name}" has been added to your skills.`,
      });
    }

    setFormData(INITIAL_SKILL_FORM);
    setEditingId(null);
    setErrors({});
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

  function handleConfirmDelete(skillId) {
    const targetSkill = skills.find((skill) => skill.id === skillId);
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
  }

  function handleCancelDelete() {
    setPendingDeleteId(null);
  }

  function handleClearFilters() {
    setSearchQuery("");
    setSelectedCategory("All");
  }

  return (
    <>
      <WelcomeBanner
        eyebrow="SKILL INVENTORY"
        title="My Skills"
        description="Add, organize, and track your technical, interpersonal, and tool-based strengths locally in your browser."
      />

      <StatsCards
        title="Skills Overview"
        stats={summaryStats}
        gridClassName="stats-grid-4"
      />

      {statusMessage && (
        <div
          className={`status-banner ${statusMessage.type === "success" ? "status-success" : "status-error"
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
        onChange={handleFormChange}
        onSubmit={handleSubmitSkill}
        onCancelEdit={handleCancelEdit}
      />

      <SkillControls
        searchQuery={searchQuery}
        selectedCategory={selectedCategory}
        totalCount={skills.length}
        filteredCount={filteredSkills.length}
        onSearchChange={setSearchQuery}
        onCategoryChange={setSelectedCategory}
        onClearFilters={handleClearFilters}
      />

      {skills.length === 0 ? (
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
            Try adjusting your search term or switching the selected category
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
