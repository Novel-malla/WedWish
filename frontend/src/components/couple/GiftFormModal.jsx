import { useState } from 'react';
import { GIFT_CATEGORIES, GIFT_PRIORITIES } from '../../constants/gifts.js';

export const GiftFormModal = ({ initialGift = null, onClose, onSave }) => {
  const isEdit = Boolean(initialGift);
  const [form, setForm] = useState({
    name: initialGift?.name || '',
    description: initialGift?.description || '',
    category: initialGift?.category || GIFT_CATEGORIES[0],
    estimatedPrice: initialGift?.estimatedPrice ?? '',
    priority: initialGift?.priority || 'MEDIUM',
    quantity: initialGift?.quantity ?? 1,
    imageUrl: initialGift?.imageUrl || '',
    productUrl: initialGift?.productUrl || ''
  });
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);

    try {
      await onSave({
        name: form.name,
        description: form.description.trim() || null,
        category: form.category,
        estimatedPrice: form.estimatedPrice === '' ? null : Number(form.estimatedPrice),
        priority: form.priority,
        quantity: Number(form.quantity),
        imageUrl: form.imageUrl.trim() || null,
        productUrl: form.productUrl.trim() || null
      });
    } catch (err) {
      setError(err.message || 'Unable to save gift.');
      setSubmitting(false);
    }
  };

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true">
      <div className="card modal-card">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem' }}>
          <h2 style={{ margin: 0, fontSize: '1.25rem', fontFamily: 'var(--font-serif)' }}>
            {isEdit ? 'Edit Gift' : 'Add Gift to Registry'}
          </h2>
          <button type="button" className="btn btn-ghost btn-sm" onClick={onClose}>
            ✕
          </button>
        </div>

        {error && (
          <div className="alert alert-error" role="alert" style={{ marginBottom: '1rem' }}>
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="form-stack">
          <div className="form-field">
            <label htmlFor="g-name" className="form-label">
              Gift name *
            </label>
            <input
              id="g-name"
              type="text"
              required
              className="form-input"
              placeholder="Philips Air Fryer XL"
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
            />
          </div>

          <div className="form-grid-2">
            <div className="form-field">
              <label htmlFor="g-cat" className="form-label">
                Category *
              </label>
              <select
                id="g-cat"
                className="form-input"
                value={form.category}
                onChange={(e) => setForm({ ...form, category: e.target.value })}
              >
                {GIFT_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>

            <div className="form-field">
              <label htmlFor="g-price" className="form-label">
                Estimated price (₹ INR)
              </label>
              <input
                id="g-price"
                type="number"
                min="0"
                step="0.01"
                className="form-input"
                placeholder="8999"
                value={form.estimatedPrice}
                onChange={(e) => setForm({ ...form, estimatedPrice: e.target.value })}
              />
            </div>
          </div>

          <div className="form-grid-2">
            <div className="form-field">
              <label htmlFor="g-priority" className="form-label">
                Priority
              </label>
              <select
                id="g-priority"
                className="form-input"
                value={form.priority}
                onChange={(e) => setForm({ ...form, priority: e.target.value })}
              >
                {GIFT_PRIORITIES.map((p) => (
                  <option key={p.value} value={p.value}>
                    {p.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="form-field">
              <label htmlFor="g-qty" className="form-label">
                Quantity (informational)
              </label>
              <input
                id="g-qty"
                type="number"
                min={1}
                max={1000}
                required
                className="form-input"
                value={form.quantity}
                onChange={(e) => setForm({ ...form, quantity: e.target.value })}
              />
            </div>
          </div>

          <div className="form-field">
            <label htmlFor="g-product" className="form-label">
              Product link URL (Amazon, Flipkart, brand store)
            </label>
            <input
              id="g-product"
              type="url"
              className="form-input"
              placeholder="https://www.amazon.in/dp/..."
              value={form.productUrl}
              onChange={(e) => setForm({ ...form, productUrl: e.target.value })}
            />
          </div>

          <div className="form-field">
            <label htmlFor="g-img" className="form-label">
              Product image URL (optional)
            </label>
            <input
              id="g-img"
              type="url"
              className="form-input"
              placeholder="https://images.example.com/product.jpg"
              value={form.imageUrl}
              onChange={(e) => setForm({ ...form, imageUrl: e.target.value })}
            />
          </div>

          <div className="form-field">
            <label htmlFor="g-desc" className="form-label">
              Notes / preferences (color, size, model)
            </label>
            <textarea
              id="g-desc"
              rows={2}
              className="form-input"
              placeholder="Black matte finish preferred"
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
            />
          </div>

          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.75rem' }}>
            <button type="button" className="btn btn-secondary" onClick={onClose}>
              Cancel
            </button>
            <button type="submit" disabled={submitting} className="btn btn-primary">
              {submitting ? 'Saving...' : isEdit ? 'Save Gift' : 'Add Gift'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
