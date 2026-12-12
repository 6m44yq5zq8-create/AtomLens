import React from 'react';

interface LiquidGlassCardProps extends React.HTMLAttributes<HTMLDivElement> {
  variant?: 'default' | 'elevated' | 'subtle';
  children: React.ReactNode;
}

export const LiquidGlassCard: React.FC<LiquidGlassCardProps> = ({
  variant = 'default',
  className = '',
  children,
  ...rest
}) => {
  const variantClass =
    variant === 'elevated'
      ? 'liquid-glass liquid-glass--elevated'
      : variant === 'subtle'
      ? 'liquid-glass liquid-glass--subtle'
      : 'liquid-glass';

  return (
    <div className={`${variantClass} ${className}`.trim()} {...rest}>
      {children}
    </div>
  );
};
