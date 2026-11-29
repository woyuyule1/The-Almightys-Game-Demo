import type { ReactNode } from 'react';

export type GameTab = 'bonds' | 'story' | 'collection';

const TABS: { id: GameTab; label: string; icon: ReactNode }[] = [
  {
    id: 'bonds',
    label: '羁绊',
    icon: (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round">
        <circle cx="9" cy="8" r="3.1" />
        <path d="M3.8 19c0-2.9 2.3-5 5.2-5s5.2 2.1 5.2 5" />
        <circle cx="16.8" cy="9.2" r="2.3" />
        <path d="M14.6 18.8c.2-2.2 1.7-3.6 3.6-3.6 1.9 0 3.2 1.5 3.2 3.6" />
      </svg>
    ),
  },
  {
    id: 'story',
    label: '剧情',
    icon: (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
        <path d="M4 5.6A2.6 2.6 0 0 1 6.6 3H19v15.2H6.6A2.6 2.6 0 0 0 4 20.8z" />
        <path d="M4 18.2V5.6" />
        <path d="M8.4 7.4h6.6M8.4 10.6h6.6" />
      </svg>
    ),
  },
  {
    id: 'collection',
    label: '藏品',
    icon: (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
        <path d="M12 3.2 20 7.6v8.8L12 20.8 4 16.4V7.6z" />
        <path d="M4 7.6 12 12l8-4.4M12 12v8.8" />
      </svg>
    ),
  },
];

export function TabBar({
  active,
  onChange,
}: {
  active: GameTab;
  onChange: (tab: GameTab) => void;
}) {
  return (
    <nav className="tabbar" role="tablist">
      {TABS.map((tab) => (
        <button
          key={tab.id}
          role="tab"
          aria-selected={active === tab.id}
          className={`tab${active === tab.id ? ' active' : ''}`}
          onClick={() => onChange(tab.id)}
        >
          <span className="tab-icon">{tab.icon}</span>
          <span className="tab-label">{tab.label}</span>
        </button>
      ))}
    </nav>
  );
}
