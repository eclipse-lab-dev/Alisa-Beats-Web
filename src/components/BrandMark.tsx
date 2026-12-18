import React from 'react';

interface BrandMarkProps {
  size?: number;
  className?: string;
}

export const BrandMark: React.FC<BrandMarkProps> = ({ size = 36, className = '' }) => {
  return (
    <img
      src="./icon.png?v=2"
      alt="Alisa Beats"
      width={size}
      height={size}
      style={{ width: size, height: size }}
      className={`shrink-0 object-cover rounded-[24%] border border-[rgba(244,180,224,0.38)] shadow-[0_0_24px_rgba(249,168,212,0.28)] bg-[#131126] ${className}`}
    />
  );
};
