/**
 * SkeletonRow: placeholder with the same footprint as a BikeRow.
 * Rendered in the list while the inventory loads.
 */
const SkeletonRow = () => (
  <div className="skeleton-row moto-card" aria-hidden="true">
    <div className="skeleton-row-img" />
    <div className="skeleton-row-body">
      <div className="skeleton-line short" />
      <div className="skeleton-line title" />
      <div className="skeleton-line medium" />
    </div>
  </div>
);

export default SkeletonRow;
