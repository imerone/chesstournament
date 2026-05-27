import React from 'react';

interface CardProps {
    children: React.ReactNode;
    className?: string;
    title?: React.ReactNode;
    subtitle?: React.ReactNode;
    headerAction?: React.ReactNode;
    noPadding?: boolean;
}

export const Card: React.FC<CardProps> = ({
    children,
    className = '',
    title,
    subtitle,
    headerAction,
    noPadding = false
}) => {
    return (
        <div className={`card ${className}`}>
            {(title || subtitle || headerAction) && (
                <div className="card-header border-b border-border-light pb-md mb-md flex justify-between items-start">
                    <div>
                        {title && <h3 className="card-title m-0">{title}</h3>}
                        {subtitle && <p className="text-sm text-tertiary mt-xs mb-0">{subtitle}</p>}
                    </div>
                    {headerAction && <div className="card-header-action">{headerAction}</div>}
                </div>
            )}
            <div className={noPadding ? '' : 'card-content'}>
                {children}
            </div>
        </div>
    );
};
