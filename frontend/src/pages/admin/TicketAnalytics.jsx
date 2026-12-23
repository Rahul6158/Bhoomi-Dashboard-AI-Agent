import { useCallback, useEffect, useState } from 'react';
import {
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
  Tooltip,
  Legend,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  LineChart,
  Line,
  AreaChart,
  Area,
} from 'recharts';
import { api } from '../../services/api';
import { useToast } from '../../context/ToastContext';
import { DateRangeFilter } from '../../components/common/DateRangeFilter';
import { ChartCard } from '../../components/charts/ChartCard';

const PALETTE = ['#3b82f6', '#10b981', '#f59e0b', '#ef4444', '#6366f1', '#0ea5e9', '#14b8a6', '#f97316'];

export function TicketAnalytics() {
  const toast = useToast();
  const [dateRange, setDateRange] = useState({ startDate: '', endDate: '' });
  const [charts, setCharts] = useState(null);
  const [loading, setLoading] = useState(true);

  const loadCharts = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.getChartData(dateRange);
      setCharts(res);
    } catch (err) {
      toast.error(err.message || 'Failed to load analytics charts.');
    } finally {
      setLoading(false);
    }
  }, [dateRange, toast]);

  useEffect(() => {
    loadCharts();
  }, [loadCharts]);

  const statusDist = (charts?.statusDistribution || []).filter((d) => d.value > 0);
  const dailyVol = charts?.dailyVolume || [];
  const monthlyTrends = charts?.monthlyTrends || [];
  const empPerf = charts?.employeePerformance || [];
  const permitDist = charts?.permitTypeDistribution || [];
  const reasonDist = charts?.supportReasonDistribution || [];
  const resubAnalytics = (charts?.resubmissionAnalytics || []).filter((d) => d.value > 0);
  const assignedWorkload = charts?.assignedWorkload || [];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-bold text-slate-900">Ticket Analytics (10-Chart Suite)</h2>
          <p className="text-xs text-slate-500">All charts dynamically calculated from Scrutiny_Records</p>
        </div>
        <DateRangeFilter
          startDate={dateRange.startDate}
          endDate={dateRange.endDate}
          onChange={setDateRange}
          onReset={() => setDateRange({ startDate: '', endDate: '' })}
        />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* 1. Ticket Status Distribution */}
        <ChartCard title="1. Ticket Status Distribution" loading={loading} isEmpty={statusDist.length === 0}>
          <ResponsiveContainer width="100%" height="100%">
            <PieChart>
              <Pie data={statusDist} dataKey="value" nameKey="name" innerRadius={55} outerRadius={85} paddingAngle={3}>
                {statusDist.map((entry, idx) => (
                  <Cell key={entry.name} fill={PALETTE[idx % PALETTE.length]} />
                ))}
              </Pie>
              <Tooltip />
              <Legend />
            </PieChart>
          </ResponsiveContainer>
        </ChartCard>

        {/* 2. Daily Ticket Volume */}
        <ChartCard title="2. Daily Ticket Volume (Received vs Resolved)" loading={loading} isEmpty={dailyVol.length === 0}>
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={dailyVol}>
              <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
              <XAxis dataKey="date" tick={{ fontSize: 11 }} />
              <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
              <Tooltip />
              <Legend />
              <Bar dataKey="received" name="Received" fill="#3b82f6" radius={[4, 4, 0, 0]} />
              <Bar dataKey="resolved" name="Resolved" fill="#10b981" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </ChartCard>

        {/* 3. Monthly Ticket Trends */}
        <ChartCard title="3. Monthly Ticket Trends" loading={loading} isEmpty={monthlyTrends.length === 0}>
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={monthlyTrends}>
              <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
              <XAxis dataKey="month" tick={{ fontSize: 11 }} />
              <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
              <Tooltip />
              <Legend />
              <Area type="monotone" dataKey="received" name="Received" stroke="#3b82f6" fill="#bfdbfe" />
              <Area type="monotone" dataKey="resolved" name="Resolved" stroke="#10b981" fill="#a7f3d0" />
            </AreaChart>
          </ResponsiveContainer>
        </ChartCard>

        {/* 4. Employee Performance (Supported By) */}
        <ChartCard title="4. Support Employee Performance (Supported By)" loading={loading} isEmpty={empPerf.length === 0}>
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={empPerf}>
              <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
              <XAxis dataKey="name" tick={{ fontSize: 11 }} />
              <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
              <Tooltip />
              <Legend />
              <Bar dataKey="handled" name="Handled" fill="#3b82f6" />
              <Bar dataKey="resolved" name="Resolved" fill="#10b981" />
              <Bar dataKey="pending" name="Pending" fill="#f59e0b" />
            </BarChart>
          </ResponsiveContainer>
        </ChartCard>

        {/* 5. Average Resolution Time */}
        <ChartCard title="5. Average Resolution Time (Hours)" loading={loading} isEmpty={dailyVol.length === 0}>
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={dailyVol}>
              <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
              <XAxis dataKey="date" tick={{ fontSize: 11 }} />
              <YAxis tick={{ fontSize: 11 }} unit="h" />
              <Tooltip />
              <Legend />
              <Line type="monotone" dataKey="avgResolutionHours" name="Avg Hours" stroke="#6366f1" strokeWidth={2} />
            </LineChart>
          </ResponsiveContainer>
        </ChartCard>

        {/* 6. SLA Achievement Trends */}
        <ChartCard title="6. SLA Achievement Trends (%)" loading={loading} isEmpty={monthlyTrends.length === 0}>
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={monthlyTrends}>
              <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
              <XAxis dataKey="month" tick={{ fontSize: 11 }} />
              <YAxis domain={[0, 100]} tick={{ fontSize: 11 }} unit="%" />
              <Tooltip />
              <Legend />
              <Line type="monotone" dataKey="slaAchievementPct" name="SLA %" stroke="#10b981" strokeWidth={2.5} />
            </LineChart>
          </ResponsiveContainer>
        </ChartCard>

        {/* 7. Permit Type Distribution */}
        <ChartCard title="7. Permit Type Distribution" loading={loading} isEmpty={permitDist.length === 0}>
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={permitDist} layout="vertical">
              <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
              <XAxis type="number" allowDecimals={false} tick={{ fontSize: 11 }} />
              <YAxis type="category" dataKey="name" width={130} tick={{ fontSize: 11 }} />
              <Tooltip />
              <Bar dataKey="value" name="Tickets" fill="#3b82f6" radius={[0, 4, 4, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </ChartCard>

        {/* 8. Scrutiny Support Reason Distribution */}
        <ChartCard title="8. Scrutiny Support Reason Distribution" loading={loading} isEmpty={reasonDist.length === 0}>
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={reasonDist} layout="vertical">
              <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
              <XAxis type="number" allowDecimals={false} tick={{ fontSize: 11 }} />
              <YAxis type="category" dataKey="name" width={150} tick={{ fontSize: 11 }} />
              <Tooltip />
              <Bar dataKey="value" name="Tickets" fill="#0ea5e9" radius={[0, 4, 4, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </ChartCard>

        {/* 9. File Resubmission Analytics */}
        <ChartCard title="9. File Resubmission Analytics" loading={loading} isEmpty={resubAnalytics.length === 0}>
          <ResponsiveContainer width="100%" height="100%">
            <PieChart>
              <Pie data={resubAnalytics} dataKey="value" nameKey="name" outerRadius={85}>
                {resubAnalytics.map((entry, idx) => (
                  <Cell key={entry.name} fill={PALETTE[idx % PALETTE.length]} />
                ))}
              </Pie>
              <Tooltip />
              <Legend />
            </PieChart>
          </ResponsiveContainer>
        </ChartCard>

        {/* 10. Assigned Employee Workload (Assigned To) */}
        <ChartCard title="10. Assigned Employee Workload (Assigned To)" loading={loading} isEmpty={assignedWorkload.length === 0}>
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={assignedWorkload}>
              <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
              <XAxis dataKey="name" tick={{ fontSize: 11 }} />
              <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
              <Tooltip />
              <Legend />
              <Bar dataKey="resolved" name="Resolved" stackId="a" fill="#10b981" />
              <Bar dataKey="pending" name="Active / Pending" stackId="a" fill="#f59e0b" />
            </BarChart>
          </ResponsiveContainer>
        </ChartCard>
      </div>
    </div>
  );
}
