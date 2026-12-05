import { Link } from 'react-router-dom';
import { Bookmark, ChevronRight, Route } from 'lucide-react';
import { bikeAlt, bikePath, bikeImageProps, ROW_SIZES, withPeso, withUnit } from '../utils/format';

/**
 * One bike as a row on the Inventory list view. Same data as BikeCard, laid out
 * for scanning: photo, year and model, odometer, and the brass price plate down
 * the right edge. The whole row is the link. `eager` is for the first rows.
 * `showBrand` is off under a brand heading, where the heading already says it.
 */
const BikeRow = ({ bike, eager = false, showBrand = true }) => (
  <Link to={bikePath(bike)} className="kb-row moto-card moto-card-link">
    <div className="kb-row-media">
      <img
        {...bikeImageProps(bike, ROW_SIZES)}
        alt={bikeAlt(bike)}
        loading={eager ? 'eager' : 'lazy'}
        decoding="async"
      />
    </div>

    <div className="kb-row-body">
      {showBrand && <span className="kb-row-brand">{bike.brand}</span>}
      <h3 className="kb-row-title">
        {bike.year} {bike.model}
      </h3>
      <div className="kb-row-meta">
        <span>
          <Route size={16} strokeWidth={1.75} aria-hidden="true" />
          {withUnit(bike.mileage, 'km')}
        </span>
        {bike.type && <span className="kb-tag kb-row-type">{bike.type}</span>}
        {bike.isReserved && (
          <span className="kb-badge kb-badge-reserved kb-badge-sm">
            <Bookmark size={12} strokeWidth={2} fill="currentColor" aria-hidden="true" />
            Reserved
          </span>
        )}
      </div>
    </div>

    <div className="kb-row-end">
      <span className="kb-price-plate">{withPeso(bike.price)}</span>
      <ChevronRight className="kb-row-chevron" size={20} strokeWidth={1.75} aria-hidden="true" />
    </div>
  </Link>
);

export default BikeRow;
