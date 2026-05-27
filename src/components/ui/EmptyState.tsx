import React from 'react';

interface EmptyStateProps {
    icon?: React.ReactNode;
    title: string;
    description?: string;
    action?: React.ReactNode;
    className?: string;
}

export const EmptyState: React.FC<EmptyStateProps> = ({
    icon,
    title,
    description,
    action,
    className = '',
}) => {
    return (
        <div className={`empty-state flex flex-col items-center justify-center p-xl ${className}`}>
            {icon && <div className="empty-state-icon mb-lg text-tertiary opacity-40">{icon}</div>}
            <h3 className="text-lg font-bold text-primary mb-sm">{title}</h3>
            {description && <p className="text-sm text-tertiary text-center max-w-sm mb-lg">{description}</p>}
            {action && <div className="empty-state-action">{action}</div>}
        </div>
    );
};
