import { useState, useEffect, useCallback, useRef } from 'react'
import { useNavigate } from 'react-router-dom'
import { Search, Trophy, Users, X } from 'lucide-react'
import { useWorkspaceStore } from '../../stores/workspaceStore'
import { useTranslation } from '../../i18n'

interface CommandItem {
    id: string
    label: string
    sublabel?: string
    icon: React.ElementType
    action: () => void
    category: string
}

export default function CommandPalette({
    open,
    onClose,
}: {
    open: boolean
    onClose: () => void
}) {
    const [query, setQuery] = useState('')
    const inputRef = useRef<HTMLInputElement>(null)
    const navigate = useNavigate()
    const { t } = useTranslation()

    const workspaces = useWorkspaceStore((s) => s.workspaces)
    const globalTeams = useWorkspaceStore((s) => s.globalTeams)
    const enterWorkspace = useWorkspaceStore((s) => s.enterWorkspace)

    // Focus input on open
    useEffect(() => {
        if (open) {
            setQuery('')
            setTimeout(() => inputRef.current?.focus(), 50)
        }
    }, [open])

    // Close on Escape
    useEffect(() => {
        if (!open) return
        const handler = (e: KeyboardEvent) => {
            if (e.key === 'Escape') onClose()
        }
        window.addEventListener('keydown', handler)
        return () => window.removeEventListener('keydown', handler)
    }, [open, onClose])

    // Build items
    const items: CommandItem[] = []

    // Navigation
    items.push(
        { id: 'nav-home', label: t.nav.home, icon: Trophy, action: () => navigate('/'), category: 'Navigation' },
        { id: 'nav-tournaments', label: t.nav.tournaments, icon: Trophy, action: () => navigate('/tournaments'), category: 'Navigation' },
        { id: 'nav-teams', label: t.nav.teams, icon: Users, action: () => navigate('/teams'), category: 'Navigation' },
        { id: 'nav-players', label: t.nav.players, icon: Users, action: () => navigate('/players'), category: 'Navigation' },
    )

    // Tournaments
    for (const ws of workspaces) {
        const format = ws.tournament.format || 'round_robin'
        const formatLabel = format === 'round_robin' ? 'RR' : format === 'swiss' ? 'Swiss' : format === 'knockout' ? 'KO' : 'Custom'
        items.push({
            id: `tournament-${ws.tournament.id}`,
            label: ws.tournament.name,
            sublabel: `${formatLabel} • ${ws.tournament.date}`,
            icon: Trophy,
            action: () => { enterWorkspace(ws.tournament.id); navigate('/tournament/dashboard') },
            category: 'Tournaments',
        })
    }

    // Teams
    for (const team of globalTeams) {
        items.push({
            id: `team-${team.id}`,
            label: team.name,
            sublabel: team.code,
            icon: Users,
            action: () => navigate('/teams'),
            category: 'Teams',
        })
    }

    // Filter
    const lowerQuery = query.toLowerCase()
    const filtered = query
        ? items.filter(
            (item) =>
                item.label.toLowerCase().includes(lowerQuery) ||
                (item.sublabel?.toLowerCase().includes(lowerQuery) ?? false)
        )
        : items

    // Group by category
    const grouped = filtered.reduce<Record<string, CommandItem[]>>((acc, item) => {
        if (!acc[item.category]) acc[item.category] = []
        acc[item.category].push(item)
        return acc
    }, {})

    const handleSelect = useCallback(
        (item: CommandItem) => {
            item.action()
            onClose()
        },
        [onClose]
    )

    if (!open) return null

    return (
        <div
            className="command-palette-overlay"
            onClick={onClose}
            style={{
                position: 'fixed',
                inset: 0,
                zIndex: 9999,
                background: 'rgba(0,0,0,0.5)',
                display: 'flex',
                alignItems: 'flex-start',
                justifyContent: 'center',
                paddingTop: '15vh',
                backdropFilter: 'blur(4px)',
            }}
        >
            <div
                className="command-palette"
                onClick={(e) => e.stopPropagation()}
                style={{
                    width: 'min(560px, calc(100vw - 24px))',
                    maxHeight: '420px',
                    background: 'var(--bg-surface)',
                    borderRadius: '16px',
                    border: '1px solid var(--border-subtle)',
                    boxShadow: '0 24px 48px rgba(0,0,0,0.2)',
                    overflow: 'hidden',
                    display: 'flex',
                    flexDirection: 'column',
                }}
            >
                {/* Search input */}
                <div
                    style={{
                        display: 'flex',
                        alignItems: 'center',
                        padding: '14px 16px',
                        borderBottom: '1px solid var(--border-subtle)',
                        gap: '10px',
                    }}
                >
                    <Search size={20} style={{ color: 'var(--text-tertiary)', flexShrink: 0 }} />
                    <input
                        ref={inputRef}
                        value={query}
                        onChange={(e) => setQuery(e.target.value)}
                        placeholder="Search tournaments, teams, actions…"
                        style={{
                            flex: 1,
                            border: 'none',
                            outline: 'none',
                            background: 'transparent',
                            fontSize: '16px',
                            color: 'var(--text-primary)',
                        }}
                        onKeyDown={(e) => {
                            if (e.key === 'Enter' && filtered.length > 0) {
                                handleSelect(filtered[0])
                            }
                        }}
                    />
                    <button
                        onClick={onClose}
                        style={{
                            padding: '4px',
                            border: 'none',
                            background: 'none',
                            cursor: 'pointer',
                            color: 'var(--text-tertiary)',
                            display: 'flex',
                            alignItems: 'center',
                        }}
                    >
                        <X size={16} />
                    </button>
                </div>

                {/* Results */}
                <div style={{ overflow: 'auto', padding: '8px' }}>
                    {filtered.length === 0 ? (
                        <div
                            style={{
                                padding: '32px',
                                textAlign: 'center',
                                color: 'var(--text-tertiary)',
                                fontSize: '14px',
                            }}
                        >
                            No results found
                        </div>
                    ) : (
                        Object.entries(grouped).map(([category, categoryItems]) => (
                            <div key={category} style={{ marginBottom: '8px' }}>
                                <div
                                    style={{
                                        fontSize: '11px',
                                        fontWeight: 600,
                                        textTransform: 'uppercase',
                                        color: 'var(--text-tertiary)',
                                        padding: '6px 12px',
                                        letterSpacing: '0.05em',
                                    }}
                                >
                                    {category}
                                </div>
                                {categoryItems.map((item) => (
                                    <button
                                        key={item.id}
                                        onClick={() => handleSelect(item)}
                                        style={{
                                            display: 'flex',
                                            alignItems: 'center',
                                            gap: '10px',
                                            width: '100%',
                                            padding: '10px 12px',
                                            border: 'none',
                                            background: 'transparent',
                                            borderRadius: '8px',
                                            cursor: 'pointer',
                                            color: 'var(--text-primary)',
                                            fontSize: '14px',
                                            textAlign: 'left',
                                            transition: 'background 0.15s',
                                        }}
                                        onMouseEnter={(e) => (e.currentTarget.style.background = 'var(--bg-elevated)')}
                                        onMouseLeave={(e) => (e.currentTarget.style.background = 'transparent')}
                                    >
                                        <item.icon size={18} />
                                        <div style={{ flex: 1 }}>
                                            <div style={{ fontWeight: 500 }}>{item.label}</div>
                                            {item.sublabel && (
                                                <div style={{ fontSize: '12px', color: 'var(--text-tertiary)' }}>
                                                    {item.sublabel}
                                                </div>
                                            )}
                                        </div>
                                    </button>
                                ))}
                            </div>
                        ))
                    )}
                </div>

                {/* Footer hint */}
                <div
                    style={{
                        padding: '8px 16px',
                        borderTop: '1px solid var(--border-subtle)',
                        fontSize: '11px',
                        color: 'var(--text-tertiary)',
                        display: 'flex',
                        gap: '12px',
                    }}
                >
                    <span>↵ Select</span>
                    <span>Esc Close</span>
                </div>
            </div>
        </div>
    )
}
