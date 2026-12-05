import { useState, useEffect, useMemo, useRef } from 'react';
import { Info, LayoutGrid, List, Search, X } from 'lucide-react';
import { useSearchParams } from 'react-router-dom';
import Seo from '../seo/Seo';
import { inventoryMeta } from '../seo/meta';
import SkeletonCard from '../components/SkeletonCard';
import SkeletonRow from '../components/SkeletonRow';
import BikeCard from '../components/BikeCard';
import BikeRow from '../components/BikeRow';
import BikeFilters from '../components/BikeFilters';
import useBikes from '../hooks/useBikes';
import { getContactLinks, openViber } from '../utils/contactLinks';
import { parsePrice, bikeImageProps, preloadImage, CARD_SIZES, ROW_SIZES } from '../utils/format';

const SORT_OPTIONS = [
  { value: 'newest', label: 'Newest listed' },
  { value: 'brand', label: 'Brand, A to Z' },
  { value: 'price-asc', label: 'Price, low to high' },
  { value: 'price-desc', label: 'Price, high to low' },
  { value: 'year-desc', label: 'Year, newest first' },
  { value: 'year-asc', label: 'Year, oldest first' },
  { value: 'mileage-asc', label: 'Mileage, low to high' },
];

// Bikes added per batch as the visitor scrolls. 12 divides evenly into the
// 2, 3 and 4 column grids, so the last row is never ragged.
const PAGE_SIZE = 12;
// List rows are about a third of a card's height, so a batch is bigger.
const LIST_PAGE_SIZE = 24;
// Grid or list, remembered between visits (the URL's ?view= wins when present)
const VIEW_STORAGE = 'kb-inventory-view';
const VIEWS = ['grid', 'list'];
const readStoredView = () => {
  try {
    const stored = localStorage.getItem(VIEW_STORAGE);
    return VIEWS.includes(stored) ? stored : null;
  } catch {
    return null; // storage unavailable (private mode, blocked)
  }
};
const storeView = (view) => {
  try { localStorage.setItem(VIEW_STORAGE, view); } catch { /* storage unavailable */ }
};
// The next batch is added while its sentinel is still this far below the
// viewport, so new cards are already in place long before they scroll into view.
const LOAD_AHEAD = '0px 0px 1800px 0px';
const MIN_SKELETON_MS = 900;
// Without IntersectionObserver there is no way to know when to load more,
// so show everything at once rather than strand the visitor.
const CAN_OBSERVE = typeof IntersectionObserver !== 'undefined';

