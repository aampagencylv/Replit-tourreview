import { Switch, Route } from "wouter";
import { queryClient } from "./lib/queryClient";
import { QueryClientProvider } from "@tanstack/react-query";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import NotFound from "@/pages/not-found";
import Dashboard from "@/pages/dashboard";
import { TestimonialFormVideoAsk } from "@/pages/testimonial-form-videoask";
import ContactsPage from "@/pages/contacts";
import SettingsPage from "@/pages/settings";
import ReviewsPage from "@/pages/reviews";
import BusinessSearchTest from "@/pages/business-search-test";

// Demo business ID for development
const DEMO_BUSINESS_ID = "demo-business-123";

function Router() {
  return (
    <Switch>
      <Route path="/" component={() => <Dashboard businessId={DEMO_BUSINESS_ID} />} />
      <Route path="/contacts" component={() => <ContactsPage businessId={DEMO_BUSINESS_ID} />} />
      <Route path="/reviews" component={() => <ReviewsPage businessId={DEMO_BUSINESS_ID} />} />
      <Route path="/settings" component={() => <SettingsPage businessId={DEMO_BUSINESS_ID} />} />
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
      <TooltipProvider>
        <Toaster />
        <Router />
      </TooltipProvider>
    </QueryClientProvider>
  );
}

export default App;
