import { useState, useEffect } from "react";
import { useRoute } from "wouter";
import { useQuery, useMutation } from "@tanstack/react-query";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Video, CheckCircle, Upload, Star, ExternalLink, Edit3 } from "lucide-react";
import VideoRecorder from "@/components/video-recorder";
import UploadProgress from "@/components/upload-progress";
import { apiRequest, queryClient } from "@/lib/queryClient";
import type { Campaign } from "@shared/schema";

export default function TestimonialForm() {
  const [match, params] = useRoute("/testimonial/:campaignId");
  const [step, setStep] = useState<"welcome" | "choice" | "video-intro" | "video-recording" | "video-details" | "text-intro" | "text-form" | "contact-collection" | "uploading" | "consent" | "thank-you" | "google-prompt">("welcome");
  const [videoBlob, setVideoBlob] = useState<Blob | null>(null);
  const [customerName, setCustomerName] = useState("");
  const [customerEmail, setCustomerEmail] = useState("");
  const [testimonialText, setTestimonialText] = useState("");
  const [rating, setRating] = useState<number>(0);
  const [uploadProgress, setUploadProgress] = useState(0);

  const { data: campaign, isLoading } = useQuery<Campaign>({
    queryKey: ['/api/campaigns', params?.campaignId],
    enabled: !!params?.campaignId,
  });

  const textTestimonialMutation = useMutation({
    mutationFn: async (data: { customerName: string; customerEmail: string; testimonialText: string; rating: number }) => {
      return apiRequest('POST', '/api/testimonials/text', {
        campaignId: params!.campaignId,
        ...data
      });
    },
    onSuccess: (_, variables) => {
      // Only invalidate if we have a real campaign, not fallback
      if (campaign) {
        queryClient.invalidateQueries({ queryKey: ['/api/campaigns', params?.campaignId] });
      }
      // Use the submitted variables rating instead of potentially stale state
      if (variables.rating >= 4) {
        setStep("google-prompt");
      } else {
        setStep("thank-you");
      }
    }
  });

  // Fallback test campaign for development/testing
  const fallbackCampaign: Campaign = {
    id: params?.campaignId || 'demo-campaign',
    businessId: 'demo-business',
    name: 'Test Campaign',
    description: 'Demo testimonial collection',
    questions: ['How was your experience?', 'Would you recommend us?'],
    webhookUrl: null,
    googleReviewUrl: null,
    backgroundVideoUrl: null,
    isActive: true,
    thankYouVideoUrl: null,
    responseCount: 0,
    createdAt: new Date(),
  };

  const activeCampaign = campaign || fallbackCampaign;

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

  const handleVideoRecorded = (blob: Blob) => {
    setVideoBlob(blob);
    setStep("video-details");
  };

  const handleVideoSubmit = async (e: React.FormEvent) => {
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

      setStep("thank-you");
    } catch (error) {
      console.error('Upload error:', error);
      setStep("video-details");
    }
  };

  const handleTextSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!customerName || !testimonialText || rating === 0) return;

    textTestimonialMutation.mutate({
      customerName,
      customerEmail,
      testimonialText,
      rating
    });
  };

  const StarRating = ({ rating, onRatingChange }: { rating: number; onRatingChange: (rating: number) => void }) => {
    return (
      <div className="flex space-x-1">
        {[1, 2, 3, 4, 5].map((star) => (
          <button
            key={star}
            type="button"
            onClick={() => onRatingChange(star)}
            className="focus:outline-none"
            data-testid={`star-${star}`}
          >
            <Star 
              className={`h-8 w-8 ${star <= rating ? 'text-yellow-400 fill-yellow-400' : 'text-gray-300'}`}
            />
          </button>
        ))}
      </div>
    );
  };

  return (
    <div className="min-h-screen bg-white dark:bg-black">
      {/* Mobile-First Conversational Interface */}
      <div className="max-w-sm mx-auto px-4 py-6 sm:max-w-md">
        
        {/* Welcome Step */}
        {step === "welcome" && (
          <div className="text-center space-y-8">
            {/* Welcome Video Intro */}
            {activeCampaign.backgroundVideoUrl ? (
              <div className="relative">
                <video 
                  className="w-full aspect-video rounded-2xl shadow-lg" 
                  controls 
                  autoPlay 
                  muted
                  playsInline
                  data-testid="welcome-video"
                >
                  <source src={activeCampaign.backgroundVideoUrl} type="video/mp4" />
                  Your browser does not support the video tag.
                </video>
              </div>
            ) : (
              /* Fallback Welcome Message */
              <div className="bg-gradient-to-r from-blue-50 to-indigo-50 dark:from-blue-900/20 dark:to-indigo-900/20 rounded-2xl p-8">
                <div className="h-16 w-16 bg-blue-600 rounded-full flex items-center justify-center mx-auto mb-4">
                  <span className="text-white font-bold text-xl">T</span>
                </div>
                <h1 className="text-2xl font-semibold text-gray-900 dark:text-white mb-3">
                  {activeCampaign.name}
                </h1>
                <p className="text-gray-600 dark:text-gray-300 leading-relaxed">
                  Hi there! Thanks for being an amazing customer. We'd love to hear about your experience with us.
                </p>
              </div>
            )}
            
            {/* Continue Button */}
            <Button 
              onClick={() => setStep("choice")} 
              className="w-full h-14 text-lg font-medium bg-blue-600 hover:bg-blue-700 text-white rounded-2xl shadow-lg"
              data-testid="button-continue-welcome"
            >
              Get Started ✨
            </Button>
          </div>
        )}

        {/* Choice Step */}
        {step === "choice" && (
          <div className="text-center space-y-8">
            <div>
              <h2 className="text-xl font-semibold text-gray-900 dark:text-white mb-3">
                How would you like to share your experience?
              </h2>
              <p className="text-gray-600 dark:text-gray-300">
                Choose the option that works best for you
              </p>
            </div>
            
            {/* Choice Buttons - Mobile Optimized */}
            <div className="space-y-4">
              <Button 
                onClick={() => setStep("video-intro")} 
                className="w-full h-16 text-lg font-medium bg-blue-600 hover:bg-blue-700 text-white rounded-2xl shadow-lg transition-all duration-200"
                data-testid="button-record-video"
              >
                <Video className="h-6 w-6 mr-3" />
                📹 Record a video
              </Button>
              
              <Button 
                onClick={() => setStep("text-intro")} 
                variant="outline"
                className="w-full h-16 text-lg font-medium border-2 border-gray-200 hover:border-gray-300 text-gray-700 dark:text-gray-300 rounded-2xl shadow-lg transition-all duration-200"
                data-testid="button-write-testimonial"
              >
                <Edit3 className="h-6 w-6 mr-3" />
                ✍️ Write a review
              </Button>
            </div>
            
            {/* Back Button */}
            <button 
              onClick={() => setStep("welcome")} 
              className="text-gray-500 hover:text-gray-700 text-sm"
              data-testid="button-back-to-welcome"
            >
              ← Back
            </button>
          </div>
        )}

        {/* Video Introduction Step */}
        {step === "video-intro" && (
          <div className="text-center space-y-8">
            <div className="bg-gradient-to-r from-red-50 to-pink-50 dark:from-red-900/20 dark:to-pink-900/20 rounded-2xl p-8">
              <div className="h-16 w-16 bg-red-500 rounded-full flex items-center justify-center mx-auto mb-4">
                <Video className="h-8 w-8 text-white" />
              </div>
              <h2 className="text-xl font-semibold text-gray-900 dark:text-white mb-3">
                Ready to record your video?
              </h2>
              <p className="text-gray-600 dark:text-gray-300 leading-relaxed">
                Share your experience in your own words. Keep it natural and speak from the heart - there's no script needed!
              </p>
            </div>
            
            <div className="space-y-4">
              <Button 
                onClick={() => setStep("video-recording")} 
                className="w-full h-14 text-lg font-medium bg-red-500 hover:bg-red-600 text-white rounded-2xl shadow-lg"
                data-testid="button-start-recording"
              >
                🎬 Start Recording
              </Button>
              
              <button 
                onClick={() => setStep("choice")} 
                className="text-gray-500 hover:text-gray-700 text-sm"
                data-testid="button-back-to-choice"
              >
                ← Choose a different option
              </button>
            </div>
          </div>
        )}

        {/* Text Introduction Step */}
        {step === "text-intro" && (
          <div className="text-center space-y-8">
            <div className="bg-gradient-to-r from-green-50 to-emerald-50 dark:from-green-900/20 dark:to-emerald-900/20 rounded-2xl p-8">
              <div className="h-16 w-16 bg-green-500 rounded-full flex items-center justify-center mx-auto mb-4">
                <Edit3 className="h-8 w-8 text-white" />
              </div>
              <h2 className="text-xl font-semibold text-gray-900 dark:text-white mb-3">
                Share your thoughts
              </h2>
              <p className="text-gray-600 dark:text-gray-300 leading-relaxed">
                Tell us about your experience and rate your satisfaction. Your feedback helps us improve!
              </p>
            </div>
            
            <div className="space-y-4">
              <Button 
                onClick={() => setStep("text-form")} 
                className="w-full h-14 text-lg font-medium bg-green-500 hover:bg-green-600 text-white rounded-2xl shadow-lg"
                data-testid="button-start-writing"
              >
                ✍️ Start Writing
              </Button>
              
              <button 
                onClick={() => setStep("choice")} 
                className="text-gray-500 hover:text-gray-700 text-sm"
                data-testid="button-back-to-choice-from-text"
              >
                ← Choose a different option
              </button>
            </div>
          </div>
        )}

          {step === "video-recording" && (
            <VideoRecorder 
              onVideoRecorded={handleVideoRecorded}
              onCancel={() => setStep("choice")}
            />
          )}

          {step === "text-form" && (
            <div className="space-y-6">
              <div className="text-center">
                <h2 className="text-2xl font-semibold text-gray-800 dark:text-gray-200 mb-2">Share Your Experience</h2>
                <p className="text-gray-600 dark:text-gray-400">We'd love to hear about your experience with {activeCampaign.name}!</p>
              </div>

              <form onSubmit={handleTextSubmit} className="space-y-6">
                <div className="text-center">
                  <Label className="text-lg font-medium text-gray-700 dark:text-gray-300">How would you rate your experience?</Label>
                  <div className="flex justify-center mt-3">
                    <StarRating rating={rating} onRatingChange={setRating} />
                  </div>
                </div>

                <div>
                  <Label htmlFor="testimonialText" className="text-base font-medium text-gray-700 dark:text-gray-300">Tell us about your experience</Label>
                  <Textarea
                    id="testimonialText"
                    value={testimonialText}
                    onChange={(e) => setTestimonialText(e.target.value)}
                    placeholder="Share your thoughts about your experience..."
                    className="mt-2 min-h-[120px] resize-none rounded-lg"
                    required
                    data-testid="textarea-testimonial"
                  />
                </div>

                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <Label htmlFor="customerName" className="text-base font-medium text-gray-700 dark:text-gray-300">Your Name *</Label>
                    <Input
                      id="customerName"
                      value={customerName}
                      onChange={(e) => setCustomerName(e.target.value)}
                      placeholder="Enter your name"
                      className="mt-2 rounded-lg"
                      required
                      data-testid="input-customer-name"
                    />
                  </div>
                  
                  <div>
                    <Label htmlFor="customerEmail" className="text-base font-medium text-gray-700 dark:text-gray-300">Email (Optional)</Label>
                    <Input
                      id="customerEmail"
                      type="email"
                      value={customerEmail}
                      onChange={(e) => setCustomerEmail(e.target.value)}
                      placeholder="Enter your email"
                      className="mt-2 rounded-lg"
                      data-testid="input-customer-email"
                    />
                  </div>
                </div>
                
                <div className="flex space-x-4 pt-4">
                  <Button 
                    type="button" 
                    variant="outline" 
                    onClick={() => setStep("choice")}
                    className="flex-1 h-12 rounded-lg"
                    data-testid="button-back"
                  >
                    Back
                  </Button>
                  <Button 
                    type="submit" 
                    className="flex-1 h-12 bg-blue-600 hover:bg-blue-700 rounded-lg"
                    disabled={!customerName || !testimonialText || rating === 0 || textTestimonialMutation.isPending}
                    data-testid="button-submit-testimonial"
                  >
                    {textTestimonialMutation.isPending ? 'Submitting...' : 'Submit Testimonial'}
                  </Button>
                </div>
              </form>
            </div>
          )}

          {step === "video-details" && (
            <div>
              <h3 className="text-xl font-semibold text-gray-800 dark:text-gray-200 mb-6 text-center">
                Almost done! Please provide your details
              </h3>
              <form onSubmit={handleVideoSubmit} className="space-y-4">
                <div>
                  <Label htmlFor="customerName" className="text-base font-medium text-gray-700 dark:text-gray-300">Your Name *</Label>
                  <Input
                    id="customerName"
                    value={customerName}
                    onChange={(e) => setCustomerName(e.target.value)}
                    placeholder="Enter your name"
                    className="mt-2 rounded-lg"
                    required
                    data-testid="input-customer-name"
                  />
                </div>
                
                <div>
                  <Label htmlFor="customerEmail" className="text-base font-medium text-gray-700 dark:text-gray-300">Email (Optional)</Label>
                  <Input
                    id="customerEmail"
                    type="email"
                    value={customerEmail}
                    onChange={(e) => setCustomerEmail(e.target.value)}
                    placeholder="Enter your email"
                    className="mt-2 rounded-lg"
                    data-testid="input-customer-email"
                  />
                </div>
                
                <div className="flex space-x-4 pt-4">
                  <Button 
                    type="button" 
                    variant="outline" 
                    onClick={() => setStep("video-recording")}
                    className="flex-1 h-12 rounded-lg"
                    data-testid="button-re-record"
                  >
                    Re-record
                  </Button>
                  <Button 
                    type="submit" 
                    className="flex-1 h-12 bg-blue-600 hover:bg-blue-700 rounded-lg"
                    data-testid="button-submit-video"
                  >
                    Submit Video
                  </Button>
                </div>
              </form>
            </div>
          )}

          {step === "google-prompt" && (
            <div className="text-center space-y-6">
              <div className="h-16 w-16 bg-green-100 rounded-full flex items-center justify-center mx-auto">
                <CheckCircle className="h-8 w-8 text-green-600" />
              </div>
              <div>
                <h3 className="text-2xl font-semibold text-gray-800 dark:text-gray-200 mb-2">Thank you for the great review!</h3>
                <p className="text-gray-600 dark:text-gray-400 mb-6">
                  Since you had such a positive experience, would you mind sharing a quick review on Google? It really helps us reach more customers like you.
                </p>
              </div>
              
              <div className="space-y-4">
                <Button 
                  onClick={() => {
                    // Open Google reviews using configured URL or fallback to search
                    const reviewUrl = activeCampaign.googleReviewUrl || 
                      'https://www.google.com/search?q=' + encodeURIComponent(activeCampaign.name + ' reviews');
                    window.open(reviewUrl, '_blank');
                    setStep("thank-you");
                  }}
                  className="w-full h-12 bg-blue-600 hover:bg-blue-700 text-white rounded-lg"
                  data-testid="button-google-review"
                >
                  <ExternalLink className="h-5 w-5 mr-2" />
                  Leave a Google Review
                </Button>
                
                <Button 
                  variant="outline"
                  onClick={() => setStep("thank-you")}
                  className="w-full h-12 border-2 border-gray-200 hover:border-gray-300 rounded-lg"
                  data-testid="button-skip-google"
                >
                  Skip for now
                </Button>
              </div>
            </div>
          )}

          {step === "uploading" && (
            <UploadProgress 
              progress={uploadProgress}
              onProgressUpdate={setUploadProgress}
            />
          )}

          {step === "thank-you" && (
            <div className="text-center space-y-6">
              <div className="h-16 w-16 bg-green-100 rounded-full flex items-center justify-center mx-auto">
                <CheckCircle className="h-8 w-8 text-green-600" />
              </div>
              <div>
                <h3 className="text-2xl font-semibold text-gray-800 dark:text-gray-200 mb-2">Thank You!</h3>
                <p className="text-gray-600 dark:text-gray-400 mb-6">
                  Your testimonial has been submitted successfully. We really appreciate you taking the time to share your experience!
                </p>
              </div>
              <Button 
                onClick={() => window.close()}
                className="w-full h-12 bg-blue-600 hover:bg-blue-700 rounded-lg"
                data-testid="button-close"
              >
                Close
              </Button>
            </div>
          )}
      </div>
    </div>
  );
}
