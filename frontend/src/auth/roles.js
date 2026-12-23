export const ROLES = {
  SUPER_ADMIN: 'super_admin',
  ADMINISTRATOR: 'administrator', // Owner
  SCRUTINY_OFFICER: 'scrutiny_officer', // User
  REVIEWER: 'reviewer',
  READ_ONLY: 'read_only',
};

export const ROLE_LABELS = {
  [ROLES.SUPER_ADMIN]: 'Admin',
  [ROLES.ADMINISTRATOR]: 'Owner',
  [ROLES.SCRUTINY_OFFICER]: 'Support Engineer',
  [ROLES.REVIEWER]: 'Reviewer',
  [ROLES.READ_ONLY]: 'Reviewer',
};

export const MANAGED_ROLES = [
  ROLES.SUPER_ADMIN,
  ROLES.ADMINISTRATOR,
  ROLES.SCRUTINY_OFFICER,
  ROLES.REVIEWER,
];

export const ROLE_DASHBOARD_ROUTES = {
  [ROLES.SUPER_ADMIN]: '/admin/dashboard',
  [ROLES.ADMINISTRATOR]: '/administrator/dashboard',
  [ROLES.SCRUTINY_OFFICER]: '/officer/dashboard',
  [ROLES.REVIEWER]: '/reviewer/dashboard',
  [ROLES.READ_ONLY]: '/viewer/dashboard',
};

export function getDashboardRouteForRole(role) {
  return ROLE_DASHBOARD_ROUTES[role] || '/viewer/dashboard';
}

export function hasPermission(user, permissionName) {
  if (!user || !user.permissions) return false;
  return Boolean(user.permissions[permissionName]);
}
