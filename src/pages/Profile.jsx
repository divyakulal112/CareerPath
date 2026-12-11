import { useState } from "react";
import WelcomeBanner from "../components/dashboard/WelcomeBanner";
import StatsCards from "../components/dashboard/StatsCards";
import ProfileCompletionCard from "../components/profile/ProfileCompletionCard";
import ProfileForm from "../components/profile/ProfileForm";
import ProfileSummary from "../components/profile/ProfileSummary";
import {
  INITIAL_PROFILE,
  getProfileCompletion,
  loadProfileFromStorage,
  parseCommaSeparatedList,
  sanitizeProfileData,
  saveProfileToStorage,
  validateProfile,
} from "../utils/profileStorage";

function Profile() {
  const [savedProfile, setSavedProfile] = useState(() => loadProfileFromStorage());
  const [formData, setFormData] = useState(() => savedProfile ?? INITIAL_PROFILE);
  const [isEditing, setIsEditing] = useState(() => !savedProfile);
  const [errors, setErrors] = useState({});
  const [statusMessage, setStatusMessage] = useState(null);

  const activeData = isEditing ? formData : savedProfile ?? INITIAL_PROFILE;
  const completion = getProfileCompletion(activeData);
  const skillList = parseCommaSeparatedList(activeData.technicalSkills);

  const profileStats = [
    {
      title: "Education",
      value: activeData.educationLevel || "Not added",
      description: activeData.courseName
        ? `${activeData.courseName}${activeData.specialization ? ` · ${activeData.specialization}` : ""}`
        : "Add your academic background",
    },
    {
      title: "Technical Skills",
      value: String(skillList.length),
      description:
        skillList.length > 0
          ? skillList.slice(0, 3).join(", ")
          : "Add comma-separated skills",
    },
    {
      title: "Target Role",
      value: activeData.targetCareerRole || "Pending",
      description: activeData.graduationYear
        ? `Graduation ${activeData.graduationYear}`
        : "Set your target career role",
    },
  ];

  function handleChange(event) {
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

  function handleSaveProfile(event) {
    event.preventDefault();

    const cleanedData = sanitizeProfileData(formData);
    const validationErrors = validateProfile(cleanedData);

    if (Object.keys(validationErrors).length > 0) {
      setErrors(validationErrors);
      setStatusMessage({
        type: "error",
        text: "Please complete all required fields correctly before saving.",
      });
      return;
    }

    const didSave = saveProfileToStorage(cleanedData);
    if (!didSave) {
      setStatusMessage({
        type: "error",
        text: "Unable to save profile to browser storage.",
      });
      return;
    }

    setSavedProfile(cleanedData);
    setFormData(cleanedData);
    setErrors({});
    setIsEditing(false);
    setStatusMessage({
      type: "success",
      text: "Profile saved locally in your browser.",
    });
  }

  function handleEditProfile() {
    setFormData(savedProfile ?? INITIAL_PROFILE);
    setErrors({});
    setStatusMessage(null);
    setIsEditing(true);
  }

  function handleCancelEdit() {
    setFormData(savedProfile ?? INITIAL_PROFILE);
    setErrors({});
    setStatusMessage(null);
    setIsEditing(false);
  }

  return (
    <>
      <WelcomeBanner
        eyebrow="STUDENT PROFILE"
        title="My Profile"
        description="Manage your academic background, technical skills, and career direction in one place."
      />

      <ProfileCompletionCard
        completedFields={completion.completedFields}
        totalFields={completion.totalFields}
        percentage={completion.percentage}
        hasSavedProfile={Boolean(savedProfile)}
      />

      <StatsCards title="Profile Snapshot" stats={profileStats} />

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

      {isEditing ? (
        <ProfileForm
          formData={formData}
          errors={errors}
          hasSavedProfile={Boolean(savedProfile)}
          onChange={handleChange}
          onSubmit={handleSaveProfile}
          onCancel={handleCancelEdit}
        />
      ) : (
        <ProfileSummary profile={savedProfile} onEdit={handleEditProfile} />
      )}
    </>
  );
}

export default Profile;
