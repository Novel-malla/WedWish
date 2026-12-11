/**
 * India-first formatting utilities (INR ₹, IST DD/MM/YYYY, +91 phone, WhatsApp links)
 */

export const formatINR = (amount, currency = 'INR') => {
  if (amount === null || amount === undefined || amount === '') return '—';
  const numeric = Number(amount);
  if (Number.isNaN(numeric)) return '—';

  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency,
    maximumFractionDigits: numeric % 1 === 0 ? 0 : 2
  }).format(numeric);
};

export const formatDateIST = (isoDateOrTimestamp) => {
  if (!isoDateOrTimestamp) return '—';
  const date = new Date(isoDateOrTimestamp);
  if (Number.isNaN(date.getTime())) return '—';

  return new Intl.DateTimeFormat('en-IN', {
    timeZone: 'Asia/Kolkata',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric'
  }).format(date);
};

export const buildWhatsAppShareUrl = ({ weddingName, invitationUrl }) => {
  const text = `You're invited to ${weddingName}! View our wedding gift registry & reserve a gift here: ${invitationUrl}`;
  return `https://wa.me/?text=${encodeURIComponent(text)}`;
};
