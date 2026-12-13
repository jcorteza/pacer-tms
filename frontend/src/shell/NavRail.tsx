import { NavLink } from 'react-router'
import { Icon } from '../components/Icon.tsx'
import type { NavItem } from '../nav.ts'
import { useAlerts } from './useAlerts.ts'
import { useNavExpanded } from './useNavExpanded.ts'

/**
 * The primary navigation. Collapsed it shows icons only; expanded it adds each page name.
 * Every link keeps its name either way, so a collapsed rail (and the narrow-screen strip) stays usable.
 */
export function NavRail({ items }: { items: NavItem[] }) {
  const [expanded, toggle] = useNavExpanded()
  const { alerts } = useAlerts()

  return (
    <nav className={expanded ? 'rail rail-expanded' : 'rail'} aria-label="Primary">
      <button
        className="rail-toggle"
        type="button"
        aria-expanded={expanded}
        aria-label={expanded ? 'Collapse navigation' : 'Expand navigation'}
        onClick={toggle}
      >
        <Icon name={expanded ? 'collapse' : 'expand'} />
        {expanded && <span>Collapse</span>}
      </button>
      <div className="rail-sep" role="presentation" />
      {items.map(({ path, label, icon, alert }) => {
        // A dot, not a number; its meaning is in the link's name as well as the dot.
        const needsAttention = alert !== undefined && (alerts[alert] ?? 0) > 0
        const name = needsAttention ? `${label}, needs attention` : label
        return (
          <NavLink key={path} to={path} className="nav-item" aria-label={name} title={expanded ? undefined : name}>
            <span className="nav-icon">
              <Icon name={icon} />
              {needsAttention && <span className="nav-dot" aria-hidden="true" />}
            </span>
            {expanded && <span className="nav-label">{label}</span>}
          </NavLink>
        )
      })}
    </nav>
  )
}
