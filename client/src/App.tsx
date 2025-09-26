import { Switch, Route, useLocation } from "wouter";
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
import SignupPage from "@/pages/signup";
import LoginPage from "@/pages/login";
import { AuthProvider, useAuth } from "@/contexts/AuthContext";
import { MainNavigation } from "@/components/MainNavigation";

function ProtectedRoute({ children }: { children: React.ReactNode }) {
  const { isAuthenticated, isLoading } = useAuth();
  const [, setLocation] = useLocation();

  if (isLoading) {
    return (
      <div className="flex items-center justify-center min-h-screen">
        <div className="text-center">
          <h2 className="text-xl font-semibold mb-2">Loading...</h2>
          <p className="text-muted-foreground">Please wait while we check your authentication.</p>
        </div>
      </div>
    );
  }

  if (!isAuthenticated) {
    setLocation('/login');
    return null;
  }

  return <>{children}</>;
}

function Router() {
  const { currentBusiness, isAuthenticated, isLoading } = useAuth();

  // Show authentication pages for unauthenticated users
  if (!isAuthenticated && !isLoading) {
    return (
      <Switch>
        <Route path="/signup" component={SignupPage} />
        <Route path="/login" component={LoginPage} />
        <Route path="/testimonial/:campaignId" component={TestimonialFormVideoAsk} />
        <Route component={() => <LoginPage />} />
      </Switch>
    );
  }

  // Show loading for authenticated users without business context
  if (isAuthenticated && !currentBusiness) {
    return (
      <div className="flex items-center justify-center min-h-screen">
        <div className="text-center">
          <h2 className="text-xl font-semibold mb-2">Setting up your account...</h2>
          <p className="text-muted-foreground">Please wait while we load your business data.</p>
        </div>
      </div>
    );
  }

  // Only render routes if we have a current business
  if (!currentBusiness) {
    return null;
  }
  
  return (
    <Switch>
      {/* Main app pages with navigation */}
      <Route path="/" component={() => (
        <MainNavigation businessId={currentBusiness!.id}>
          <Dashboard businessId={currentBusiness!.id} />
        </MainNavigation>
      )} />
      <Route path="/dashboard" component={() => (
        <MainNavigation businessId={currentBusiness!.id}>
          <Dashboard businessId={currentBusiness!.id} />
        </MainNavigation>
      )} />
      <Route path="/collect" component={() => (
        <MainNavigation businessId={currentBusiness!.id}>
          <CollectPage businessId={currentBusiness!.id} />
        </MainNavigation>
      )} />
      <Route path="/reviews" component={() => (
        <MainNavigation businessId={currentBusiness!.id}>
          <ReviewsPage businessId={currentBusiness!.id} />
        </MainNavigation>
      )} />
      <Route path="/settings" component={() => (
        <MainNavigation businessId={currentBusiness!.id}>
          <SettingsPage businessId={currentBusiness!.id} />
        </MainNavigation>
      )} />
      <Route path="/contacts" component={() => (
        <MainNavigation businessId={currentBusiness!.id}>
          <ContactsPage businessId={currentBusiness!.id} />
        </MainNavigation>
      )} />
      
      {/* Special pages without navigation */}
      <Route path="/testimonial/:campaignId" component={TestimonialFormVideoAsk} />
      <Route path="/testimonial/:campaignId/video" component={() => <div className="p-8 text-center"><h2>Video Recording Page</h2><p>Video testimonial recording would be implemented here</p></div>} />
      
      <Route component={NotFound} />
    </Switch>
  );
}

function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <TooltipProvider>
          <Toaster />
          <Router />
        </TooltipProvider>
      </AuthProvider>
    </QueryClientProvider>
  );
}

export default App;
