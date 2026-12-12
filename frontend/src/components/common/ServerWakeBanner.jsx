import { useEffect, useState } from 'react';
import { subscribeSlowServer } from '../../api/client.js';

export const ServerWakeBanner = () => {
  const [slow, setSlow] = useState(false);

  useEffect(() => subscribeSlowServer(setSlow), []);

  if (!slow) return null;

  return (
    <div className="wake-banner" role="status" aria-live="polite">
      Waking up server after inactivity — this can take up to 30 seconds on the first
      request. Thanks for your patience!
    </div>
  );
};
