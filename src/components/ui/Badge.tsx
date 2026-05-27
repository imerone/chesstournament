import React from 'react';

interface BadgeProps {
    children: React.ReactNode;
    variant?: 'primary' | 'success' | 'warning' | 'error' | 'neutral' | 'brand';
    className?: string;
}

export const Badge: React.FC<BadgeProps> = ({
    children,
    variant = 'neutral',
    className = ''
}) => {
    const variantMap: Record<string, string> = {
        primary: 'bg-brand-red-subtle text-brand-red',
        success: 'bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400',
        warning: 'bg-yellow-100 text-yellow-700 dark:bg-yellow-900/30 dark:text-yellow-400',
        error: 'bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-400',
        neutral: 'bg-bg-tertiary text-secondary',
        brand: 'bg-brand-red text-white',
    };

    return (
        <span className={`badge ${variantMap[variant] || variantMap.neutral} ${className}`}>
            {children}
        </span>
    );
};
