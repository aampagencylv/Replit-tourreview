import { createContext, useContext, useEffect, useState, ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { apiRequest, queryClient } from "@/lib/queryClient";
import type { User, Business } from "@shared/schema";

interface AuthUser {
  id: string;
  email: string;
  firstName: string | null;
  lastName: string | null;
}

interface AuthContextType {
  user: AuthUser | null;
  businesses: Business[];
  currentBusiness: Business | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  logout: () => void;
  switchToBusiness: (businessId: string) => void;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error("useAuth must be used within an AuthProvider");
  }
  return context;
}

interface AuthProviderProps {
  children: ReactNode;
}

export function AuthProvider({ children }: AuthProviderProps) {
  const [currentBusinessId, setCurrentBusinessId] = useState<string | null>(null);

  // Check authentication status
  const { data: authData, isLoading, error } = useQuery({
    queryKey: ['/api/auth/me'],
    retry: false,
    retryOnMount: false,
    staleTime: 5 * 60 * 1000, // 5 minutes
  });

  const user = authData?.user || null;
  const businesses = (authData?.businesses as Business[]) || [];
  const currentBusiness = authData?.currentBusiness || businesses.find((b: Business) => b.id === currentBusinessId) || businesses[0] || null;
  const isAuthenticated = !!user && !error;

  const logout = async () => {
    try {
      await apiRequest('POST', '/api/auth/logout');
      // Force a page reload to clear all state
      window.location.href = '/login';
    } catch (error) {
      // Force reload even if logout fails
      window.location.href = '/login';
    }
  };

  const switchToBusiness = async (businessId: string) => {
    try {
      await apiRequest('POST', '/api/auth/switch-business', { businessId });
      setCurrentBusinessId(businessId);
      try {
        localStorage.setItem('selectedBusinessId', businessId);
      } catch (error) {
        console.warn('Failed to save selected business to localStorage:', error);
      }
      // Invalidate auth cache to refetch with new business
      queryClient.invalidateQueries({ queryKey: ['/api/auth/me'] });
    } catch (error) {
      console.error('Failed to switch business:', error);
    }
  };

  // Initialize current business from localStorage
  useEffect(() => {
    if (businesses.length > 0 && !currentBusinessId) {
      try {
        const stored = localStorage.getItem('selectedBusinessId');
        if (stored && businesses.find((b: Business) => b.id === stored)) {
          setCurrentBusinessId(stored);
        } else {
          setCurrentBusinessId(businesses[0].id);
        }
      } catch {
        setCurrentBusinessId(businesses[0].id);
      }
    }
  }, [businesses, currentBusinessId]);

  const value: AuthContextType = {
    user,
    businesses,
    currentBusiness,
    isAuthenticated,
    isLoading,
    logout,
    switchToBusiness,
  };

  return (
    <AuthContext.Provider value={value}>
      {children}
    </AuthContext.Provider>
  );
}