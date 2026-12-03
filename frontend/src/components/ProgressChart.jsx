import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import EmptyState from './EmptyState.jsx'


function ProgressChart({ title, unit, data, emptyMessage = 'Log a session to start this chart.' }) {
  return (
    <section className="progress-panel progress-chart">
      <h3>{title}</h3>
      {data.length ? <>
        <div className="chart-wrap">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={data} margin={{ top: 10, right: 12, bottom: 6, left: 0 }}>
              <CartesianGrid stroke="var(--border)" vertical={false} />
              <XAxis dataKey="date" stroke="var(--text-secondary)" tick={{ fontSize: 11 }}
                tickLine={false} axisLine={false} minTickGap={14} interval="preserveStartEnd" />
              <YAxis width={48} stroke="var(--text-secondary)" tick={{ fontSize: 11 }}
                tickLine={false} axisLine={false} tickCount={4} domain={['auto', 'auto']} />
              <Tooltip formatter={(value) => [Number(value).toLocaleString() + ' ' + unit, title]}
                contentStyle={{ background: 'var(--surface)', border: '1px solid var(--border-strong)', borderRadius: 10 }}
                labelStyle={{ color: 'var(--text-primary)' }} />
              <Line type="linear" dataKey="value" stroke="var(--accent)" strokeWidth={2.5} dot={{ r: 3.5 }} isAnimationActive={false} />
            </LineChart>
          </ResponsiveContainer>
        </div>
        {data.length === 1 && <p className="progress-note">One recorded session. More sessions will show the trend.</p>}
      </> : <EmptyState title="No chart data yet." message={emptyMessage} />}
    </section>
  )
}

export default ProgressChart
