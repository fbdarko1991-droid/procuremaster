export type UserStatus = "INVITED" | "ACTIVE" | "SUSPENDED" | "DISABLED";
export interface PermissionSummary {
  id: string;
  code: string;
  name: string;
  module: string;
}
export interface RoleSummary {
  id: string;
  code: string;
  name: string;
  description: string | null;
  isSystemRole: boolean;
  permissions: PermissionSummary[];
}
export interface UserSummary {
  id: string;
  code: string;
  organizationId: string;
  email: string;
  firstName: string;
  lastName: string;
  status: UserStatus;
  roles: RoleSummary[];
}
export interface Identity {
  user: UserSummary;
  permissions: string[];
}
