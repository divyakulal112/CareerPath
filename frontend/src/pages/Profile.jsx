import { useEffect, useState } from "react";
import WelcomeBanner from "../components/dashboard/WelcomeBanner";
import StatsCards from "../components/dashboard/StatsCards";
import ProfileCompletionCard from "../components/profile/ProfileCompletionCard";
import ProfileForm from "../components/profile/ProfileForm";
import ProfileSummary from "../components/profile/ProfileSummary";
import { useAuth } from "../context/AuthContext";
import {
  createProfile,
  getMyProfile,
  updateMyProfile,
} from "../services/api";
import {
  INITIAL_PROFILE,
  getProfileCompletion,
  mapApiProfileToForm,
  mapFormToApiPayload,
  parseCommaSeparatedList,
  sanitizeProfileData,
  saveEducationLevelForUser,
  validateProfile,
} from "../utils/profileStorage";

function Profile() {
  const auth = useAuth();
  const user = auth?.user ?? null;
  const session = auth?.session ?? null;
  const accessToken = session?.access_token ?? null;
  const userId = user?.id ?? null;

  const [savedProfile, setSavedProfile] = useState(null);
  const [formData, setFormData] = useState(INITIAL_PROFILE);
  const [isEditing, setIsEditing] = useState(true);
  const [isLoading, setIsLoading] = useState(() => Boolean(accessToken));
  const [isSaving, setIsSaving] = useState(false);
  const [loadError, setLoadError] = useState(null);
  const [reloadCount, setReloadCount] = useState(0);
  const [errors, setErrors] = useState({});
  const [statusMessage, setStatusMessage] = useState(null);

  useEffect(() => {
    if (!accessToken) {
      return undefined;
    }

    const controller = new AbortController();

    async function fetchStudentProfile() {
      try {
        const remoteProfile = await getMyProfile(accessToken, {
          signal: controller.signal,
        });

        if (controller.signal.aborted) {
          return;
        }

        if (remoteProfile) {
          const mapped = mapApiProfileToForm(remoteProfile, userId);
          setSavedProfile(mapped);
          setFormData(mapped);
          setIsEditing(false);
        } else {
          setSavedProfile(null);
          setFormData(INITIAL_PROFILE);
          setIsEditing(true);
        }

        setLoadError(null);
        setIsLoading(false);
      } catch (err) {
        if (err?.name === "AbortError" || controller.signal.aborted) {
          return;
        }
        setLoadError(
          err?.message || "Unable to load your profile from the backend."
        );
        setIsLoading(false);
      }
    }

    fetchStudentProfile();

    return () => {
      controller.abort();
    };
  }, [accessToken, userId, reloadCount]);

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

  async function handleSaveProfile(event) {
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

    if (!accessToken) {
      setStatusMessage({
        type: "error",
        text: "Your session has expired. Please log in again to save your profile.",
      });
      return;
    }

    setIsSaving(true);
    setStatusMessage(null);

    try {
      const fullName =
        user?.user_metadata?.full_name ||
        user?.user_metadata?.name ||
        (user?.email ? user.email.split("@")[0] : "");

      const apiPayload = mapFormToApiPayload(cleanedData, fullName);
      saveEducationLevelForUser(userId, cleanedData.educationLevel);

      const persistedRecord = savedProfile
        ? await updateMyProfile(apiPayload, accessToken)
        : await createProfile(apiPayload, accessToken);

      const mappedSaved = mapApiProfileToForm(persistedRecord, userId);
      const nextProfile = {
        ...mappedSaved,
        educationLevel:
          cleanedData.educationLevel || mappedSaved.educationLevel,
      };

      setSavedProfile(nextProfile);
      setFormData(nextProfile);
      setErrors({});
      setIsEditing(false);
      setStatusMessage({
        type: "success",
        text: savedProfile
          ? "Profile updated successfully in Supabase!"
          : "Profile created and saved to Supabase!",
      });
    } catch (err) {
      setStatusMessage({
        type: "error",
        text: err?.message || "Failed to save profile. Please try again.",
      });
    } finally {
      setIsSaving(false);
    }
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

  function handleRetryLoad() {
    setIsLoading(true);
    setLoadError(null);
    setReloadCount((prev) => prev + 1);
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

      {isLoading ? (
        <section className="profile-card">
          <div className="backend-loading" role="status">
            <span className="loading-dot" aria-hidden="true" />
            <span>Loading your student profile...</span>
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
              Retry Loading Profile
            </button>
          </div>
        </section>
      ) : isEditing ? (
        <ProfileForm
          formData={formData}
          errors={errors}
          hasSavedProfile={Boolean(savedProfile)}
          isSaving={isSaving}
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