const Inventory = () => {
  const { bikes: bikesData, loading: fetching } = useBikes();
  const [searchParams, setSearchParams] = useSearchParams();

  // Keep the skeleton up briefly on a cold load so the grid doesn't flash.
  // If the inventory is already cached, skip the wait.
  const [minElapsed, setMinElapsed] = useState(!fetching);
  useEffect(() => {
    if (minElapsed) return undefined;
    const timer = setTimeout(() => setMinElapsed(true), MIN_SKELETON_MS);
    return () => clearTimeout(timer);
  }, [minElapsed]);
  const loading = fetching || !minElapsed;

  // Display: ?view= in the URL wins (a shared link), then the visitor's last
  // choice, then the grid. 'grid' is the default, so it is never written to the URL.
  const [storedView, setStoredView] = useState(readStoredView);
  const urlView = searchParams.get('view');
  const view = VIEWS.includes(urlView) ? urlView : storedView || 'grid';
  const isList = view === 'list';
  const pageSize = isList ? LIST_PAGE_SIZE : PAGE_SIZE;
  // The list reads like a stock sheet, so it always opens sorted by brand (and
  // grouped under brand headings); the grid opens on the newest arrivals. A
  // ?sort= in the URL overrides either, except that the list ignores
  // sort=newest: that is the grid's default and in an old or shared URL it
  // would silently switch the brand headings off. Picking "Newest listed"
  // inside the list still works, but only for the current visit (never in the URL).
  const defaultSort = isList ? 'brand' : 'newest';
  const [listNewest, setListNewest] = useState(false);
  const urlSort = searchParams.get('sort');
  const sort = isList
    ? (listNewest ? 'newest' : (urlSort && urlSort !== 'newest' ? urlSort : 'brand'))
    : (urlSort || 'newest');

  const filters = useMemo(() => ({
    search: searchParams.get('search') || '',
    brand: searchParams.get('brand') || 'All',
    type: searchParams.get('type') || 'All',
    priceMin: searchParams.get('priceMin') || '',
    priceMax: searchParams.get('priceMax') || '',
    sort
  }), [searchParams, sort]);

  const brands = useMemo(
    () => [...new Set(bikesData.map((b) => b.brand).filter(Boolean))].sort(),
    [bikesData]
  );
  const types = useMemo(
    () => [...new Set(bikesData.map((b) => b.type).filter(Boolean))].sort(),
    [bikesData]
  );

  const filteredBikes = useMemo(() => {
    const searchTerm = filters.search.toLowerCase().trim();
    const searchWords = searchTerm.split(/\s+/).filter(Boolean);
    const priceMin = filters.priceMin !== '' ? parseFloat(filters.priceMin) : null;
    const priceMax = filters.priceMax !== '' ? parseFloat(filters.priceMax) : null;

    const matched = bikesData.filter((bike) => {
      const matchesSearch =
        searchWords.length === 0 ||
        searchWords.every((word) =>
          bike.brand?.toLowerCase().includes(word) ||
          bike.model?.toLowerCase().includes(word) ||
          bike.type?.toLowerCase().includes(word)
        );
      const matchesBrand = filters.brand === 'All' || bike.brand === filters.brand;
      const matchesType = filters.type === 'All' || bike.type === filters.type;
      const bikePrice = parsePrice(bike.price);
      const matchesPriceMin = priceMin === null || bikePrice >= priceMin;
      const matchesPriceMax = priceMax === null || bikePrice <= priceMax;
      return matchesSearch && matchesBrand && matchesType && matchesPriceMin && matchesPriceMax;
    });

    switch (filters.sort) {
      case 'brand':
        // A to Z by brand, then model, then the newest year first within a model
        return matched.sort((a, b) =>
          (a.brand || '').localeCompare(b.brand || '', undefined, { sensitivity: 'base' }) ||
          (a.model || '').localeCompare(b.model || '', undefined, { sensitivity: 'base', numeric: true }) ||
          Number(b.year) - Number(a.year)
        );
      case 'price-asc':
        return matched.sort((a, b) => parsePrice(a.price) - parsePrice(b.price));
      case 'price-desc':
        return matched.sort((a, b) => parsePrice(b.price) - parsePrice(a.price));
      case 'year-asc':
        return matched.sort((a, b) => Number(a.year) - Number(b.year));
      case 'year-desc':
        return matched.sort((a, b) => Number(b.year) - Number(a.year));
      case 'mileage-asc':
        return matched.sort((a, b) => parsePrice(a.mileage) - parsePrice(b.mileage));
      default:
        // "Newest listed": sort by the backend's createdAt timestamp (set on
        // upload) rather than relying on fetch order.
        return matched.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
    }
  }, [bikesData, filters]);

  const setFilter = (key, value) => {
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      if (value === 'All' || value === '') {
        next.delete(key);
      } else {
        next.set(key, value);
      }
      return next;
    }, { replace: true });
  };
  // Empty-state Viber link, worded from whatever they were filtering on
  const wantedLinks = useMemo(() => {
    const wanted = [
      filters.brand !== 'All' && filters.brand,
      filters.type !== 'All' && filters.type,
      filters.search,
    ].filter(Boolean).join(' ');
    return getContactLinks({
      message: wanted
        ? `Hi Katingin Bikes, I'm looking for a bike (${wanted}). Do you have one in stock or coming in?`
        : "Hi Katingin Bikes, I'm looking for a pre-owned bike. What do you have coming in?",
    });
  }, [filters]);

  const clearAllFilters = () => {
    setSearchParams(new URLSearchParams(), { replace: true });
  };
  const setSort = (value) => {
    // In the list, "Newest listed" is held in state for this visit, not in the URL
    const newestInList = isList && value === 'newest';
    setListNewest(newestInList);
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      if (value === defaultSort || newestInList) {
        next.delete('sort');
      } else {
        next.set('sort', value);
      }
      return next;
    }, { replace: true });
  };

  const setView = (value) => {
    setStoredView(value);
    storeView(value);
    setListNewest(false); // each switch opens the list on brand again
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      if (value === 'list') {
        next.set('view', 'list');
        // Drop the grid's own default sort; any other sort the visitor picked
        // (price, year...) is kept.
        if (next.get('sort') === 'newest') next.delete('sort');
      } else {
        next.delete('view');
      }
      return next;
    }, { replace: true });
  };

  const activeChips = useMemo(() => [
    filters.search && { key: 'search', label: `"${filters.search}"` },
    filters.brand !== 'All' && { key: 'brand', label: filters.brand },
    filters.type !== 'All' && { key: 'type', label: filters.type },
    filters.priceMin && { key: 'priceMin', label: `Min ₱${Number(filters.priceMin).toLocaleString()}` },
    filters.priceMax && { key: 'priceMax', label: `Max ₱${Number(filters.priceMax).toLocaleString()}` },
  ].filter(Boolean), [filters]);

  // Infinite scroll: the visible count belongs to one set of filters, so any
  // change to the filters or sort (the URL) starts again from the first batch.
  const querySignature = searchParams.toString();
  // The view is part of the signature (it is in the URL, or resolves to the
  // stored choice), so switching grid/list also starts again from the first batch.
  const batchSignature = `${querySignature}|${view}|${filters.sort}`;
  const [visible, setVisible] = useState({ signature: batchSignature, count: pageSize });
  const visibleCount = !CAN_OBSERVE
    ? Infinity
    : visible.signature === batchSignature ? visible.count : pageSize;

  const shownBikes = filteredBikes.slice(0, visibleCount);
  const hasMore = shownBikes.length < filteredBikes.length;

  // List view in brand order is shown as a stock sheet: a heading per brand
  // with its bikes underneath. Any other sort is a flat list (a price sort
  // can't also keep each brand together).
  const grouped = isList && filters.sort === 'brand';
  const brandCounts = useMemo(() => {
    const counts = new Map();
    filteredBikes.forEach((b) => counts.set(b.brand || 'Other', (counts.get(b.brand || 'Other') || 0) + 1));
    return counts;
  }, [filteredBikes]);
  // Grouping the visible slice is enough: the bikes are in brand order, so a
  // brand cut off by the batch simply continues under the same heading as more load.
  const brandGroups = [];
  if (grouped) {
    shownBikes.forEach((bike) => {
      const brand = bike.brand || 'Other';
      const last = brandGroups[brandGroups.length - 1];
      if (last && last.brand === brand) last.bikes.push(bike);
      else brandGroups.push({ brand, bikes: [bike] });
    });
  }
  const resultsLabel = `${filteredBikes.length} ${filteredBikes.length === 1 ? 'bike' : 'bikes'}`;

  // A sentinel under the grid asks for the next batch while it is still
  // 1800px below the viewport. The observer is recreated after every batch, so
  // if the sentinel is still inside that margin (tall screen, short batch) it
  // reports straight away and keeps going until the grid is far enough ahead.
  const sentinelRef = useRef(null);
  useEffect(() => {
    const node = sentinelRef.current;
    if (loading || !hasMore || !node) return undefined;
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting)) {
        setVisible({ signature: batchSignature, count: visibleCount + pageSize });
      }
    }, { rootMargin: LOAD_AHEAD });
    observer.observe(node);
    return () => observer.disconnect();
  }, [loading, hasMore, batchSignature, visibleCount, pageSize]);

  // Warm the browser cache with the photos of the batch after the visible one,
  // so when its cards are added their images are already there. Capped at one
  // grid batch: a list batch is 24 thumbnails and they are tiny anyway.
  useEffect(() => {
    filteredBikes.slice(visibleCount, visibleCount + PAGE_SIZE).forEach((bike) => {
      preloadImage(bikeImageProps(bike, isList ? ROW_SIZES : CARD_SIZES));
    });
  }, [filteredBikes, visibleCount, isList]);

  return (
    <div className="inventory-page">
      <Seo meta={inventoryMeta(filteredBikes)} />

      <div className="kb-wide">
        <header className="kb-page-head d-flex flex-column align-items-start gap-3">
          <h1 className="kb-display-lg kb-page-title">Inventory</h1>
          {!loading && bikesData.length > 0 && (
            <p className="m-0 d-md-none" style={{ color: 'var(--ink-muted)' }}>
              {bikesData.length} pre-owned motorcycles and big bikes, each with complete papers.
            </p>
          )}
          <div className="kb-notice w-100 mt-2">
            <Info size={20} strokeWidth={1.75} aria-hidden="true" />
            <span>Stocks and prices can change without notice. Contact us on Facebook or Viber to confirm availability and the unit&apos;s condition.</span>
          </div>
        </header>

        <BikeFilters
          filters={filters}
          brands={brands}
          types={types}
          onChange={setFilter}
          onReset={clearAllFilters}
          activeCount={activeChips.length}
        />

        <section aria-label="Results" className="mt-4">
          {!loading && (
            <>
              <div className="kb-results-bar">
                <span style={{ color: 'var(--ink-muted)' }} aria-live="polite">{resultsLabel}</span>
                <div className="kb-results-tools">
                  <div className="kb-view-toggle" role="group" aria-label="Display">
                    <button
                      type="button"
                      aria-label="Grid view"
                      aria-pressed={!isList}
                      onClick={() => setView('grid')}
                    >
                      <LayoutGrid size={20} strokeWidth={1.75} aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      aria-label="List view"
                      aria-pressed={isList}
                      onClick={() => setView('list')}
                    >
                      <List size={20} strokeWidth={1.75} aria-hidden="true" />
                    </button>
                  </div>
                  <div className="kb-sort">
                    <label htmlFor="inventory-sort" className="kb-label kb-sort-label">Sort by</label>
                    <select
                      id="inventory-sort"
                      className="form-select moto-input"
                      value={filters.sort}
                      onChange={(e) => setSort(e.target.value)}
                    >
                      {SORT_OPTIONS.map((opt) => <option key={opt.value} value={opt.value}>{opt.label}</option>)}
                    </select>
                  </div>
                </div>
              </div>

              {activeChips.length > 0 && (
                <div className="d-flex flex-wrap align-items-center gap-2 mb-4">
                  {activeChips.map((chip) => (
                    <button
                      type="button"
                      key={chip.key}
                      className="kb-tag kb-tag-lg"
                      aria-label={`Remove filter ${chip.label}`}
                      onClick={() => setFilter(chip.key, chip.key === 'brand' || chip.key === 'type' ? 'All' : '')}
                    >
                      {chip.label}
                      <X size={14} strokeWidth={1.75} aria-hidden="true" />
                    </button>
                  ))}
                  {activeChips.length > 1 && (
                    <button type="button" className="kb-link border-0 bg-transparent p-0 ms-2" onClick={clearAllFilters}>
                      Reset filters
                    </button>
                  )}
                </div>
              )}
            </>
          )}

          {loading ? (
            isList ? (
              <div className="kb-list" aria-busy="true" aria-label="Loading bikes">
                {Array.from({ length: 8 }).map((_, i) => <SkeletonRow key={i} />)}
              </div>
            ) : (
              <div className="kb-grid" aria-busy="true" aria-label="Loading bikes">
                {Array.from({ length: PAGE_SIZE }).map((_, i) => <SkeletonCard key={i} />)}
              </div>
            )
          ) : filteredBikes.length > 0 ? (
            <>
              {grouped ? (
                <div className="kb-list-groups">
                  {brandGroups.map((group, g) => {
                    const total = brandCounts.get(group.brand);
                    const before = brandGroups.slice(0, g).reduce((n, x) => n + x.bikes.length, 0);
                    return (
                      <section key={group.brand} aria-labelledby={`brand-${g}`}>
                        <h2 className="kb-group-head" id={`brand-${g}`}>
                          <span className="kb-group-name">{group.brand}</span>
                          <span className="kb-group-count">{total} {total === 1 ? 'bike' : 'bikes'}</span>
                        </h2>
                        <div className="kb-list">
                          {group.bikes.map((bike, i) => (
                            <BikeRow key={bike._id} bike={bike} eager={before + i < 6} showBrand={false} />
                          ))}
                        </div>
                      </section>
                    );
                  })}
                </div>
              ) : isList ? (
                <div className="kb-list">
                  {shownBikes.map((bike, i) => <BikeRow key={bike._id} bike={bike} eager={i < 6} />)}
                </div>
              ) : (
                <div className="kb-grid">
                  {shownBikes.map((bike, i) => <BikeCard key={bike._id} bike={bike} eager={i < 4} />)}
                </div>
              )}
              {hasMore && <div ref={sentinelRef} aria-hidden="true" style={{ height: '1px' }} />}
            </>
          ) : (
            <div className="moto-card kb-empty">
              <Search size={40} strokeWidth={1.75} className="mb-3" style={{ color: 'var(--ink-subtle)' }} aria-hidden="true" />
              <h2 className="kb-h3 mb-2">No matching bikes</h2>
              <p className="mb-4" style={{ color: 'var(--ink-muted)' }}>
                Try adjusting your search or price range, or tell us what you are looking for and we will let you know when it comes in.
              </p>
              <div className="d-flex flex-column flex-sm-row justify-content-center gap-3">
                <button type="button" onClick={clearAllFilters} className="moto-btn">
                  Reset all filters
                </button>
                <a
                  href={wantedLinks.viber}
                  onClick={openViber}
                  target="_blank"
                  rel="noreferrer"
                  className="moto-btn moto-btn-outline"
                  data-umami-event="viber_click"
                  data-umami-event-placement="inventory-empty"
                >
                  Ask us on Viber
                </a>
              </div>
            </div>
          )}
        </section>
      </div>
    </div>
  );
};

export default Inventory;
