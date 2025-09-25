import { useState } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useToast } from "@/hooks/use-toast";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { insertContactSchema, insertAutomationScheduleSchema, type Contact, type Campaign, type TestimonialRequest } from "@shared/schema";
import { z } from "zod";
import { Plus, Upload, Send, Settings, Users, BarChart3, MessageSquare, ArrowLeft, Bell } from "lucide-react";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Link } from "wouter";
import { BusinessSelector } from "@/components/BusinessSelector";
import { apiRequest, queryClient } from "@/lib/queryClient";

interface ContactsPageProps {
  businessId: string;
}

export default function ContactsPage({ businessId }: ContactsPageProps) {
  const { toast } = useToast();
  const [selectedContacts, setSelectedContacts] = useState<string[]>([]);
  const [bulkImportText, setBulkImportText] = useState("");
  const [isAddContactOpen, setIsAddContactOpen] = useState(false);
  const [isBulkImportOpen, setIsBulkImportOpen] = useState(false);
  const [isSendRequestsOpen, setIsSendRequestsOpen] = useState(false);

  // Fetch contacts
  const { data: contacts = [], isLoading: contactsLoading } = useQuery<Contact[]>({
    queryKey: ['/api/businesses', businessId, 'contacts'],
  });

  // Fetch campaigns
  const { data: campaigns = [] } = useQuery<Campaign[]>({
    queryKey: ['/api/businesses', businessId, 'campaigns'],
  });

  // Fetch testimonial requests
  const { data: testimonialRequests = [] } = useQuery<TestimonialRequest[]>({
    queryKey: ['/api/businesses', businessId, 'testimonial-requests'],
  });

  // Add contact form
  const addContactForm = useForm({
    resolver: zodResolver(insertContactSchema.extend({
      businessId: z.string().default(businessId)
    })),
    defaultValues: {
      businessId,
      name: "",
      email: "",
      phone: "",
      product: "",
      activityDate: undefined,
      purchaseDate: undefined,
      notes: "",
      tags: [],
      isActive: true
    }
  });

  // Send requests form
  const sendRequestsForm = useForm({
    resolver: zodResolver(z.object({
      campaignId: z.string(),
      customMessage: z.string().optional()
    })),
    defaultValues: {
      campaignId: "",
      customMessage: ""
    }
  });

  // Mutations
  const addContactMutation = useMutation({
    mutationFn: async (data: any) => {
      const res = await apiRequest('POST', '/api/contacts', data);
      return await res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['/api/businesses', businessId, 'contacts'] });
      toast({ title: "Contact added successfully" });
      addContactForm.reset();
      setIsAddContactOpen(false);
    },
    onError: (error: any) => {
      toast({ title: "Error", description: error.message, variant: "destructive" });
    }
  });

  const bulkImportMutation = useMutation({
    mutationFn: async (data: any) => {
      const res = await apiRequest('POST', `/api/businesses/${businessId}/contacts/import`, data);
      return await res.json();
    },
    onSuccess: (data: any) => {
      queryClient.invalidateQueries({ queryKey: ['/api/businesses', businessId, 'contacts'] });
      toast({ 
        title: "Import completed", 
        description: `Imported ${data.successCount} of ${data.totalCount} contacts`
      });
      setBulkImportText("");
      setIsBulkImportOpen(false);
    },
    onError: (error: any) => {
      toast({ title: "Import failed", description: error.message, variant: "destructive" });
    }
  });

  const sendRequestsMutation = useMutation({
    mutationFn: async (data: any) => {
      const res = await apiRequest('POST', '/api/testimonial-requests/send', data);
      return await res.json();
    },
    onSuccess: (data: any) => {
      queryClient.invalidateQueries({ queryKey: ['/api/businesses', businessId, 'testimonial-requests'] });
      toast({ 
        title: "Requests sent", 
        description: data.message
      });
      setSelectedContacts([]);
      setIsSendRequestsOpen(false);
    },
    onError: (error: any) => {
      toast({ title: "Error sending requests", description: error.message, variant: "destructive" });
    }
  });

  const handleSelectContact = (contactId: string, selected: boolean) => {
    setSelectedContacts(prev => 
      selected 
        ? [...prev, contactId]
        : prev.filter(id => id !== contactId)
    );
  };

  const handleSelectAll = (selected: boolean) => {
    setSelectedContacts(selected ? contacts.map(c => c.id) : []);
  };

  const handleBulkImport = () => {
    const lines = bulkImportText.trim().split('\n');
    const contactsToImport = lines.map(line => {
      const parts = line.split(',').map(p => p.trim());
      
      // Parse dates safely
      const activityDate = parts[4] ? (isNaN(Date.parse(parts[4])) ? undefined : new Date(parts[4])) : undefined;
      const purchaseDate = parts[5] ? (isNaN(Date.parse(parts[5])) ? undefined : new Date(parts[5])) : undefined;
      
      return {
        name: parts[0] || '',
        email: parts[1] || '',
        phone: parts[2] || '',
        product: parts[3] || '',
        activityDate,
        purchaseDate,
        businessId
      };
    }).filter(contact => contact.name && contact.email);

    bulkImportMutation.mutate({ contacts: contactsToImport });
  };

  const handleSendRequests = (data: any) => {
    sendRequestsMutation.mutate({
      businessId,
      campaignId: data.campaignId,
      contactIds: selectedContacts,
      customMessage: data.customMessage
    });
  };

  // Get request status for a contact
  const getContactRequestStatus = (contactId: string) => {
    const requests = testimonialRequests.filter(r => r.contactId === contactId);
    if (requests.length === 0) return null;
    const latest = requests.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())[0];
    return latest.status;
  };

  // Statistics
  const stats = {
    totalContacts: contacts.length,
    activeContacts: contacts.filter(c => c.isActive).length,
    requestsSent: testimonialRequests.filter(r => r.status === 'sent').length,
    responsesReceived: testimonialRequests.filter(r => r.status === 'responded').length
  };

  if (contactsLoading) {
    return <div className="flex items-center justify-center h-64">Loading contacts...</div>;
  }

  return (
    <div className="min-h-screen bg-background text-foreground">
      {/* Header Navigation */}
      <header className="border-b border-border bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/60 sticky top-0 z-50">
        <div className="container mx-auto px-4 h-16">
          <div className="flex items-center justify-between h-full">
            <div className="flex items-center space-x-4">
              <Link href="/" className="flex items-center space-x-2 hover:text-primary transition-colors" data-testid="link-back-to-dashboard">
                <ArrowLeft className="h-5 w-5" />
                <span className="font-medium">Back to Dashboard</span>
              </Link>
            </div>
            
            <nav className="hidden md:flex items-center space-x-8">
              <Link href="/" className="text-muted-foreground hover:text-primary transition-colors">Dashboard</Link>
              <Link href="/reviews" className="text-muted-foreground hover:text-primary transition-colors">Reviews</Link>
              <Link href="/contacts" className="text-foreground hover:text-primary transition-colors">Contacts</Link>
              <Link href="/test-business-search" className="text-muted-foreground hover:text-primary transition-colors">Test API</Link>
              <a href="#" className="text-muted-foreground hover:text-primary transition-colors">Analytics</a>
              <Link href="/settings" className="text-muted-foreground hover:text-primary transition-colors">Settings</Link>
            </nav>

            <div className="flex items-center space-x-4">
              <BusinessSelector />
              <Button variant="ghost" size="sm">
                <Bell className="h-4 w-4" />
              </Button>
              <div className="flex items-center space-x-2">
                <Avatar className="h-8 w-8">
                  <AvatarImage src="https://images.unsplash.com/photo-1472099645785-5658abf4ff4e?ixlib=rb-4.0.3&auto=format&fit=crop&w=40&h=40" />
                  <AvatarFallback>JD</AvatarFallback>
                </Avatar>
                <span className="text-sm font-medium text-foreground">John Doe</span>
              </div>
            </div>
          </div>
        </div>
      </header>

      <main>
        <div className="container mx-auto px-4 py-8 max-w-7xl">
      <div className="flex flex-col lg:flex-row justify-between items-start lg:items-center gap-4 mb-8">
        <div>
          <h1 className="text-3xl font-bold text-gray-900 dark:text-white">Contact Management</h1>
          <p className="text-gray-600 dark:text-gray-400 mt-1">
            Manage your customer contacts and send testimonial requests
          </p>
        </div>
        
        <div className="flex flex-wrap gap-2">
          <Dialog open={isAddContactOpen} onOpenChange={setIsAddContactOpen}>
            <DialogTrigger asChild>
              <Button data-testid="button-add-contact">
                <Plus className="h-4 w-4 mr-2" />
                Add Contact
              </Button>
            </DialogTrigger>
            <DialogContent className="sm:max-w-[425px]">
              <DialogHeader>
                <DialogTitle>Add New Contact</DialogTitle>
                <DialogDescription>
                  Add a new customer contact to your list
                </DialogDescription>
              </DialogHeader>
              <Form {...addContactForm}>
                <form onSubmit={addContactForm.handleSubmit((data) => addContactMutation.mutate(data))} className="space-y-4">
                  <FormField
                    control={addContactForm.control}
                    name="name"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Name *</FormLabel>
                        <FormControl>
                          <Input placeholder="Customer name" data-testid="input-contact-name" {...field} />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                  
                  <FormField
                    control={addContactForm.control}
                    name="email"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Email</FormLabel>
                        <FormControl>
                          <Input placeholder="customer@example.com" data-testid="input-contact-email" {...field} />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                  
                  <FormField
                    control={addContactForm.control}
                    name="phone"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Phone</FormLabel>
                        <FormControl>
                          <Input placeholder="+1 (555) 123-4567" data-testid="input-contact-phone" {...field} />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                  
                  <FormField
                    control={addContactForm.control}
                    name="product"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Product/Service</FormLabel>
                        <FormControl>
                          <Input placeholder="Product or service purchased" data-testid="input-contact-product" {...field} />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                  
                  <FormField
                    control={addContactForm.control}
                    name="activityDate"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Activity Date</FormLabel>
                        <FormControl>
                          <Input 
                            type="date"
                            data-testid="input-contact-activity-date" 
                            value={field.value ? new Date(field.value).toISOString().split('T')[0] : ''}
                            onChange={(e) => field.onChange(e.target.value ? new Date(e.target.value) : undefined)}
                          />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                  
                  <FormField
                    control={addContactForm.control}
                    name="purchaseDate"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Purchase Date</FormLabel>
                        <FormControl>
                          <Input 
                            type="date"
                            data-testid="input-contact-purchase-date" 
                            value={field.value ? new Date(field.value).toISOString().split('T')[0] : ''}
                            onChange={(e) => field.onChange(e.target.value ? new Date(e.target.value) : undefined)}
                          />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                  
                  <FormField
                    control={addContactForm.control}
                    name="notes"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Notes</FormLabel>
                        <FormControl>
                          <Textarea placeholder="Additional notes about this contact" data-testid="input-contact-notes" {...field} />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                  
                  <div className="flex gap-2 pt-4">
                    <Button 
                      type="submit" 
                      disabled={addContactMutation.isPending}
                      data-testid="button-save-contact"
                    >
                      {addContactMutation.isPending ? "Adding..." : "Add Contact"}
                    </Button>
                    <Button 
                      type="button" 
                      variant="outline" 
                      onClick={() => setIsAddContactOpen(false)}
                      data-testid="button-cancel-contact"
                    >
                      Cancel
                    </Button>
                  </div>
                </form>
              </Form>
            </DialogContent>
          </Dialog>

          <Dialog open={isBulkImportOpen} onOpenChange={setIsBulkImportOpen}>
            <DialogTrigger asChild>
              <Button variant="outline" data-testid="button-bulk-import">
                <Upload className="h-4 w-4 mr-2" />
                Bulk Import
              </Button>
            </DialogTrigger>
            <DialogContent className="sm:max-w-[600px]">
              <DialogHeader>
                <DialogTitle>Bulk Import Contacts</DialogTitle>
                <DialogDescription>
                  Import multiple contacts at once. Enter one contact per line in the format: Name, Email, Phone, Product, Activity Date (YYYY-MM-DD), Purchase Date (YYYY-MM-DD)
                </DialogDescription>
              </DialogHeader>
              <div className="space-y-4">
                <Textarea
                  placeholder="John Doe, john@example.com, +1-555-123-4567, Website Design, 2024-12-01, 2024-12-15&#10;Jane Smith, jane@example.com, +1-555-987-6543, SEO Package, 2024-11-20, 2024-11-25"
                  value={bulkImportText}
                  onChange={(e) => setBulkImportText(e.target.value)}
                  rows={8}
                  data-testid="input-bulk-import"
                />
                <div className="flex gap-2">
                  <Button 
                    onClick={handleBulkImport}
                    disabled={bulkImportMutation.isPending || !bulkImportText.trim()}
                    data-testid="button-import-contacts"
                  >
                    {bulkImportMutation.isPending ? "Importing..." : "Import Contacts"}
                  </Button>
                  <Button 
                    variant="outline" 
                    onClick={() => setIsBulkImportOpen(false)}
                    data-testid="button-cancel-import"
                  >
                    Cancel
                  </Button>
                </div>
              </div>
            </DialogContent>
          </Dialog>

          {selectedContacts.length > 0 && (
            <Dialog open={isSendRequestsOpen} onOpenChange={setIsSendRequestsOpen}>
              <DialogTrigger asChild>
                <Button variant="default" data-testid="button-send-requests">
                  <Send className="h-4 w-4 mr-2" />
                  Send Requests ({selectedContacts.length})
                </Button>
              </DialogTrigger>
              <DialogContent className="sm:max-w-[500px]">
                <DialogHeader>
                  <DialogTitle>Send Testimonial Requests</DialogTitle>
                  <DialogDescription>
                    Send testimonial requests to {selectedContacts.length} selected contacts
                  </DialogDescription>
                </DialogHeader>
                <Form {...sendRequestsForm}>
                  <form onSubmit={sendRequestsForm.handleSubmit(handleSendRequests)} className="space-y-4">
                    <FormField
                      control={sendRequestsForm.control}
                      name="campaignId"
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel>Campaign *</FormLabel>
                          <Select onValueChange={field.onChange} defaultValue={field.value}>
                            <FormControl>
                              <SelectTrigger data-testid="select-campaign">
                                <SelectValue placeholder="Select a campaign" />
                              </SelectTrigger>
                            </FormControl>
                            <SelectContent>
                              {campaigns.map((campaign) => (
                                <SelectItem key={campaign.id} value={campaign.id}>
                                  {campaign.name}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                          <FormMessage />
                        </FormItem>
                      )}
                    />
                    
                    <FormField
                      control={sendRequestsForm.control}
                      name="customMessage"
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel>Custom Message</FormLabel>
                          <FormControl>
                            <Textarea 
                              placeholder="Add a personal message (optional)" 
                              data-testid="input-custom-message"
                              {...field} 
                            />
                          </FormControl>
                          <FormMessage />
                        </FormItem>
                      )}
                    />
                    
                    <div className="flex gap-2 pt-4">
                      <Button 
                        type="submit" 
                        disabled={sendRequestsMutation.isPending}
                        data-testid="button-confirm-send"
                      >
                        {sendRequestsMutation.isPending ? "Sending..." : "Send Requests"}
                      </Button>
                      <Button 
                        type="button" 
                        variant="outline" 
                        onClick={() => setIsSendRequestsOpen(false)}
                        data-testid="button-cancel-send"
                      >
                        Cancel
                      </Button>
                    </div>
                  </form>
                </Form>
              </DialogContent>
            </Dialog>
          )}
        </div>
      </div>

      {/* Statistics Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6 mb-8">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Total Contacts</CardTitle>
            <Users className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold" data-testid="stat-total-contacts">{stats.totalContacts}</div>
          </CardContent>
        </Card>
        
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Active Contacts</CardTitle>
            <BarChart3 className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold" data-testid="stat-active-contacts">{stats.activeContacts}</div>
          </CardContent>
        </Card>
        
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Requests Sent</CardTitle>
            <Send className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold" data-testid="stat-requests-sent">{stats.requestsSent}</div>
          </CardContent>
        </Card>
        
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Responses</CardTitle>
            <MessageSquare className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold" data-testid="stat-responses">{stats.responsesReceived}</div>
          </CardContent>
        </Card>
      </div>

      {/* Contacts List */}
      <Card>
        <CardHeader>
          <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
            <CardTitle>Contacts ({contacts.length})</CardTitle>
            <div className="flex items-center gap-2">
              <Checkbox
                checked={selectedContacts.length === contacts.length && contacts.length > 0}
                onCheckedChange={handleSelectAll}
                data-testid="checkbox-select-all"
              />
              <label className="text-sm text-gray-600 dark:text-gray-400">
                Select All
              </label>
            </div>
          </div>
        </CardHeader>
        <CardContent>
          {contacts.length === 0 ? (
            <div className="text-center py-8">
              <Users className="h-12 w-12 text-gray-400 mx-auto mb-4" />
              <p className="text-gray-500 dark:text-gray-400 mb-4">No contacts yet</p>
              <Button onClick={() => setIsAddContactOpen(true)} data-testid="button-add-first-contact">
                <Plus className="h-4 w-4 mr-2" />
                Add Your First Contact
              </Button>
            </div>
          ) : (
            <div className="space-y-2">
              {contacts.map((contact) => {
                const requestStatus = getContactRequestStatus(contact.id);
                return (
                  <div 
                    key={contact.id} 
                    className="flex items-center justify-between p-4 border rounded-lg hover:bg-gray-50 dark:hover:bg-gray-800 transition-colors"
                    data-testid={`contact-item-${contact.id}`}
                  >
                    <div className="flex items-center gap-4">
                      <Checkbox
                        checked={selectedContacts.includes(contact.id)}
                        onCheckedChange={(checked) => handleSelectContact(contact.id, !!checked)}
                        data-testid={`checkbox-contact-${contact.id}`}
                      />
                      
                      <div>
                        <div className="flex items-center gap-2">
                          <h3 className="font-medium" data-testid={`text-contact-name-${contact.id}`}>
                            {contact.name}
                          </h3>
                          {!contact.isActive && (
                            <Badge variant="secondary">Inactive</Badge>
                          )}
                          {requestStatus && (
                            <Badge 
                              variant={
                                requestStatus === 'sent' ? 'default' :
                                requestStatus === 'responded' ? 'outline' :
                                requestStatus === 'failed' ? 'destructive' : 'secondary'
                              }
                              data-testid={`badge-status-${contact.id}`}
                            >
                              {requestStatus}
                            </Badge>
                          )}
                        </div>
                        <div className="text-sm text-gray-600 dark:text-gray-400">
                          {contact.email && (
                            <span data-testid={`text-contact-email-${contact.id}`}>
                              {contact.email}
                            </span>
                          )}
                          {contact.email && contact.phone && " • "}
                          {contact.phone && (
                            <span data-testid={`text-contact-phone-${contact.id}`}>
                              {contact.phone}
                            </span>
                          )}
                        </div>
                        
                        {(contact.product || contact.activityDate || contact.purchaseDate) && (
                          <div className="text-sm text-gray-500 dark:text-gray-400 mt-1">
                            {contact.product && (
                              <span data-testid={`text-contact-product-${contact.id}`}>
                                Product: {contact.product}
                              </span>
                            )}
                            {contact.product && (contact.activityDate || contact.purchaseDate) && " • "}
                            {contact.activityDate && (
                              <span data-testid={`text-contact-activity-date-${contact.id}`}>
                                Activity: {new Date(contact.activityDate).toLocaleDateString()}
                              </span>
                            )}
                            {contact.activityDate && contact.purchaseDate && " • "}
                            {contact.purchaseDate && (
                              <span data-testid={`text-contact-purchase-date-${contact.id}`}>
                                Purchase: {new Date(contact.purchaseDate).toLocaleDateString()}
                              </span>
                            )}
                          </div>
                        )}
                        
                        {contact.notes && (
                          <p className="text-sm text-gray-500 dark:text-gray-400 mt-1">
                            {contact.notes}
                          </p>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>
        </div>
      </main>
    </div>
  );
}