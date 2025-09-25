import { Switch, Route } from "wouter";
import { queryClient } from "./lib/queryClient";
import { QueryClientProvider } from "@tanstack/react-query";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import NotFound from "@/pages/not-found";
import Dashboard from "@/pages/dashboard";
import CollectPage from "@/pages/collect";
import { TestimonialFormVideoAsk } from "@/pages/testimonial-form-videoask";
import ContactsPage from "@/pages/contacts";
import SettingsPage from "@/pages/settings";
import ReviewsPage from "@/pages/reviews";
import BusinessSearchTest from "@/pages/business-search-test";
import { BusinessProvider, useBusinessContext } from "@/contexts/BusinessContext";
import { MainNavigation } from "@/components/MainNavigation";

// Demo business ID for development
const DEMO_BUSINESS_ID = "demo-business-123";

function Router() {
  const { selectedBusinessId } = useBusinessContext();
  
  // Don't render routes until we have a selected business
  if (!selectedBusinessId) {
    return (
      <div className="flex items-center justify-center min-h-screen">
        <div className="text-center">
          <h2 className="text-xl font-semibold mb-2">Loading businesses...</h2>
          <p className="text-muted-foreground">Please wait while we load your business data.</p>
        </div>
      </div>
    );
  }
  
  return (
    <Switch>
      {/* Main app pages with navigation */}
      <Route path="/" component={() => (
        <MainNavigation businessId={selectedBusinessId}>
          <Dashboard businessId={selectedBusinessId} />
        </MainNavigation>
      )} />
      <Route path="/collect" component={() => (
        <MainNavigation businessId={selectedBusinessId}>
          <CollectPage businessId={selectedBusinessId} />
        </MainNavigation>
      )} />
      <Route path="/reviews" component={() => (
        <MainNavigation businessId={selectedBusinessId}>
          <ReviewsPage businessId={selectedBusinessId} />
        </MainNavigation>
      )} />
      <Route path="/reviews/:businessId" component={({ params }) => (
        <MainNavigation businessId={params.businessId}>
          <ReviewsPage businessId={params.businessId} />
        </MainNavigation>
      )} />
      <Route path="/businesses/:businessId/reviews" component={({ params }) => (
        <MainNavigation businessId={params.businessId}>
          <ReviewsPage businessId={params.businessId} />
        </MainNavigation>
      )} />
      <Route path="/settings" component={() => (
        <MainNavigation businessId={selectedBusinessId}>
          <SettingsPage businessId={selectedBusinessId} />
        </MainNavigation>
      )} />
      <Route path="/contacts" component={() => (
        <MainNavigation businessId={selectedBusinessId}>
          <ContactsPage businessId={selectedBusinessId} />
        </MainNavigation>
      )} />
      
      {/* Special pages without navigation */}
      <Route path="/test-business-search" component={BusinessSearchTest} />
      <Route path="/testimonial/:campaignId" component={TestimonialFormVideoAsk} />
      <Route path="/testimonial/:campaignId/video" component={() => <div className="p-8 text-center"><h2>Video Recording Page</h2><p>Video testimonial recording would be implemented here</p></div>} />
      <Route component={NotFound} />
    </Switch>
  );
}

function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <BusinessProvider>
        <TooltipProvider>
          <Toaster />
          <Router />
        </TooltipProvider>
      </BusinessProvider>
    </QueryClientProvider>
  );
}

export default App;
