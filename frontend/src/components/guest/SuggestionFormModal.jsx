import { useState } from 'react';
import { GIFT_CATEGORIES } from '../../constants/gifts.js';

export const SuggestionFormModal = ({ onClose, onSubmit }) => {
  const [form, setForm] = useState({
    giftName: '',
    category: 'Other',
    estimatedPrice: '',
    productUrl: '',
    imageUrl: '',
    description: ''
  });
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);

    try {
      await onSubmit({
        giftName: form.giftName,
        category: form.category,
        estimatedPrice: form.estimatedPrice === '' ? undefined : Number(form.estimatedPrice),
        productUrl: form.productUrl.trim() || undefined,
        imageUrl: form.imageUrl.trim() || undefined,
        description: form.description.trim() || undefined
      });
    } catch (err) {
      setError(err.message || 'Unable to submit suggestion.');
      setSubmitting(false);
    }
  };

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true">
      <div className="card modal-card">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.75rem' }}>
          <h2 style={{ margin: 0, fontSize: '1.25rem', fontFamily: 'var(--font-serif)' }}>
            Suggest a Gift
          </h2>
          <button type="button" className="btn btn-ghost btn-sm" onClick={onClose}>
            ✕
          </button>
        </div>

        <p style={{ margin: '0 0 1rem', fontSize: '0.88rem', color: 'var(--text-secondary)' }}>
          Have a thoughtful gift idea not listed yet? Send it to the couple for review. Once
          approved, it will appear on the wishlist.
        </p>

        {error && (
          <div className="alert alert-error" role="alert" style={{ marginBottom: '1rem' }}>
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="form-stack">
          <div className="form-field">
            <label htmlFor="sug-name" className="form-label">
              Gift name *
            </label>
            <input
              id="sug-name"
              type="text"
              required
              className="form-input"
              placeholder="Copper Hammered Dinner Set"
              value={form.giftName}
              onChange={(e) => setForm({ ...form, giftName: e.target.value })}
            />
          </div>

          <div className="form-grid-2">
            <div className="form-field">
              <label htmlFor="sug-cat" className="form-label">
                Category
              </label>
              <select
                id="sug-cat"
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
              <label htmlFor="sug-price" className="form-label">
                Estimated price (₹ INR)
              </label>
              <input
                id="sug-price"
                type="number"
                min="0"
                step="0.01"
                className="form-input"
                placeholder="4500"
                value={form.estimatedPrice}
                onChange={(e) => setForm({ ...form, estimatedPrice: e.target.value })}
              />
            </div>
          </div>

          <div className="form-field">
            <label htmlFor="sug-url" className="form-label">
              Product link URL (optional)
            </label>
            <input
              id="sug-url"
              type="url"
              className="form-input"
              placeholder="https://www.amazon.in/dp/..."
              value={form.productUrl}
              onChange={(e) => setForm({ ...form, productUrl: e.target.value })}
            />
          </div>

          <div className="form-field">
            <label htmlFor="sug-img" className="form-label">
              Image URL (optional)
            </label>
            <input
              id="sug-img"
              type="url"
              className="form-input"
              placeholder="https://images.example.com/item.jpg"
              value={form.imageUrl}
              onChange={(e) => setForm({ ...form, imageUrl: e.target.value })}
            />
          </div>

          <div className="form-field">
            <label htmlFor="sug-desc" className="form-label">
              Why this gift / notes (optional)
            </label>
            <textarea
              id="sug-desc"
              rows={2}
              className="form-input"
              placeholder="Thought this would match your dining table!"
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
            />
          </div>

          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.75rem' }}>
            <button type="button" className="btn btn-secondary" onClick={onClose}>
              Cancel
            </button>
            <button type="submit" disabled={submitting} className="btn btn-primary">
              {submitting ? 'Submitting...' : 'Submit Suggestion'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
