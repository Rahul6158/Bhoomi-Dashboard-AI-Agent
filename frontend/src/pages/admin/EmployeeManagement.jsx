import { useCallback, useEffect, useState } from 'react';
import { UserPlus, Database, Plus, CheckCircle2 } from 'lucide-react';
import { api } from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';

export function EmployeeManagement() {
  const { refreshDropdowns } = useAuth();
  const toast = useToast();

  const [employees, setEmployees] = useState([]);
  const [dropdownAll, setDropdownAll] = useState({});
  const [loading, setLoading] = useState(true);

  const [empForm, setEmpForm] = useState({
    employeeId: '',
    name: '',
    email: '',
    role: 'TEAM',
    department: 'Scrutiny Support',
    status: 'Active',
  });
  const [savingEmp, setSavingEmp] = useState(false);

  const [ddForm, setDdForm] = useState({
    category: 'Permit Type',
    value: '',
    sortOrder: 10,
    active: true,
  });
  const [savingDd, setSavingDd] = useState(false);
  const [initRunning, setInitRunning] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [empRes, ddRes] = await Promise.all([api.getEmployees(), api.getDropdownOptions()]);
      setEmployees(empRes || []);
      setDropdownAll(ddRes?.allItems || {});
    } catch (err) {
      toast.error(err.message || 'Failed to load management data.');
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleSaveEmployee = async (e) => {
    e.preventDefault();
    if (!empForm.name.trim() || !empForm.email.trim()) {
      toast.error('Name and Email are required.');
      return;
    }
    setSavingEmp(true);
    try {
      await api.saveEmployee(empForm);
      toast.success(`Saved employee ${empForm.name}.`);
      setEmpForm({ employeeId: '', name: '', email: '', role: 'TEAM', department: 'Scrutiny Support', status: 'Active' });
      await loadData();
      await refreshDropdowns();
    } catch (err) {
      toast.error(err.message || 'Failed to save employee.');
    } finally {
      setSavingEmp(false);
    }
  };

  const handleSaveDropdown = async (e) => {
    e.preventDefault();
    if (!ddForm.value.trim()) {
      toast.error('Option value is required.');
      return;
    }
    setSavingDd(true);
    try {
      await api.saveDropdownOption(ddForm);
      toast.success(`Saved "${ddForm.value}" under ${ddForm.category}.`);
      setDdForm({ ...ddForm, value: '' });
      await loadData();
      await refreshDropdowns();
    } catch (err) {
      toast.error(err.message || 'Failed to save dropdown option.');
    } finally {
      setSavingDd(false);
    }
  };

  const handleInitDb = async () => {
    setInitRunning(true);
    try {
      const res = await api.initializeDatabase();
      toast.success(`Spreadsheet verified (${res.spreadsheetName}). Missing columns/sheets initialized safely.`);
    } catch (err) {
      toast.error(err.message || 'Database initialization check failed.');
    } finally {
      setInitRunning(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-bold text-slate-900">Employee & Master Configuration</h2>
          <p className="text-xs text-slate-500">Manage authorized Google accounts, roles, and Dropdown_Master values.</p>
        </div>
        <button
          type="button"
          onClick={handleInitDb}
          disabled={initRunning}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
        >
          <Database className="h-4 w-4 text-blue-600" />
          {initRunning ? 'Inspecting Spreadsheet...' : 'Verify / Initialize Sheets'}
        </button>
      </div>

      {/* Add/Edit Employee */}
      <div className="bg-white rounded-xl border border-slate-200 p-6 shadow-xs">
        <h3 className="text-sm font-bold text-slate-900 mb-4 flex items-center gap-2">
          <UserPlus className="h-4 w-4 text-blue-600" />
          Add or Update Employee
        </h3>
        <form onSubmit={handleSaveEmployee} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          <input
            type="text"
            placeholder="Full Name *"
            value={empForm.name}
            onChange={(e) => setEmpForm({ ...empForm, name: e.target.value })}
            className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
          <input
            type="email"
            placeholder="Google Email *"
            value={empForm.email}
            onChange={(e) => setEmpForm({ ...empForm, email: e.target.value })}
            className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
          <select
            value={empForm.role}
            onChange={(e) => setEmpForm({ ...empForm, role: e.target.value })}
            className="rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white"
          >
            <option value="TEAM">TEAM</option>
            <option value="ADMIN">ADMIN</option>
          </select>
          <select
            value={empForm.status}
            onChange={(e) => setEmpForm({ ...empForm, status: e.target.value })}
            className="rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white"
          >
            <option value="Active">Active</option>
            <option value="Inactive">Inactive</option>
          </select>
          <button
            type="submit"
            disabled={savingEmp}
            className="rounded-lg bg-blue-600 text-white text-sm font-semibold px-4 py-2 hover:bg-blue-700 disabled:opacity-50"
          >
            {savingEmp ? 'Saving...' : 'Save Employee'}
          </button>
        </form>

        <div className="mt-5 overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50 text-xs uppercase text-slate-500 border-b border-slate-200">
              <tr>
                <th className="px-4 py-2.5 font-semibold">ID</th>
                <th className="px-4 py-2.5 font-semibold">Name</th>
                <th className="px-4 py-2.5 font-semibold">Email</th>
                <th className="px-4 py-2.5 font-semibold">Role</th>
                <th className="px-4 py-2.5 font-semibold">Status</th>
                <th className="px-4 py-2.5 font-semibold text-right">Edit</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {loading ? (
                <tr><td colSpan={6} className="p-4 text-xs text-slate-500">Loading employees...</td></tr>
              ) : employees.map((e) => (
                <tr key={e.email} className="hover:bg-slate-50">
                  <td className="px-4 py-2.5 font-mono text-xs">{e.employeeId}</td>
                  <td className="px-4 py-2.5 font-medium text-slate-900">{e.name}</td>
                  <td className="px-4 py-2.5 text-slate-600">{e.email}</td>
                  <td className="px-4 py-2.5">
                    <span className={`px-2 py-0.5 rounded text-xs font-semibold ${e.role === 'ADMIN' ? 'bg-blue-50 text-blue-700' : 'bg-slate-100 text-slate-700'}`}>
                      {e.role}
                    </span>
                  </td>
                  <td className="px-4 py-2.5">
                    <span className={`inline-flex items-center gap-1 text-xs font-medium ${e.status === 'Active' ? 'text-emerald-700' : 'text-red-600'}`}>
                      <CheckCircle2 className="h-3.5 w-3.5" /> {e.status}
                    </span>
                  </td>
                  <td className="px-4 py-2.5 text-right">
                    <button
                      type="button"
                      onClick={() => setEmpForm(e)}
                      className="text-xs font-semibold text-blue-600 hover:underline"
                    >
                      Edit
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Dropdown Master Management */}
      <div className="bg-white rounded-xl border border-slate-200 p-6 shadow-xs">
        <h3 className="text-sm font-bold text-slate-900 mb-4">Dropdown_Master Configuration</h3>
        <form onSubmit={handleSaveDropdown} className="flex flex-wrap gap-3 mb-5">
          <select
            value={ddForm.category}
            onChange={(e) => setDdForm({ ...ddForm, category: e.target.value })}
            className="rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white"
          >
            {['Permit Type', 'Application', 'Proposal Category', 'Scrutiny Support Reason', 'File Status'].map((c) => (
              <option key={c} value={c}>{c}</option>
            ))}
          </select>
          <input
            type="text"
            placeholder="Option Value *"
            value={ddForm.value}
            onChange={(e) => setDdForm({ ...ddForm, value: e.target.value })}
            className="flex-1 min-w-[200px] rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
          <button
            type="submit"
            disabled={savingDd}
            className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 text-white text-sm font-semibold px-4 py-2 hover:bg-blue-700 disabled:opacity-50"
          >
            <Plus className="h-4 w-4" />
            Add Option
          </button>
        </form>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {Object.keys(dropdownAll).map((cat) => (
            <div key={cat} className="rounded-lg border border-slate-200 p-4 bg-slate-50/50">
              <h4 className="text-xs font-bold uppercase tracking-wider text-slate-600 mb-2">{cat}</h4>
              <ul className="space-y-1.5 text-xs">
                {(dropdownAll[cat] || []).map((item) => (
                  <li key={item.value} className="flex items-center justify-between bg-white px-2.5 py-1.5 rounded border border-slate-200">
                    <span className={item.active ? 'text-slate-800' : 'text-slate-400 line-through'}>{item.value}</span>
                    <button
                      type="button"
                      onClick={async () => {
                        await api.saveDropdownOption({ ...item, active: !item.active });
                        await loadData();
                        await refreshDropdowns();
                      }}
                      className="text-[11px] font-semibold text-blue-600 hover:underline"
                    >
                      {item.active ? 'Disable' : 'Enable'}
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
