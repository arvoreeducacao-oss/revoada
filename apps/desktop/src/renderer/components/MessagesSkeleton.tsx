export const MessagesSkeleton = () => (
  <div className="messages-skeleton" aria-hidden="true">
    {[0, 1, 2, 3].map((i) => (
      <div key={i} className="skeleton-row">
        <span className="skeleton avatar" />
        <div><span className="skeleton line" style={{ width: `${34 - i * 4}%` }} /><span className="skeleton line" style={{ width: `${70 - i * 9}%` }} /></div>
      </div>
    ))}
  </div>
);
