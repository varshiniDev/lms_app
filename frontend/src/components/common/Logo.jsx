import { useState } from "react";
import { BRAND } from "../../config/brand";

// The Foundix logo has a white background, so it sits on a white rounded card: it reads well on the
// navy panels and on white pages alike.
export default function Logo({ className = "", height = 44 }) {
  const [broken, setBroken] = useState(false);
  return (
    <div className={`inline-flex items-center justify-center rounded-2xl bg-white px-2.5 py-2 ${className}`}>
      {broken
        ? <span className="font-display text-lg font-extrabold"><span className="text-brand-800">FOUN</span><span className="text-accent">DIX</span></span>
        : <img src={BRAND.logo} alt={`${BRAND.name} - ${BRAND.institute}`} style={{ height }} className="max-w-full object-contain" onError={() => setBroken(true)} />}
    </div>
  );
}
