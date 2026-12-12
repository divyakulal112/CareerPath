function BackendStatusSection({
  careerData,
  isLoading,
  error,
  onRetry,
}) {
  const features = Array.isArray(careerData?.features)
    ? careerData.features
    : [];

  return (
    <section className="backend-section" aria-live="polite">
      <div className="backend-section-header">
        <div>
          <h2>Platform Connection</h2>
          <p>Live status and available capabilities returned by the FastAPI backend.</p>
        </div>

        {error && (
          <button
            type="button"
            className="btn-secondary btn-sm"
            onClick={onRetry}
          >
            Retry Connection
          </button>
        )}
      </div>

      {isLoading ? (
        <div className="backend-loading" role="status">
          <span className="loading-dot" aria-hidden="true" />
          <span>Loading career platform data from backend...</span>
        </div>
      ) : error ? (
        <div className="status-banner status-error backend-banner" role="alert">
          {error}
        </div>
      ) : careerData ? (
        <div className="backend-data-box">
          <div className="status-banner status-success backend-banner">
            {careerData.message}
          </div>

          {features.length > 0 && (
            <div className="backend-features">
              <span className="summary-label">Connected Modules</span>
              <div className="interest-list">
                {features.map((feature) => (
                  <span key={feature}>{feature}</span>
                ))}
              </div>
            </div>
          )}
        </div>
      ) : null}
    </section>
  );
}

export default BackendStatusSection;
