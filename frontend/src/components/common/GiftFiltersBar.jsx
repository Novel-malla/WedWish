import { GIFT_CATEGORIES } from '../../constants/gifts.js';

export const GiftFiltersBar = ({
  search,
  onSearchChange,
  category,
  onCategoryChange,
  status,
  onStatusChange,
  sort,
  onSortChange
}) => {
  return (
    <div className="filters-bar card" style={{ marginBottom: '1.25rem', padding: '1rem' }}>
      <div className="filters-grid">
        <input
          type="search"
          aria-label="Search gifts"
          className="form-input"
          placeholder="Search gifts by name or description..."
          value={search}
          onChange={(e) => onSearchChange(e.target.value)}
        />

        <select
          aria-label="Filter by category"
          className="form-input"
          value={category}
          onChange={(e) => onCategoryChange(e.target.value)}
        >
          <option value="ALL">All Categories</option>
          {GIFT_CATEGORIES.map((cat) => (
            <option key={cat} value={cat}>
              {cat}
            </option>
          ))}
        </select>

        <select
          aria-label="Filter by status"
          className="form-input"
          value={status}
          onChange={(e) => onStatusChange(e.target.value)}
        >
          <option value="ALL">All Statuses</option>
          <option value="AVAILABLE">Available</option>
          <option value="RESERVED">Reserved</option>
          <option value="PURCHASED">Purchased</option>
          <option value="RECEIVED">Received</option>
        </select>

        <select
          aria-label="Sort gifts"
          className="form-input"
          value={sort}
          onChange={(e) => onSortChange(e.target.value)}
        >
          <option value="newest">Newest First</option>
          <option value="price_asc">Price: Low to High</option>
          <option value="price_desc">Price: High to Low</option>
          <option value="priority">Priority: High to Low</option>
        </select>
      </div>
    </div>
  );
};
