import { GIFT_STATUS_META } from '../../constants/gifts.js';

export const StatusBadge = ({ status, isReservedByMe = false }) => {
  if (isReservedByMe && status === 'RESERVED') {
    return <span className="badge badge-info">Reserved by You</span>;
  }
  const meta = GIFT_STATUS_META[status] || {
    label: status,
    className: 'badge-neutral'
  };
  return <span className={`badge ${meta.className}`}>{meta.label}</span>;
};
