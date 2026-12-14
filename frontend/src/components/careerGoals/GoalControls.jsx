import { GOAL_PRIORITIES, GOAL_STATUSES } from "../../utils/careerGoalsStorage";

function GoalControls({
  searchQuery,
  statusFilter,
  priorityFilter,
  totalCount,
  filteredCount,
  onSearchChange,
  onStatusFilterChange,
  onPriorityFilterChange,
  onClearFilters,
}) {
  const statusOptions = ["All", ...GOAL_STATUSES];
  const hasActiveFilter =
    searchQuery.trim().length > 0 ||
    statusFilter !== "All" ||
    priorityFilter !== "All";

  return (
    <section className="skills-controls-card">
      <div className="skills-controls-top">
        <div>
          <h2>Your Career Goals</h2>
          <p>
            Showing {filteredCount} of {totalCount}{" "}
            {totalCount === 1 ? "goal" : "goals"}
          </p>
        </div>

        <div className="goals-search-group">
          <div className="search-field">
            <label htmlFor="goalSearch" className="sr-only">
              Search goals by role, industry, or description
            </label>
            <input
              id="goalSearch"
              type="search"
              placeholder="Search role or industry..."
              value={searchQuery}
              onChange={(event) => onSearchChange(event.target.value)}
            />
          </div>

          <div className="priority-filter-field">
            <label htmlFor="goalPriorityFilter" className="sr-only">
              Filter by priority
            </label>
            <select
              id="goalPriorityFilter"
              value={priorityFilter}
              onChange={(event) => onPriorityFilterChange(event.target.value)}
            >
              <option value="All">All Priorities</option>
              {GOAL_PRIORITIES.map((priority) => (
                <option key={priority} value={priority}>
                  {priority} Priority
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      <div className="skills-filter-row">
        <div className="filter-pills" role="group" aria-label="Filter goals by status">
          {statusOptions.map((status) => (
            <button
              key={status}
              type="button"
              className={`filter-pill ${statusFilter === status ? "active" : ""}`}
              onClick={() => onStatusFilterChange(status)}
            >
              {status}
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

export default GoalControls;
