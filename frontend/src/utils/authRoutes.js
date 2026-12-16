export function getDashboardPathForRole(role) {
  return role === "admin" ? "/admin" : "/dashboard";
}
