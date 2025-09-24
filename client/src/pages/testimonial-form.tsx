import { useState, useEffect } from "react";
import { useRoute } from "wouter";
import { useQuery } from "@tanstack/react-query";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Video, CheckCircle, Upload } from "lucide-react";
import VideoRecorder from "@/components/video-recorder";
import UploadProgress from "@/components/upload-progress";
import type { Campaign } from "@shared/schema";

export default function TestimonialForm() {
  const [match, params] = useRoute("/testimonial/:campaignId");
  const [step, setStep] = useState<"intro" | "recording" | "details" | "uploading" | "success">("intro");
  const [videoBlob, setVideoBlob] = useState<Blob | null>(null);
  const [customerName, setCustomerName] = useState("");
  const [customerEmail, setCustomerEmail] = useState("");
  const [uploadProgress, setUploadProgress] = useState(0);

  const { data: campaign, isLoading } = useQuery<Campaign>({
    queryKey: ['/api/campaigns', params?.campaignId],
    enabled: !!params?.campaignId,
  });

  if (!match || !params?.campaignId) {
    return <div className="min-h-screen bg-background flex items-center justify-center">
      <Card className="w-full max-w-md">
        <CardContent className="p-6 text-center">
          <p className="text-muted-foreground">Invalid testimonial link</p>
        </CardContent>
      </Card>
    </div>;
  }

  if (isLoading) {
    return <div className="min-h-screen bg-background flex items-center justify-center">
      <Card className="w-full max-w-md">
        <CardContent className="p-6 text-center">
          <div className="animate-pulse">
            <div className="h-4 bg-muted rounded w-1/2 mx-auto"></div>
          </div>
        </CardContent>
      </Card>
    </div>;
  }

  if (!campaign) {
    return <div className="min-h-screen bg-background flex items-center justify-center">
      <Card className="w-full max-w-md">
        <CardContent className="p-6 text-center">
          <p className="text-muted-foreground">Campaign not found or has ended</p>
        </CardContent>
      </Card>
    </div>;
  }

  const handleVideoRecorded = (blob: Blob) => {
    setVideoBlob(blob);
    setStep("details");
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!videoBlob || !customerName) return;

    setStep("uploading");
    
    const formData = new FormData();
    formData.append('video', videoBlob, 'testimonial.webm');
    formData.append('campaignId', params!.campaignId);
    formData.append('customerName', customerName);
    formData.append('customerEmail', customerEmail);

    try {
      const response = await fetch('/api/testimonials', {
        method: 'POST',
        body: formData,
      });

      if (!response.ok) {
        throw new Error('Upload failed');
      }

      setStep("success");
    } catch (error) {
      console.error('Upload error:', error);
      setStep("details");
    }
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-primary to-accent flex items-center justify-center p-4">
      <Card className="w-full max-w-2xl">
        <CardContent className="p-8">
          {step === "intro" && (
            <div className="text-center">
              <div className="h-16 w-16 bg-primary/10 rounded-full flex items-center justify-center mx-auto mb-6">
                <Video className="h-8 w-8 text-primary" />
              </div>
              <h2 className="text-2xl font-bold text-foreground mb-2">Share Your Experience</h2>
              <p className="text-muted-foreground mb-6">
                We'd love to hear about your experience with {campaign.name}!
              </p>
              
              {/* Thank You Video Placeholder */}
              <div className="aspect-video bg-black rounded-lg mb-6 flex items-center justify-center">
                <div className="text-center">
                  <Video className="h-16 w-16 text-white/80 mx-auto mb-4" />
                  <p className="text-white/80">Personal Thank You Message</p>
                  <p className="text-white/60 text-sm">From the business owner</p>
                </div>
              </div>

              {campaign.questions && campaign.questions.length > 0 && (
                <div className="bg-muted/50 rounded-lg p-6 mb-6 text-left">
                  <h3 className="font-semibold text-foreground mb-2">Please share your thoughts on:</h3>
                  <ul className="text-sm text-muted-foreground space-y-1">
                    {campaign.questions.map((question, index) => (
                      <li key={index}>• {question}</li>
                    ))}
                  </ul>
                </div>
              )}
              
              <Button 
                onClick={() => setStep("recording")} 
                className="bg-red-500 hover:bg-red-600 text-white px-8 py-3"
                data-testid="button-start-recording"
              >
                <Video className="h-4 w-4 mr-2" />
                Start Recording
              </Button>
            </div>
          )}

          {step === "recording" && (
            <VideoRecorder 
              onVideoRecorded={handleVideoRecorded}
              onCancel={() => setStep("intro")}
            />
          )}

          {step === "details" && (
            <div>
              <h3 className="text-xl font-semibold text-foreground mb-6 text-center">
                Almost done! Please provide your details
              </h3>
              <form onSubmit={handleSubmit} className="space-y-4">
                <div>
                  <Label htmlFor="customerName">Your Name *</Label>
                  <Input
                    id="customerName"
                    value={customerName}
                    onChange={(e) => setCustomerName(e.target.value)}
                    placeholder="Enter your name"
                    required
                    data-testid="input-customer-name"
                  />
                </div>
                
                <div>
                  <Label htmlFor="customerEmail">Email (Optional)</Label>
                  <Input
                    id="customerEmail"
                    type="email"
                    value={customerEmail}
                    onChange={(e) => setCustomerEmail(e.target.value)}
                    placeholder="Enter your email"
                    data-testid="input-customer-email"
                  />
                </div>
                
                <div className="flex space-x-4 pt-4">
                  <Button 
                    type="button" 
                    variant="outline" 
                    onClick={() => setStep("recording")}
                    className="flex-1"
                    data-testid="button-re-record"
                  >
                    Re-record
                  </Button>
                  <Button 
                    type="submit" 
                    className="flex-1"
                    data-testid="button-submit-testimonial"
                  >
                    Submit Testimonial
                  </Button>
                </div>
              </form>
            </div>
          )}

          {step === "uploading" && (
            <UploadProgress 
              progress={uploadProgress}
              onProgressUpdate={setUploadProgress}
            />
          )}

          {step === "success" && (
            <div className="text-center">
              <div className="h-16 w-16 bg-accent/10 rounded-full flex items-center justify-center mx-auto mb-6">
                <CheckCircle className="h-8 w-8 text-accent" />
              </div>
              <h3 className="text-xl font-semibold text-foreground mb-2">Thank You!</h3>
              <p className="text-muted-foreground mb-6">
                Your testimonial has been submitted successfully. We really appreciate you taking the time to share your experience!
              </p>
              <Button 
                onClick={() => window.close()}
                data-testid="button-close"
              >
                Close
              </Button>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
