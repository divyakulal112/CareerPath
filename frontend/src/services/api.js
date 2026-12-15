
const API_BASE_URL = "http://127.0.0.1:8000";

// Existing API
export async function getCareerData() {
    const response = await fetch(`${API_BASE_URL}/api/career`);

    if (!response.ok) {
        throw new Error(`Backend returned status ${response.status}`);
    }

    return response.json();
}

// Get all skills for a student profile
export async function getSkills(profileId) {
    const response = await fetch(
        `${API_BASE_URL}/api/skills/${profileId}`
    );

    if (!response.ok) {
        throw new Error("Failed to fetch skills");
    }

    const result = await response.json();
    return result.data;
}

// Add a new skill
export async function createSkill(skillData) {
    const response = await fetch(`${API_BASE_URL}/api/skills`, {
        method: "POST",
        headers: {
            "Content-Type": "application/json",
        },
        body: JSON.stringify(skillData),
    });

    if (!response.ok) {
        throw new Error("Failed to create skill");
    }

    const result = await response.json();
    return result.data;
}

// Update an existing skill
export async function updateSkill(skillId, skillData) {
    const response = await fetch(
        `${API_BASE_URL}/api/skills/${skillId}`,
        {
            method: "PATCH",
            headers: {
                "Content-Type": "application/json",
            },
            body: JSON.stringify(skillData),
        }
    );

    if (!response.ok) {
        throw new Error("Failed to update skill");
    }

    const result = await response.json();
    return result.data;
}

// Delete a skill
export async function deleteSkill(skillId) {
    const response = await fetch(
        `${API_BASE_URL}/api/skills/${skillId}`,
        {
            method: "DELETE",
        }
    );

    if (!response.ok) {
        throw new Error("Failed to delete skill");
    }

    return resultMessage(response);
}

async function resultMessage(response) {
    return response.json();
}
