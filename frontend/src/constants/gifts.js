export const GIFT_CATEGORIES = [
  'Electronics',
  'Kitchen appliances',
  'Home furniture',
  'Home decoration',
  'Kitchenware',
  'Travel',
  'Experiences',
  'Personal accessories',
  'Other'
];

export const GIFT_PRIORITIES = [
  { value: 'HIGH', label: 'High Priority' },
  { value: 'MEDIUM', label: 'Medium Priority' },
  { value: 'LOW', label: 'Low Priority' }
];

export const GIFT_STATUS_META = {
  AVAILABLE: { label: 'Available', className: 'badge-success' },
  RESERVED: { label: 'Reserved', className: 'badge-warning' },
  PURCHASED: { label: 'Purchased', className: 'badge-info' },
  RECEIVED: { label: 'Received', className: 'badge-neutral' }
};
