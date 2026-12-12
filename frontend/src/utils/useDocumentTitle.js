import { useEffect } from 'react';

const DEFAULT_TITLE = 'WedWish — Collaborative Indian Wedding Gift Registry';

export const useDocumentTitle = (title) => {
  useEffect(() => {
    document.title = title ? `${title} — WedWish` : DEFAULT_TITLE;
    return () => {
      document.title = DEFAULT_TITLE;
    };
  }, [title]);
};
