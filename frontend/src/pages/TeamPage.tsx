import { useState } from 'react'
import { hasAnyRole, TEAM_ROLES } from '../auth/roles.ts'
import { useAuth } from '../auth/useAuth.ts'
import { Message } from '../components/Message.tsx'
import { NoAccess } from '../components/NoAccess.tsx'
import { ToggleButtonGroup } from '../components/ToggleButtonGroup.tsx'
import { groupByView, type TeamView } from './team/grouping.ts'
import { ReporteeList } from './team/ReporteeList.tsx'
import { useTeam } from './team/useTeam.ts'

const VIEWS: { value: TeamView; label: string; role: string }[] = [
  { value: 'warehouse', label: 'Warehouse', role: 'Warehouse Management' },
  { value: 'operations', label: 'Operations', role: 'Operations Management' },
]

const countLabel = (count: number) => `${count} ${count === 1 ? 'reportee' : 'reportees'}`

/** A manager's direct reports. The layout follows their role. */
export function TeamPage() {
  const { session } = useAuth()

  if (!hasAnyRole(session!.user, TEAM_ROLES)) return <NoAccess title="Team" />
  return <Team roles={session!.user.roles} />
}

/** Its own component so the team is only requested for users who can see it. */
function Team({ roles }: { roles: string[] }) {
  const { reportees, failed } = useTeam()
  const views = VIEWS.filter((view) => roles.includes(view.role))
  const [view, setView] = useState(views[0].value)

  // Only someone with both roles splits their reportees; otherwise their one view lists everyone.
  const hasBoth = views.length > 1
  const groups = reportees && hasBoth ? groupByView(reportees) : null
  const shown = groups ? groups[view] : reportees

  return (
    <>
      <div className="page-header page-header-split">
        <div>
          <h1 className="page-title">Team</h1>
          {shown && <div className="caption">{countLabel(shown.length)}</div>}
        </div>
        {groups && (
          <ToggleButtonGroup
            label="Team view"
            options={views.map(({ value, label }) => ({ value, label, count: groups[value].length }))}
            value={view}
            onChange={(next) => setView(next as TeamView)}
          />
        )}
      </div>
      {failed && <Message tone="alert">Could not load your team. Refresh the page to try again.</Message>}
      {shown && <ReporteeList key={view} view={view} reportees={shown} />}
    </>
  )
}
