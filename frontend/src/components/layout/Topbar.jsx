function Topbar({ activePage, brandName = "CareerMind", userInitial = "S" }) {
  return (
    <header className="topbar">
      <span>
        {brandName} / {activePage}
      </span>
      <div className="avatar">{userInitial}</div>
    </header>
  );
}

export default Topbar;
