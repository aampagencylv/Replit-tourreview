import { createContext, useContext, useEffect, useState, ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import type { Business } from "@shared/schema";

interface BusinessContextType {
  selectedBusinessId: string | null;
  selectedBusiness: Business | undefined;
  allBusinesses: Business[];
  isLoadingBusinesses: boolean;
  switchToBusiness: (businessId: string) => void;
}

const BusinessContext = createContext<BusinessContextType | undefined>(undefined);

export function useBusinessContext() {
  const context = useContext(BusinessContext);
  if (!context) {
    throw new Error("useBusinessContext must be used within a BusinessProvider");
  }
  return context;
}

interface BusinessProviderProps {
  children: ReactNode;
}

const STORAGE_KEY = "selectedBusinessId";

export function BusinessProvider({ children }: BusinessProviderProps) {
  // Initialize with stored value or null if none found
  const [selectedBusinessId, setSelectedBusinessId] = useState<string | null>(() => {
    try {
      return localStorage.getItem(STORAGE_KEY);
    } catch {
      return null;
    }
  });

  // Fetch all businesses
  const { data: allBusinesses = [], isLoading: isLoadingBusinesses } = useQuery<Business[]>({
    queryKey: ['/api/businesses'],
  });

  // Get the currently selected business
  const selectedBusiness = allBusinesses.find(b => b.id === selectedBusinessId);

  // Switch to a different business
  const switchToBusiness = (businessId: string) => {
    setSelectedBusinessId(businessId);
    try {
      localStorage.setItem(STORAGE_KEY, businessId);
    } catch (error) {
      console.warn("Failed to save selected business to localStorage:", error);
    }
  };

  // If the selected business doesn't exist and we have businesses, switch to the first one
  useEffect(() => {
    if (allBusinesses.length > 0 && !selectedBusiness && !selectedBusinessId) {
      // Only auto-select if there's no stored business ID at all
      const firstBusiness = allBusinesses[0];
      switchToBusiness(firstBusiness.id);
    }
  }, [allBusinesses, selectedBusiness, selectedBusinessId]);

  const value: BusinessContextType = {
    selectedBusinessId,
    selectedBusiness,
    allBusinesses,
    isLoadingBusinesses,
    switchToBusiness,
  };

  return (
    <BusinessContext.Provider value={value}>
      {children}
    </BusinessContext.Provider>
  );
}