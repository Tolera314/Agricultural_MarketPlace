'use client';

import { ReactNode } from 'react';
import { motion } from 'motion/react';

interface ButtonProps {
  children: ReactNode;
  variant?: 'primary' | 'secondary' | 'accent';
  className?: string;
  onClick?: () => void;
  icon?: ReactNode;
  groupHover?: boolean;
}

export default function Button({ 
  children, 
  variant = 'primary', 
  className = '', 
  onClick,
  icon,
  groupHover = false
}: ButtonProps) {
  const baseStyles = "px-8 py-4 rounded-xl font-semibold transition-all flex items-center justify-center gap-2 cursor-pointer";
  
  const variants = {
    primary: "bg-[#075C3B] text-white shadow-[0_4px_14px_0_rgba(7,92,59,0.28)] hover:shadow-[0_6px_20px_rgba(7,92,59,0.22)] hover:bg-[#05462D] dark:bg-[#10B981] dark:text-[#042117] dark:hover:bg-[#34D399]",
    secondary: "bg-white text-[#075C3B] border-2 border-[#075C3B]/20 hover:bg-[#FAF8F5] hover:border-[#075C3B] dark:bg-[#0D2118] dark:text-[#34D399] dark:border-[#1E4130]",
    accent: "bg-[#10B981] text-[#042117] shadow-lg shadow-[#10B981]/20 hover:bg-[#059669] hover:text-white"
  };

  return (
    <motion.button
      whileHover={{ scale: 1.02 }}
      whileTap={{ scale: 0.98 }}
      onClick={onClick}
      className={`${baseStyles} ${variants[variant]} ${className} ${groupHover ? 'group' : ''}`}
    >
      {children}
      {icon && (
        <span className={groupHover ? "group-hover:translate-x-1 transition-transform" : ""}>
          {icon}
        </span>
      )}
    </motion.button>
  );
}
