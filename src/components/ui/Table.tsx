import React from 'react';

interface TableProps {
    columns: {
        key: string;
        label: React.ReactNode;
        width?: string;
        align?: 'left' | 'center' | 'right';
        render?: (value: any, row: any) => React.ReactNode;
    }[];
    data: any[];
    onRowClick?: (row: any) => void;
    className?: string;
    loading?: boolean;
    emptyState?: React.ReactNode;
}

export const Table: React.FC<TableProps> = ({
    columns,
    data,
    onRowClick,
    className = '',
    loading = false,
    emptyState,
}) => {
    return (
        <div className={`table-container ${className}`}>
            <table className="table">
                <thead>
                    <tr>
                        {columns.map((col) => (
                            <th
                                key={col.key}
                                style={{
                                    width: col.width,
                                    textAlign: col.align || 'left',
                                }}
                            >
                                {col.label}
                            </th>
                        ))}
                    </tr>
                </thead>
                <tbody>
                    {loading ? (
                        <tr>
                            <td colSpan={columns.length} className="text-center py-xl">
                                <div className="animate-pulse text-tertiary">Loading...</div>
                            </td>
                        </tr>
                    ) : data.length === 0 ? (
                        <tr>
                            <td colSpan={columns.length} className="text-center py-xl">
                                {emptyState || <div className="text-tertiary italic">No data available</div>}
                            </td>
                        </tr>
                    ) : (
                        data.map((row, idx) => (
                            <tr
                                key={row.id || idx}
                                onClick={() => onRowClick?.(row)}
                                className={onRowClick ? 'cursor-pointer hover:bg-bg-hover' : ''}
                            >
                                {columns.map((col) => (
                                    <td
                                        key={col.key}
                                        style={{ textAlign: col.align || 'left' }}
                                    >
                                        {col.render ? col.render(row[col.key], row) : row[col.key]}
                                    </td>
                                ))}
                            </tr>
                        ))
                    )}
                </tbody>
            </table>
        </div>
    );
};
