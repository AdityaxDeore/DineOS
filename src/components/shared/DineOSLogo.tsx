import React from 'react';
import Image from 'next/image';
import { cn } from '@/lib/utils';

interface DineOSLogoProps {
  /** 'full' shows the horizontal emblem + DineOS wordmark; 'mark' shows the square orbit-D emblem only */
  variant?: 'full' | 'mark';
  /** Rendered height in pixels (width scales proportionally) */
  height?: number;
  className?: string;
  priority?: boolean;
}

const FULL_RATIO = 800 / 184;

export function DineOSLogo({
  variant = 'full',
  height = 32,
  className,
  priority = true,
}: DineOSLogoProps) {
  if (variant === 'mark') {
    return (
      <Image
        src="/dineos-mark.png"
        alt="DineOS"
        width={height}
        height={height}
        priority={priority}
        className={cn('shrink-0 object-contain select-none', className)}
        style={{ width: height, height }}
      />
    );
  }

  const width = Math.round(height * FULL_RATIO);

  return (
    <Image
      src="/dineos-logo.png"
      alt="DineOS"
      width={width}
      height={height}
      priority={priority}
      className={cn('shrink-0 object-contain select-none', className)}
      style={{ width: 'auto', height }}
    />
  );
}
