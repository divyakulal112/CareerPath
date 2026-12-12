import { SKILL_CATEGORIES } from "../../utils/skillsStorage";

function SkillControls({
  searchQuery,
  selectedCategory,
  totalCount,
  filteredCount,
  onSearchChange,
  onCategoryChange,
  onClearFilters,
}) {
  const categories = ["All", ...SKILL_CATEGORIES];
  const hasActiveFilter = searchQuery.trim().length > 0 || selectedCategory !== "All";

  return (
    <section className="skills-controls-card">
      <div className="skills-controls-top">
        <div>
          <h2>Your Skills Inventory</h2>
          <p>
            Showing {filteredCount} of {totalCount}{" "}
            {totalCount === 1 ? "skill" : "skills"}
          </p>
        </div>

        <div className="search-field">
          <label htmlFor="skillSearch" className="sr-only">
            Search skills by name
          </label>
          <input
            id="skillSearch"
            type="search"
            placeholder="Search skills by name..."
            value={searchQuery}
            onChange={(event) => onSearchChange(event.target.value)}
          />
        </div>
      </div>

      <div className="skills-filter-row">
        <div className="filter-pills" role="group" aria-label="Filter by category">
          {categories.map((category) => (
            <button
              key={category}
              type="button"
              className={`filter-pill ${
                selectedCategory === category ? "active" : ""
              }`}
              onClick={() => onCategoryChange(category)}
            >
              {category}
            </button>
          ))}
        </div>

        {hasActiveFilter && (
          <button
            type="button"
            className="btn-link"
            onClick={onClearFilters}
          >
            Clear filters
          </button>
        )}
      </div>
    </section>
  );
}

export default SkillControls;
