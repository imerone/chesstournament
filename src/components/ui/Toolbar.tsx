import React from 'react';
import { Search, Filter } from 'lucide-react';

interface ToolbarProps {
    searchQuery: string;
    onSearchChange: (query: string) => void;
    searchPlaceholder?: string;
    filters?: React.ReactNode;
    actions?: React.ReactNode;
    className?: string;
    resultsCount?: number;
}

export const Toolbar: React.FC<ToolbarProps> = ({
    searchQuery,
    onSearchChange,
    searchPlaceholder = 'Search...',
    filters,
    actions,
    className = '',
    resultsCount,
}) => {
    return (
        <div className={`toolbar flex flex-col md:flex-row items-center justify-between gap-md mb-lg p-md bg-elevated rounded-xl border border-border-light ${className}`}>
            <div className="flex flex-1 items-center gap-md w-full">
                <div className="relative flex-1 max-w-md">
                    <Search size={18} className="absolute left-3 top-1/2 transform -translate-y-1/2 text-tertiary" />
                    <input
                        type="text"
                        className="form-input pl-10 h-10"
                        placeholder={searchPlaceholder}
                        value={searchQuery}
                        onChange={(e) => onSearchChange(e.target.value)}
                    />
                </div>

                {filters && (
                    <div className="flex items-center gap-sm">
                        <Filter size={16} className="text-tertiary" />
                        <div className="flex items-center gap-xs">
                            {filters}
                        </div>
                    </div>
                )}
            </div>

            <div className="flex items-center gap-md w-full md:w-auto justify-between md:justify-end">
                {resultsCount !== undefined && (
                    <span className="text-xs text-tertiary font-medium">
                        {resultsCount} Results
                    </span>
                )}

                {actions && (
                    <div className="flex items-center gap-sm">
                        {actions}
                    </div>
                )}
            </div>
        </div>
    );
};
