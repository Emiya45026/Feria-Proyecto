import { pb } from '@/lib/pocketbase';

export type UserRole = "executive" | "technical" | "admin" | "superadmin";

export interface LoginCredentials {
  email: string;
  password: string;
}

export interface AuthUser {
  id: string;
  email: string;
  name?: string;
  avatar?: string;
  role: UserRole;
  status?: string;
}

export function normalizeUserRole(raw?: string, isSuperAdmin = false): UserRole {
  if (isSuperAdmin) return "superadmin";
  switch ((raw || "").trim().toLowerCase()) {
    case "superadmin":
      return "superadmin";
    case "admin":
      return "admin";
    case "technical":
    case "tech":
    case "it":
    case "noc":
    case "sre":
    case "operator":
      return "technical";
    default:
      // Fail-closed: regular accounts without an explicit technical/admin role default to executive
      return "executive";
  }
}

export function getAllowedChatModesForRole(role?: string): ("executive" | "technical")[] {
  const normalized = normalizeUserRole(role);
  if (normalized === "executive") {
    return ["executive"];
  }
  return ["technical", "executive"];
}

export function canUseTechnicalFeatures(role?: string): boolean {
  const normalized = normalizeUserRole(role);
  return normalized === "technical" || normalized === "admin" || normalized === "superadmin";
}

export const authService = {
  async login({ email, password }: LoginCredentials): Promise<AuthUser> {
    try {
      // First try to login as a regular admin user
      try {
        const authData = await pb.collection('users').authWithPassword(email, password);
        
        return {
          id: authData.record.id,
          email: authData.record.email,
          name: authData.record.full_name || authData.record.name,
          avatar: authData.record.avatar,
          role: normalizeUserRole(authData.record.role, false),
          status: authData.record.status || "active",
        };
      } catch (error) {
        
        // If regular user login fails, try superadmin
        const authData = await pb.collection('_superusers').authWithPassword(email, password);
        
        return {
          id: authData.record.id,
          email: authData.record.email,
          name: authData.record.full_name || authData.record.name,
          avatar: authData.record.avatar,
          role: "superadmin"
        };
      }
    } catch (error) {
      throw new Error('Authentication failed. Please check your credentials.');
    }
  },

  logout(): void {
    pb.authStore.clear();
  },

  getCurrentUser(): AuthUser | null {
    if (!pb.authStore.isValid) {
      return null;
    }
    
    const userData = pb.authStore.model as any;
    
    if (!userData) return null;
    
    // Log the full user data for debugging
    
    // Determine if this is a superadmin by checking the collection name
    const isSuperAdmin = userData.collectionName === '_superusers';
    
    // The avatar will be kept as is - either the full path from Pocketbase
    // or we'll handle display in the UI components
    return { 
      id: userData.id, 
      email: userData.email, 
      name: userData.full_name || userData.name, 
      avatar: userData.avatar,
      role: normalizeUserRole(userData.role, isSuperAdmin),
      status: userData.status || "active",
    };
  },

  isAuthenticated(): boolean {
    return pb.authStore.isValid;
  },
  
  // Method to refresh user data after updates
  async refreshUserData(): Promise<void> {
    if (!pb.authStore.isValid || !pb.authStore.model) return;
    
    try {
      // Fetch the latest user data from the server
      const userId = (pb.authStore.model as any).id;
      
      // Use the getOne method directly to refresh the auth store
      await pb.collection('users').getOne(userId);
    } catch (error) {
    }
  },

  async impersonateUser(userId: string, durationSeconds: number = 3600): Promise<string | undefined> {
    const impersonateClient = await pb.collection("users").impersonate(userId, durationSeconds);
    return impersonateClient.authStore?.token;
  }
};