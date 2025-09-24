import { useState, useEffect } from "react";
import { useRoute } from "wouter";
import { useQuery, useMutation } from "@tanstack/react-query";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Video, CheckCircle, Upload, Star, ExternalLink, Edit3, MessageSquare, Camera } from "lucide-react";
import VideoRecorder from "@/components/video-recorder";
import UploadProgress from "@/components/upload-progress";
import { apiRequest, queryClient } from "@/lib/queryClient";
import type { Campaign, Business } from "@shared/schema";

export default function TestimonialForm() {
  const [match, params] = useRoute("/testimonial/:campaignId");
  const [step, setStep] = useState<"experience-rating" | "good-options" | "video-intro" | "video-recording" | "video-rating" | "contact-collection" | "uploading" | "feedback-form" | "thank-you" | "review-platforms">("experience-rating");
  const [videoBlob, setVideoBlob] = useState<Blob | null>(null);
  const [customerName, setCustomerName] = useState("");
  const [customerEmail, setCustomerEmail] = useState("");
  const [testimonialText, setTestimonialText] = useState("");
  const [rating, setRating] = useState<number>(0);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [feedbackText, setFeedbackText] = useState("");
  const [experienceType, setExperienceType] = useState<"good" | "bad" | null>(null);

  const { data: campaign, isLoading: campaignLoading } = useQuery<Campaign>({
    queryKey: ['/api/campaigns', params?.campaignId],
    enabled: !!params?.campaignId,
  });

  // Fetch business data for Google review URL
  const { data: business, isLoading: businessLoading } = useQuery<Business>({
    queryKey: ['/api/businesses', campaign?.businessId],
    enabled: !!campaign?.businessId,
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
      // Route to experience rating step after submission
      setStep("experience-rating");
    }
  });

  // Fallback test campaign for development/testing
  const fallbackCampaign: Campaign = {
    id: params?.campaignId || 'demo-campaign',
    businessId: 'demo-business',
    name: 'Test Campaign',
    description: 'Demo testimonial collection',
    serviceType: 'Test Service',
    requestVideoUrl: '/uploads/demo-video.mp4',
    logoUrl: null,
    isActive: true,
    thankYouVideoUrl: null,
    responseCount: 0,
    createdAt: new Date(),
  };

  const activeCampaign = campaign || fallbackCampaign;

  // Helper function to decide next step after experience rating
  const decidePostExperienceStep = (experience: "good" | "bad") => {
    return experience === "good" ? "good-options" : "feedback-form";
  };

  if (!match || !params?.campaignId) {
    return <div className="min-h-screen bg-background flex items-center justify-center">
      <Card className="w-full max-w-md">
        <CardContent className="p-6 text-center">
          <p className="text-muted-foreground">Invalid testimonial link</p>
        </CardContent>
      </Card>
    </div>;
  }

  if (campaignLoading) {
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
    setStep("video-rating");
  };


  const handleTextSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!testimonialText || rating === 0) return;
    
    setStep("contact-collection");
  };
  
  const handleVideoRatingSubmit = () => {
    if (rating === 0) return;
    setStep("contact-collection");
  };
  
  const handleContactSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!customerName) return;

    if (videoBlob) {
      // Handle video testimonial submission
      setStep("uploading");
      
      const formData = new FormData();
      formData.append('video', videoBlob, 'testimonial.webm');
      formData.append('campaignId', params!.campaignId);
      formData.append('customerName', customerName);
      formData.append('customerEmail', customerEmail);
      formData.append('rating', String(rating));

      try {
        const response = await fetch('/api/testimonials', {
          method: 'POST',
          body: formData,
        });

        if (!response.ok) {
          throw new Error('Upload failed');
        }

        setStep("experience-rating");
      } catch (error) {
        console.error('Upload error:', error);
        // Show user-friendly error message (you'd typically use a toast here)
        alert('Sorry, there was a problem uploading your video. Please try again.');
        setStep("contact-collection");
      }
    } else {
      // Handle text testimonial submission
      textTestimonialMutation.mutate({
        customerName,
        customerEmail,
        testimonialText,
        rating
      });
    }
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
            {activeCampaign.requestVideoUrl ? (
              <div className="relative">
                <video 
                  className="w-full aspect-video rounded-2xl shadow-lg" 
                  controls 
                  autoPlay 
                  muted
                  playsInline
                  data-testid="welcome-video"
                >
                  <source src={activeCampaign.requestVideoUrl} type="video/mp4" />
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
          
          {/* Video Rating Step */}
          {step === "video-rating" && (
            <div className="space-y-6">
              {/* Conversational intro */}
              <div className="text-center space-y-3 mb-8">
                <div className="h-12 w-12 bg-yellow-100 rounded-full flex items-center justify-center mx-auto">
                  <Star className="h-6 w-6 text-yellow-600" />
                </div>
                <h3 className="text-xl font-semibold text-gray-800 dark:text-gray-200">
                  Perfect! How would you rate your experience?
                </h3>
                <p className="text-gray-600 dark:text-gray-400 text-sm">
                  Your rating helps us know how we're doing
                </p>
              </div>
              
              {/* Rating selection */}
              <div className="text-center space-y-6">
                <div className="flex justify-center">
                  <StarRating rating={rating} onRatingChange={setRating} />
                </div>
                
                {rating > 0 && (
                  <div className="text-center">
                    <p className="text-sm text-gray-600 dark:text-gray-400 mb-4">
                      {rating >= 4 ? "Amazing! Thank you so much! ⭐" : "Thanks for the feedback!"}
                    </p>
                  </div>
                )}
              </div>
              
              {/* Mobile-friendly buttons */}
              <div className="space-y-3 pt-4">
                <Button 
                  onClick={handleVideoRatingSubmit}
                  className="w-full h-14 bg-blue-600 hover:bg-blue-700 text-white text-lg font-semibold rounded-xl shadow-lg"
                  disabled={rating === 0}
                  data-testid="button-submit-video-rating"
                >
                  Continue
                </Button>
                
                <Button 
                  type="button" 
                  variant="ghost" 
                  onClick={() => setStep("video-recording")}
                  className="w-full h-12 text-gray-600 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-800 rounded-xl"
                  data-testid="button-back-to-video"
                >
                  Re-record Video
                </Button>
              </div>
            </div>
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
                    disabled={!testimonialText || rating === 0}
                    data-testid="button-submit-testimonial"
                  >
                    {textTestimonialMutation.isPending ? 'Submitting...' : 'Submit Testimonial'}
                  </Button>
                </div>
              </form>
            </div>
          )}

          {step === "experience-rating" && (
            <div className="text-center space-y-8">
              {/* VSR-style experience rating */}
              <div className="space-y-4">
                <h3 className="text-2xl font-semibold text-gray-800 dark:text-gray-200">
                  How was your experience?
                </h3>
                <p className="text-gray-600 dark:text-gray-400">
                  Let us know your thoughts
                </p>
              </div>
              
              <div className="flex justify-center space-x-6">
                <Button 
                  onClick={() => {
                    setExperienceType("good");
                    const nextStep = decidePostExperienceStep("good", business);
                    setStep(nextStep);
                  }}
                  className="flex flex-col items-center p-6 bg-white hover:bg-green-50 border-2 border-gray-200 hover:border-green-300 rounded-2xl transition-all min-w-32"
                  data-testid="button-good-experience"
                >
                  <div className="text-4xl mb-2">😊</div>
                  <span className="text-gray-800 font-medium">Good experience!</span>
                </Button>
                
                <Button 
                  onClick={() => {
                    setExperienceType("bad");
                    const nextStep = decidePostExperienceStep("bad", business);
                    setStep(nextStep);
                  }}
                  className="flex flex-col items-center p-6 bg-white hover:bg-yellow-50 border-2 border-gray-200 hover:border-yellow-300 rounded-2xl transition-all min-w-32"
                  data-testid="button-bad-experience"
                >
                  <div className="text-4xl mb-2">😐</div>
                  <span className="text-gray-800 font-medium">Could be better</span>
                </Button>
              </div>
            </div>
          )}

          {step === "feedback-form" && (
            <div className="space-y-6">
              <div className="text-center space-y-4">
                <h3 className="text-2xl font-semibold text-gray-800 dark:text-gray-200">
                  What do you think about us?
                </h3>
                
                {/* Star rating display */}
                <div className="flex justify-center space-x-1">
                  {[1, 2, 3, 4, 5].map((star) => (
                    <Star key={star} className="h-8 w-8 text-gray-300" fill="currentColor" />
                  ))}
                </div>
              </div>
              
              <div className="space-y-6">
                <Textarea
                  value={feedbackText}
                  onChange={(e) => setFeedbackText(e.target.value)}
                  placeholder="Enter your review here"
                  className="min-h-32 text-base rounded-lg border-2 border-orange-300"
                  data-testid="textarea-feedback"
                />
                
                {/* Photo upload section */}
                <div className="text-center">
                  <p className="text-sm text-gray-600 mb-3">A picture is worth a thousand words</p>
                  <div className="border-2 border-dashed border-gray-300 rounded-lg p-8">
                    <Camera className="h-12 w-12 mx-auto text-gray-400 mb-2" />
                    <p className="text-gray-600">Choose photos</p>
                  </div>
                </div>
                
                {/* Name field */}
                <div>
                  <Label htmlFor="reviewerName" className="text-sm font-medium">Enter your name *</Label>
                  <Input
                    id="reviewerName"
                    value={customerName}
                    onChange={(e) => setCustomerName(e.target.value)}
                    placeholder="Your name"
                    className="mt-2 h-12 text-base border-2"
                    data-testid="input-reviewer-name"
                  />
                </div>
                
                <Button 
                  onClick={() => {
                    // Save feedback and proceed to thank you
                    setStep("thank-you");
                  }}
                  className="w-full h-12 bg-green-600 hover:bg-green-700 text-white text-lg font-semibold rounded-lg"
                  data-testid="button-submit-review"
                >
                  Submit Review
                </Button>
              </div>
            </div>
          )}

          {step === "review-platforms" && (
            <div className="text-center space-y-8">
              <div className="space-y-4">
                <h3 className="text-2xl font-semibold text-gray-800 dark:text-gray-200">
                  Your feedback is appreciated
                </h3>
                <p className="text-gray-600 dark:text-gray-400 text-lg">
                  Please could you leave us a review?
                </p>
              </div>
              
              <div className="flex justify-center space-x-4">
                {business?.googleReviewUrl && (
                  <Button 
                    onClick={() => {
                      window.open(business.googleReviewUrl, '_blank');
                      setStep("thank-you");
                    }}
                    disabled={businessLoading}
                    className="flex flex-col items-center p-6 bg-white hover:bg-gray-50 border-2 border-gray-200 hover:border-gray-300 rounded-2xl transition-all min-w-32 disabled:opacity-50"
                    data-testid="button-google-review"
                  >
                    <div className="w-12 h-12 mb-3 flex items-center justify-center">
                      <div className="w-10 h-10 bg-blue-500 rounded-full flex items-center justify-center">
                        <span className="text-white font-bold text-lg">G</span>
                      </div>
                    </div>
                    <span className="text-gray-800 font-medium">Google</span>
                  </Button>
                )}
                
                {business?.tripadvisorReviewUrl && (
                  <Button 
                    onClick={() => {
                      window.open(business.tripadvisorReviewUrl, '_blank');
                      setStep("thank-you");
                    }}
                    disabled={businessLoading}
                    className="flex flex-col items-center p-6 bg-white hover:bg-gray-50 border-2 border-gray-200 hover:border-gray-300 rounded-2xl transition-all min-w-32 disabled:opacity-50"
                    data-testid="button-tripadvisor-review"
                  >
                    <div className="w-12 h-12 mb-3 flex items-center justify-center">
                      <div className="w-10 h-10 bg-green-500 rounded-full flex items-center justify-center">
                        <span className="text-white font-bold text-sm">TA</span>
                      </div>
                    </div>
                    <span className="text-gray-800 font-medium">TripAdvisor</span>
                  </Button>
                )}
              </div>
              
              <div className="text-center">
                <p className="text-gray-500 text-sm">Wasn't the best experience? We can help! </p>
                <Button 
                  variant="link"
                  onClick={() => setStep("feedback-form")}
                  className="text-blue-500 hover:text-blue-600 p-0 h-auto"
                  data-testid="button-tell-us-about-it"
                >
                  tell us about it
                </Button>
              </div>
            </div>
          )}

          {/* Contact Collection Step */}
          {step === "contact-collection" && (
            <div className="space-y-6">
              {/* Conversational intro */}
              <div className="text-center space-y-3 mb-8">
                <div className="h-12 w-12 bg-blue-100 rounded-full flex items-center justify-center mx-auto">
                  <Edit3 className="h-6 w-6 text-blue-600" />
                </div>
                <h3 className="text-xl font-semibold text-gray-800 dark:text-gray-200">
                  Great! One last thing...
                </h3>
                <p className="text-gray-600 dark:text-gray-400 text-sm">
                  Help us know who this wonderful testimonial is from
                </p>
              </div>
              
              {/* Contact form */}
              <form onSubmit={handleContactSubmit} className="space-y-6">
                <div className="space-y-1">
                  <Label htmlFor="customerName" className="text-sm font-medium text-gray-700 dark:text-gray-300">
                    What's your name? *
                  </Label>
                  <Input
                    id="customerName"
                    value={customerName}
                    onChange={(e) => setCustomerName(e.target.value)}
                    placeholder="Enter your full name"
                    className="h-12 rounded-xl border-2 text-base"
                    required
                    autoFocus
                    data-testid="input-customer-name-contact"
                  />
                </div>
                
                <div className="space-y-1">
                  <Label htmlFor="customerEmail" className="text-sm font-medium text-gray-700 dark:text-gray-300">
                    Your email (optional)
                  </Label>
                  <Input
                    id="customerEmail"
                    type="email"
                    value={customerEmail}
                    onChange={(e) => setCustomerEmail(e.target.value)}
                    placeholder="your@email.com"
                    className="h-12 rounded-xl border-2 text-base"
                    data-testid="input-customer-email-contact"
                  />
                  <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">
                    We'll only use this to follow up if needed
                  </p>
                </div>
                
                {/* Mobile-friendly buttons */}
                <div className="space-y-3 pt-4">
                  <Button 
                    type="submit" 
                    className="w-full h-14 bg-blue-600 hover:bg-blue-700 text-white text-lg font-semibold rounded-xl shadow-lg"
                    disabled={!customerName}
                    data-testid="button-submit-contact"
                  >
                    Continue
                  </Button>
                  
                  <Button 
                    type="button" 
                    variant="ghost" 
                    onClick={() => {
                      if (videoBlob) {
                        setStep("video-recording");
                      } else {
                        setStep("text-form");
                      }
                    }}
                    className="w-full h-12 text-gray-600 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-800 rounded-xl"
                    data-testid="button-back-contact"
                  >
                    Go Back
                  </Button>
                </div>
              </form>
            </div>
          )}
          
          {/* Consent Step */}
          {step === "consent" && (
            <div className="space-y-6">
              {/* Success icon and message */}
              <div className="text-center space-y-3 mb-8">
                <div className="h-16 w-16 bg-green-100 rounded-full flex items-center justify-center mx-auto">
                  <CheckCircle className="h-8 w-8 text-green-600" />
                </div>
                <h3 className="text-2xl font-semibold text-gray-800 dark:text-gray-200">
                  Thank you {customerName}!
                </h3>
                <p className="text-gray-600 dark:text-gray-400">
                  Your testimonial has been received. We'd love to share it with others!
                </p>
              </div>
              
              {/* Consent options */}
              <div className="space-y-4">
                <div className="bg-blue-50 dark:bg-blue-950 p-4 rounded-xl border border-blue-200 dark:border-blue-800">
                  <h4 className="font-medium text-gray-800 dark:text-gray-200 mb-2">
                    Permission to share
                  </h4>
                  <p className="text-sm text-gray-600 dark:text-gray-400 mb-4">
                    Can we feature your testimonial on our website and marketing materials?
                  </p>
                  
                  <div className="space-y-3">
                    <Button 
                      onClick={() => {
                        // Continue to experience rating after consent
                        setStep("experience-rating");
                      }}
                      className="w-full h-12 bg-blue-600 hover:bg-blue-700 text-white rounded-xl"
                      data-testid="button-allow-sharing"
                    >
                      Yes, you can share it!
                    </Button>
                    
                    <Button 
                      variant="outline"
                      onClick={() => setStep("thank-you")}
                      className="w-full h-12 border-2 border-gray-200 hover:border-gray-300 rounded-xl"
                      data-testid="button-no-sharing"
                    >
                      Keep it private for now
                    </Button>
                  </div>
                </div>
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
                onClick={() => {
                  // Try to close the window (works for popups)
                  if (window.opener) {
                    window.close();
                  } else {
                    // For direct links, show completion message
                    const message = "Your testimonial has been submitted! You can now close this tab.";
                    alert(message);
                  }
                }}
                className="w-full h-12 bg-blue-600 hover:bg-blue-700 rounded-lg"
                data-testid="button-close"
              >
                {window.opener ? 'Close' : 'Done - Close Tab'}
              </Button>
            </div>
          )}
      </div>
    </div>
  );
}
