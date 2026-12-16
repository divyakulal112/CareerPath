import { parseCommaSeparatedList } from "../../utils/profileStorage";

function ProfileSummary({ profile, onEdit }) {
  const skills = parseCommaSeparatedList(profile.technicalSkills);
  const interests = parseCommaSeparatedList(profile.areasOfInterest);

  return (
    <section className="profile-card">
      <div className="profile-card-header">
        <div>
          <h2>Saved Student Profile</h2>
          <p>Your academic details and career focus synced with your CareerMind account.</p>
        </div>
        <button type="button" className="btn-primary" onClick={onEdit}>
          Edit Profile
        </button>
      </div>

      <div className="summary-grid">
        <div className="summary-item">
          <span className="summary-label">Education Level</span>
          <p>{profile.educationLevel || "Not specified"}</p>
        </div>

        <div className="summary-item">
          <span className="summary-label">Course Name</span>
          <p>{profile.courseName}</p>
        </div>

        <div className="summary-item">
          <span className="summary-label">Specialization</span>
          <p>{profile.specialization}</p>
        </div>

        <div className="summary-item">
          <span className="summary-label">Graduation Year</span>
          <p>{profile.graduationYear}</p>
        </div>

        <div className="summary-item summary-item-wide">
          <span className="summary-label">Target Career Role</span>
          <p>{profile.targetCareerRole}</p>
        </div>
      </div>

      <div className="summary-pills-group">
        <div>
          <span className="summary-label">Technical Skills</span>
          <div className="agent-list summary-pills">
            {skills.length > 0 ? (
              skills.map((skill, index) => (
                <span key={`${skill}-${index}`}>{skill}</span>
              ))
            ) : (
              <span>No skills added yet</span>
            )}
          </div>
        </div>

        <div>
          <span className="summary-label">Areas of Interest</span>
          <div className="interest-list summary-pills">
            {interests.length > 0 ? (
              interests.map((interest, index) => (
                <span key={`${interest}-${index}`}>{interest}</span>
              ))
            ) : (
              <span>No interests added yet</span>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}

export default ProfileSummary;
