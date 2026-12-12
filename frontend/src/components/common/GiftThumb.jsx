import { useState } from 'react';

export const GiftThumb = ({ imageUrl, name, category }) => {
  const [imgFailed, setImgFailed] = useState(false);

  if (imageUrl && !imgFailed) {
    return (
      <img
        src={imageUrl}
        alt={name}
        className="gift-thumb"
        loading="lazy"
        onError={() => setImgFailed(true)}
      />
    );
  }

  return (
    <div className="gift-thumb-placeholder" aria-hidden="true">
      <span className="gift-thumb-label">{category || 'Gift'}</span>
    </div>
  );
};
