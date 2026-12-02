import { useEffect, useState } from 'react';
import { Code2 } from 'lucide-react';

interface GameImageProps {
  src: string;
  alt: string;
  className?: string;
  fallbackTitle?: string;
}

export function GameImage({ src, alt, className = '', fallbackTitle }: GameImageProps) {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [src]);

  if (failed) {
    return (
      <div
        className={`flex flex-col items-center justify-center bg-gradient-to-br from-[#0F172A] via-[#131D3B] to-[#1E1B4B] text-slate-300 ${className}`}
        role="img"
        aria-label={alt}
      >
        <Code2 className="w-8 h-8 text-indigo-400 mb-2" />
        {fallbackTitle && (
          <span className="text-xs font-medium text-slate-400 px-3 text-center">
            {fallbackTitle}
          </span>
        )}
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={className}
    />
  );
}
