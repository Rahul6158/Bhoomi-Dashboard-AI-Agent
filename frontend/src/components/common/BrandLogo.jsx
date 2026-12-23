import { useState } from 'react';
import { ShieldCheck } from 'lucide-react';

const APP_LOGO_URL =
  'https://upload.wikimedia.org/wikipedia/commons/f/f4/Emblem_of_Andhra_Pradesh.png';

const SIZE_CLASSES = {
  sm: {
    wrapper: 'h-10 w-10 rounded-xl p-1',
    icon: 'h-5 w-5',
  },
  lg: {
    wrapper: 'h-16 w-16 rounded-2xl p-1.5',
    icon: 'h-7 w-7',
  },
};

export function BrandLogo({ size = 'sm', className = '' }) {
  const [imgFailed, setImgFailed] = useState(false);
  const styles = SIZE_CLASSES[size] || SIZE_CLASSES.sm;

  if (imgFailed) {
    return (
      <div
        className={`${styles.wrapper} bg-[#141414] text-[#FAF7F2] flex items-center justify-center shadow-xs shrink-0 ${className}`}
      >
        <ShieldCheck className={styles.icon} />
      </div>
    );
  }

  return (
    <div
      className={`${styles.wrapper} bg-[#FFFDF9] border border-[#E7E0D3] ring-1 ring-[#141414]/5 flex items-center justify-center shadow-xs shrink-0 overflow-hidden ${className}`}
    >
      <img
        src={APP_LOGO_URL}
        alt="Emblem of Andhra Pradesh"
        loading="eager"
        decoding="async"
        onError={() => setImgFailed(true)}
        className="h-full w-full object-contain select-none"
      />
    </div>
  );
}
