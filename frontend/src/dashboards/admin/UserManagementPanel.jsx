import { useCallback, useEffect, useMemo, useState } from 'react';
import { UserPlus, Shield, RefreshCw, Ban, CheckCircle2, Trash2, Search, KeyRound } from 'lucide-react';
import { api } from '../../services/api';
import { MANAGED_ROLES, ROLES, ROLE_LABELS } from '../../auth/roles';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { ConfirmDialog } from '../../components/common/ConfirmDialog';

const DESIGNATIONS = [
  'Admin',
  'Owner',
  'Support Engineer',
  'Reviewer',
];

export function UserManagementPanel() {
  const { user: currentUser } = useAuth();
  const toast = useToast();

  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const [searchQuery, setSearchQuery] = useState('');
  const [roleFilter, setRoleFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [confirmAction, setConfirmAction] = useState(null); // { type: 'delete' | 'revoke', user }
  const [actionLoading, setActionLoading] = useState(false);
  const [resetPwdTarget, setResetPwdTarget] = useState(null);
  const [newPwd, setNewPwd] = useState('');
  const [resettingPwd, setResettingPwd] = useState(false);

  const [form, setForm] = useState({
    email: '',
    password: '',
    displayName: '',
    role: ROLES.SCRUTINY_OFFICER,
    department: 'APDPMS',
    assignedUnit: 'Support Engineer',
    isActive: true,
  });

  const loadUsers = useCallback(async () => {
    setLoading(true);
    try {
      const list = await api.listUsers();
      setUsers(list);
    } catch (err) {
      toast.error(err.message || 'Failed to load users.');
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    loadUsers();
  }, [loadUsers]);

  const handleCreate = async (e) => {
    e.preventDefault();
    if (!form.email.trim() || !form.password || !form.displayName.trim()) {
      toast.error('Full name, email, and password are required.');
      return;
    }
    if (form.password.length < 6) {
      toast.error('Password must be at least 6 characters long.');
      return;
    }
    setSaving(true);
    try {
      await api.createUser({
        email: form.email.trim(),
        password: form.password,
        displayName: form.displayName.trim(),
        role: form.role,
        department: form.department.trim() || 'APDPMS',
        assignedUnit: form.assignedUnit,
        assignedApplicationIds: [],
        isActive: form.isActive,
      });
      toast.success(`Created account for ${form.email}`);
      setForm({
        email: '',
        password: '',
        displayName: '',
        role: ROLES.SCRUTINY_OFFICER,
        department: 'APDPMS',
        assignedUnit: 'Support Engineer',
        isActive: true,
      });
      await loadUsers();
    } catch (err) {
      toast.error(err.message || 'Failed to create user.');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleActive = async (target) => {
    try {
      await api.updateUser(target.uid, { isActive: !target.isActive });
      toast.success(`${target.email} is now ${!target.isActive ? 'Active' : 'Deactivated'}.`);
      await loadUsers();
    } catch (err) {
      toast.error(err.message || 'Failed to update status.');
    }
  };

  const handleRoleChange = async (target, newRole) => {
    try {
      await api.updateUser(target.uid, { role: newRole });
      toast.success(`Updated role for ${target.email} to ${ROLE_LABELS[newRole]}.`);
      await loadUsers();
    } catch (err) {
      toast.error(err.message || 'Failed to update role.');
    }
  };

  const handleDesignationChange = async (target, newDesignation) => {
    try {
      await api.updateUser(target.uid, { assignedUnit: newDesignation });
      toast.success(`Updated designation for ${target.email} to ${newDesignation}.`);
      await loadUsers();
    } catch (err) {
      toast.error(err.message || 'Failed to update designation.');
    }
  };

  const handleConfirmAction = async () => {
    if (!confirmAction) return;
    setActionLoading(true);
    const { type, user: target } = confirmAction;
    try {
      if (type === 'delete') {
        await api.deleteUser(target.uid);
        toast.success(`Deleted ${target.email}.`);
        await loadUsers();
      } else if (type === 'revoke') {
        await api.revokeUserSessions(target.uid);
        toast.success(`Revoked all active sessions for ${target.email}.`);
      }
      setConfirmAction(null);
    } catch (err) {
      toast.error(err.message || `Failed to ${type} user.`);
    } finally {
      setActionLoading(false);
    }
  };

  const handleAdminResetPassword = async (e) => {
    e.preventDefault();
    if (!resetPwdTarget) return;
    if (newPwd.length < 6) {
      toast.error('Password must be at least 6 characters.');
      return;
    }
    setResettingPwd(true);
    try {
      await api.resetUserPassword(resetPwdTarget.uid, newPwd);
      toast.success(`Password updated for ${resetPwdTarget.email}.`);
      setResetPwdTarget(null);
      setNewPwd('');
    } catch (err) {
      toast.error(err.message || 'Failed to reset password.');
    } finally {
      setResettingPwd(false);
    }
  };

  const availableRoles =
    currentUser?.role === ROLES.SUPER_ADMIN
      ? MANAGED_ROLES
      : [ROLES.SCRUTINY_OFFICER, ROLES.READ_ONLY];

  const filteredUsers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return users.filter((u) => {
      if (roleFilter !== 'all' && u.role !== roleFilter) return false;
      if (statusFilter === 'active' && !u.isActive) return false;
      if (statusFilter === 'inactive' && u.isActive) return false;
      if (q) {
        const hay = `${u.displayName || ''} ${u.email || ''} ${u.assignedUnit || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [users, searchQuery, roleFilter, statusFilter]);

  return (
    <div className="space-y-6">
      <div className="bg-white rounded-xl border border-slate-200 p-4 sm:p-5 shadow-xs">
        <div className="flex items-center gap-2 mb-3.5">
          <UserPlus className="h-4 w-4 text-slate-800" />
          <h3 className="text-sm font-bold text-slate-900">Provision Employee Account</h3>
        </div>

        <form onSubmit={handleCreate} autoComplete="off" className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3 items-end">
          <div className="lg:col-span-2">
            <label className="block text-xs font-semibold text-slate-700 mb-1">Full Name</label>
            <input
              type="text"
              name="new_employee_name"
              autoComplete="off"
              placeholder="Rahul Sharma"
              value={form.displayName}
              onChange={(e) => setForm({ ...form, displayName: e.target.value })}
              className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white text-[#141414] placeholder:text-slate-400 focus:outline-none focus:border-slate-900 focus:ring-2 focus:ring-slate-900/10"
            />
          </div>
          <div className="lg:col-span-3">
            <label className="block text-xs font-semibold text-slate-700 mb-1">Official Email</label>
            <input
              type="email"
              name="new_employee_email"
              autoComplete="off"
              placeholder="name@company.com"
              value={form.email}
              onChange={(e) => setForm({ ...form, email: e.target.value })}
              className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white text-[#141414] placeholder:text-slate-400 focus:outline-none focus:border-slate-900 focus:ring-2 focus:ring-slate-900/10"
            />
          </div>
          <div className="lg:col-span-2">
            <label className="block text-xs font-semibold text-slate-700 mb-1">Password</label>
            <input
              type="password"
              name="new_employee_password"
              autoComplete="new-password"
              placeholder="Min 6 characters"
              value={form.password}
              onChange={(e) => setForm({ ...form, password: e.target.value })}
              className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white text-[#141414] placeholder:text-slate-400 focus:outline-none focus:border-slate-900 focus:ring-2 focus:ring-slate-900/10"
            />
          </div>
          <div className="lg:col-span-2">
            <label className="block text-xs font-semibold text-slate-700 mb-1">Role</label>
            <select
              value={form.role}
              onChange={(e) => setForm({ ...form, role: e.target.value })}
              className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white text-[#141414] focus:outline-none focus:border-slate-900 focus:ring-2 focus:ring-slate-900/10"
            >
              {availableRoles.map((r) => (
                <option key={r} value={r}>
                  {ROLE_LABELS[r]}
                </option>
              ))}
            </select>
          </div>
          <div className="lg:col-span-2">
            <label className="block text-xs font-semibold text-slate-700 mb-1">Designation</label>
            <select
              value={form.assignedUnit}
              onChange={(e) => setForm({ ...form, assignedUnit: e.target.value })}
              className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white text-[#141414] focus:outline-none focus:border-slate-900 focus:ring-2 focus:ring-slate-900/10"
            >
              {DESIGNATIONS.map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>
          </div>
          <div className="lg:col-span-1">
            <button
              type="submit"
              disabled={saving}
              className="w-full px-3 py-2 rounded-lg bg-[#141414] text-[#FAF7F2] text-xs font-semibold hover:bg-[#27272A] disabled:opacity-50 whitespace-nowrap transition-colors"
            >
              {saving ? 'Adding...' : 'Add User'}
            </button>
          </div>
        </form>
      </div>

      <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-xs overflow-x-auto">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <div className="flex items-center gap-2">
            <Shield className="h-5 w-5 text-slate-700" />
            <h3 className="text-sm font-bold text-slate-900">
              Authorized Employees ({filteredUsers.length})
            </h3>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="h-3.5 w-3.5 text-slate-400 absolute left-2.5 top-2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search name, email, designation..."
                className="pl-8 pr-3 py-1.5 text-xs border border-slate-200 rounded-lg bg-slate-50 focus:bg-white focus:outline-none"
              />
            </div>

            <select
              value={roleFilter}
              onChange={(e) => setRoleFilter(e.target.value)}
              className="px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg bg-white"
            >
              <option value="all">All Roles</option>
              {MANAGED_ROLES.map((r) => (
                <option key={r} value={r}>
                  {ROLE_LABELS[r]}
                </option>
              ))}
            </select>

            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg bg-white"
            >
              <option value="all">All Status</option>
              <option value="active">Active</option>
              <option value="inactive">Inactive</option>
            </select>

            <button
              type="button"
              onClick={loadUsers}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-50"
            >
              <RefreshCw className="h-3.5 w-3.5" /> Refresh
            </button>
          </div>
        </div>

        {loading ? (
          <p className="text-xs text-slate-500 py-4">Loading employee accounts...</p>
        ) : (
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 text-slate-500">
                <th className="py-2 pr-3">Employee</th>
                <th className="py-2 pr-3">Role</th>
                <th className="py-2 pr-3">Designation</th>
                <th className="py-2 pr-3">Status</th>
                <th className="py-2 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredUsers.map((u) => (
                <tr key={u.uid}>
                  <td className="py-2.5 pr-3">
                    <div className="font-semibold text-slate-900">{u.displayName}</div>
                    <div className="text-slate-500">{u.email}</div>
                  </td>
                  <td className="py-2.5 pr-3">
                    <select
                      value={u.role}
                      disabled={
                        u.uid === currentUser?.uid ||
                        (u.role === ROLES.SUPER_ADMIN && currentUser?.role !== ROLES.SUPER_ADMIN)
                      }
                      onChange={(e) => handleRoleChange(u, e.target.value)}
                      className="px-2 py-1 border border-slate-200 rounded bg-white text-xs"
                    >
                      {MANAGED_ROLES.map((r) => (
                        <option key={r} value={r}>
                          {ROLE_LABELS[r]}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td className="py-2.5 pr-3">
                    <select
                      value={DESIGNATIONS.includes(u.assignedUnit) ? u.assignedUnit : 'Admin'}
                      disabled={u.role === ROLES.SUPER_ADMIN && currentUser?.role !== ROLES.SUPER_ADMIN}
                      onChange={(e) => handleDesignationChange(u, e.target.value)}
                      className="px-2 py-1 border border-slate-200 rounded bg-white text-xs"
                    >
                      {DESIGNATIONS.map((d) => (
                        <option key={d} value={d}>
                          {d}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td className="py-2.5 pr-3">
                    {u.isActive ? (
                      <span className="inline-flex items-center gap-1 text-emerald-700 font-semibold">
                        <CheckCircle2 className="h-3.5 w-3.5" /> Active
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-red-700 font-semibold">
                        <Ban className="h-3.5 w-3.5" /> Inactive
                      </span>
                    )}
                  </td>
                  <td className="py-2.5 text-right whitespace-nowrap">
                    <div className="inline-flex items-center justify-end gap-1.5">
                      {u.uid !== currentUser?.uid && (
                        <button
                          type="button"
                          onClick={() => handleToggleActive(u)}
                          className={`px-2.5 py-1 rounded-md border text-[11px] font-semibold transition ${
                            u.isActive
                              ? 'border-slate-200 text-slate-700 hover:bg-slate-100'
                              : 'border-emerald-200 text-emerald-700 bg-emerald-50 hover:bg-emerald-100'
                          }`}
                        >
                          {u.isActive ? 'Deactivate' : 'Activate'}
                        </button>
                      )}
                      {currentUser?.role === ROLES.SUPER_ADMIN && (
                        <button
                          type="button"
                          onClick={() => {
                            setResetPwdTarget(u);
                            setNewPwd('');
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-blue-200 text-blue-700 hover:bg-blue-50 text-[11px] font-semibold transition"
                        >
                          <KeyRound className="h-3 w-3" /> Set Password
                        </button>
                      )}
                      {currentUser?.role === ROLES.SUPER_ADMIN && (
                        <button
                          type="button"
                          onClick={() => setConfirmAction({ type: 'revoke', user: u })}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-amber-200 text-amber-800 hover:bg-amber-50 text-[11px] font-semibold transition"
                        >
                          Revoke
                        </button>
                      )}
                      {currentUser?.role === ROLES.SUPER_ADMIN && u.uid !== currentUser?.uid && (
                        <button
                          type="button"
                          onClick={() => setConfirmAction({ type: 'delete', user: u })}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-red-200 text-red-700 hover:bg-red-50 text-[11px] font-semibold transition"
                        >
                          <Trash2 className="h-3 w-3" /> Delete
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      <ConfirmDialog
        open={Boolean(confirmAction)}
        title={
          confirmAction?.type === 'delete'
            ? 'Delete Employee Account'
            : 'Revoke Active Sessions'
        }
        message={
          confirmAction?.type === 'delete'
            ? `Are you sure you want to permanently delete ${confirmAction?.user?.displayName || confirmAction?.user?.email}? This removes their Firebase Auth and Firestore profile.`
            : `Revoke all active sessions for ${confirmAction?.user?.displayName || confirmAction?.user?.email}? They will be required to sign in again.`
        }
        confirmLabel={confirmAction?.type === 'delete' ? 'Delete Account' : 'Revoke Sessions'}
        variant={confirmAction?.type === 'delete' ? 'danger' : 'primary'}
        loading={actionLoading}
        onConfirm={handleConfirmAction}
        onCancel={() => !actionLoading && setConfirmAction(null)}
      />

      {resetPwdTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <form
            onSubmit={handleAdminResetPassword}
            autoComplete="off"
            className="bg-white rounded-xl border border-slate-200 shadow-xl max-w-md w-full p-6 space-y-4"
          >
            <div>
              <h3 className="text-base font-semibold text-slate-900">
                Set New Password — {resetPwdTarget.displayName || resetPwdTarget.email}
              </h3>
              <p className="text-xs text-slate-500 mt-1">
                Updates the password directly in Firebase Authentication without storing plain-text passwords in Firestore.
              </p>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">New Password</label>
              <input
                type="password"
                name="admin_reset_password"
                autoComplete="new-password"
                value={newPwd}
                onChange={(e) => setNewPwd(e.target.value)}
                placeholder="Minimum 6 characters"
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
                autoFocus
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                disabled={resettingPwd}
                onClick={() => setResetPwdTarget(null)}
                className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={resettingPwd}
                className="px-4 py-2 text-xs font-semibold text-white bg-blue-600 rounded-lg hover:bg-blue-700 disabled:opacity-50"
              >
                {resettingPwd ? 'Updating...' : 'Update Password'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
